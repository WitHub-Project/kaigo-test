/**
 * 状況相談（P4-18、仕様4.8）：介護者の説明文・キーワードから、合うケース別アドバイスを選ぶ
 */
import type { CaseAdvice, ScoringConfig } from '@yorisoi/content-schema';
import type { TimeOfDay } from '@yorisoi/shared';
import type { ContentIndex } from './content-index';
import { checkConsultSafety } from './safety';
import { byScoreThenId, fold, lexicalSimilarity, normalizeText, round4 } from './text';
import type { PatientContext } from './types';

export interface ConsultInput {
  text: string;
  queryVector?: Float32Array;
  /** ボタンで選んだ場面・行動のタグ（S..・H..） */
  tags?: string[];
  /** 絞り込みの質問で選んだ時間帯 */
  timeOfDay?: TimeOfDay;
  ctx?: PatientContext | null;
}

export interface ConsultMatch {
  advice: CaseAdvice;
  score: number;
  /** 合っている理由：一致した場面・行動のタグ */
  matchedTags: string[];
  matchedTime: boolean;
  helpfulBefore: boolean;
}

export interface ConsultQuestion {
  kind: 'scene' | 'time';
  options: string[];
}

export interface ConsultOutput {
  normalized: string;
  /** 辞書でそろえた言葉 */
  words: string[];
  tags: string[];
  timeOfDay: TimeOfDay | null;
  emergency: string[];
  medical: string[];
  results: ConsultMatch[];
  questions: ConsultQuestion[];
  noMatch: boolean;
  /** 合うものがないときに示す基本（バリデーションの基本など） */
  basics: string[];
}

const TIME_WORDS: [RegExp, TimeOfDay][] = [
  [/夜中|深夜|夜間|明け方/u, 'lateNight'],
  [/夜|寝る前|就寝/u, 'night'],
  [/夕方|夕暮れ|夕食/u, 'evening'],
  [/朝|起床|起きてすぐ/u, 'morning'],
  [/昼|日中|午後/u, 'daytime'],
];

export function consult(index: ContentIndex, input: ConsultInput, cfg: ScoringConfig): ConsultOutput {
  const normalized = normalizeText(input.text);
  const f = fold(normalized);
  const safety = checkConsultSafety(index, normalized);
  const words: string[] = [];
  const tags = new Set(input.tags ?? []);
  const dictAdvice = new Set<string>();
  for (const d of index.content.consultDict) {
    const k = fold(d.input);
    if (k.length < 1 || !f.includes(k)) continue;
    words.push(d.normalized);
    d.tagIds.forEach((t) => tags.add(t));
    d.adviceIds.forEach((a) => dictAdvice.add(a));
  }
  for (const s of index.content.scenes) {
    for (const part of s.name.split(/[・（）()]/u).filter((p) => p.length >= 2)) if (f.includes(fold(part))) tags.add(s.id);
  }
  for (const h of index.content.behaviors) {
    for (const part of h.name.split(/[・（）()、]/u).filter((p) => p.length >= 2)) if (f.includes(fold(part))) tags.add(h.id);
  }
  let tod: TimeOfDay | null = input.timeOfDay ?? null;
  if (!tod) for (const [re, t] of TIME_WORDS) if (re.test(normalized)) { tod = t; break; }
  // 「夜」の場面タグは時間帯としても扱う
  if (!tod && tags.has('S16')) tod = 'night';
  if (!tod && tags.has('S17')) tod = 'evening';

  const canonical = [normalized, ...words].join(' ');
  const empty = normalized.length === 0 && tags.size === 0;
  const results: ConsultMatch[] = [];
  if (!empty) {
    const scored = index.content.advices
      .filter((a) => a.kind !== 'basics')
      .map((a) => {
        const v = index.vectorSim('advice', a.id, input.queryVector);
        const lex = Math.max(0, ...[a.title, ...a.situationExamples].map((x) => lexicalSimilarity(canonical, x)));
        const sim = v === null ? lex : 0.8 * v + 0.2 * lex;
        const adviceTags = [...a.sceneIds, ...a.behaviorIds];
        const matchedTags = adviceTags.filter((t) => tags.has(t));
        const matchedTime = tod !== null && a.timeHints.includes(tod);
        const helpful = input.ctx?.history.adviceFeedback.some((x) => x.caseId === a.id && x.helpful) ?? false;
        const score =
          sim +
          0.25 * Math.min(matchedTags.length, 3) +
          (dictAdvice.has(a.id) ? 0.3 : 0) +
          (matchedTime ? 0.1 : 0) +
          (helpful ? 0.1 : 0);
        return { id: a.id, advice: a, score: round4(score), matchedTags, matchedTime, helpfulBefore: helpful };
      })
      .sort(byScoreThenId);
    results.push(...scored.slice(0, 20).slice(0, 3));
  }

  const top = results[0];
  const second = results[1];
  const lowScore = !top || top.score < cfg.consultMinTopScore;
  const smallMargin = Boolean(top && second && top.score - second.score < cfg.consultMinMargin);
  const questions: ConsultQuestion[] = [];
  if (!empty && (lowScore || smallMargin)) {
    if (![...tags].some((t) => t.startsWith('S'))) {
      const scenes = new Set<string>();
      for (const r of results) r.advice.sceneIds.forEach((s) => scenes.add(s));
      const opts = [...scenes].sort().slice(0, 6);
      questions.push({ kind: 'scene', options: opts.length >= 2 ? opts : ['S02', 'S04', 'S06', 'S10', 'S16', 'S17'] });
    }
    if (!tod) questions.push({ kind: 'time', options: ['morning', 'daytime', 'evening', 'night', 'lateNight'] });
  }
  const noMatch = !empty && (!top || top.score < cfg.consultMinTopScore * 0.6);
  return {
    normalized,
    words: [...new Set(words)],
    tags: [...tags].sort(),
    timeOfDay: tod,
    emergency: safety.emergency,
    medical: safety.medical,
    results: noMatch ? [] : results,
    questions: questions.slice(0, 2),
    noMatch,
    basics: index.content.advices.filter((a) => a.kind === 'basics').slice(0, 1).map((a) => a.id),
  };
}
