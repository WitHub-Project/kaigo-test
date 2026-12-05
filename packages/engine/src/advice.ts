/**
 * ケース別アドバイスの選択（P4-17、仕様4.7）と「この方の場合」・相談の目安（4.7）
 */
import type { CaseAdvice, ScoringConfig } from '@yorisoi/content-schema';
import { timeOfDayOf, type TimeOfDay } from '@yorisoi/shared';
import type { ContentIndex } from './content-index';
import { byScoreThenId, round4 } from './text';
import type { AdviceNote, AdviceSelection, ConsultFlag, EmotionGuess, PatientContext } from './types';

const DAY = 24 * 60 * 60 * 1000;

export interface AdviceInput {
  categoryId: string;
  emotion: EmotionGuess;
  tod: TimeOfDay;
  repeatCount: number;
  nonverbal: string[];
  queryVector?: Float32Array;
  now: number;
  ctx: PatientContext | null;
}

/** 非言語サインから関係しそうな行動（③行動）への対応 */
const SIGN_BEHAVIOR: Record<string, string[]> = {
  'act-walking': ['H08'],
  'act-door': ['H05', 'H03'],
  'act-restless': ['H05', 'H28'],
  'act-pushaway': ['H02', 'H06'],
  'act-loud': ['H07'],
  'act-rubbing': ['H28'],
  'act-searching': ['H16'],
  'act-calling': ['H07'],
  'face-pain': ['H28'],
  'face-angry': ['H06'],
};

export function scoreAdvice(index: ContentIndex, a: CaseAdvice, s: AdviceInput): number {
  let score = 0;
  if (a.categoryIds.includes(s.categoryId)) score += 2;
  if (a.timeHints.includes(s.tod)) score += 1;
  if (a.minIntensity && s.emotion.intensity >= a.minIntensity) score += 0.5;
  const behaviors = s.nonverbal.flatMap((n) => SIGN_BEHAVIOR[n] ?? []);
  score += 0.5 * behaviors.filter((b) => a.behaviorIds.includes(b)).length;
  const v = index.vectorSim('advice', a.id, s.queryVector);
  if (v !== null) score += v;
  const fb = s.ctx?.history.adviceFeedback.filter((f) => f.caseId === a.id) ?? [];
  score += 0.3 * fb.filter((f) => f.helpful).length - 0.3 * fb.filter((f) => !f.helpful).length;
  return round4(score);
}

const TOD_ORDER: TimeOfDay[] = ['early', 'morning', 'daytime', 'evening', 'night', 'lateNight'];

export function personalNotes(index: ContentIndex, s: AdviceInput, cfg: ScoringConfig): AdviceNote[] {
  const ctx = s.ctx;
  if (!ctx) return [];
  const notes: AdviceNote[] = [];
  const recent = ctx.history.appeals.filter((a) => a.categoryId === s.categoryId && s.now - a.at <= 14 * DAY);
  if (recent.length >= cfg.personalNoteMinRecords) {
    const byTod = new Map<TimeOfDay, number>();
    for (const a of recent) {
      const t = timeOfDayOf(a.at);
      byTod.set(t, (byTod.get(t) ?? 0) + 1);
    }
    const top = [...byTod.entries()].sort((a, b) => b[1] - a[1] || TOD_ORDER.indexOf(a[0]) - TOD_ORDER.indexOf(b[0]))[0];
    if (top && top[1] / recent.length >= 0.4) {
      notes.push({ code: 'frequentTime', params: { tod: top[0], count: top[1], days: 14 } });
    }
  }
  const calmed = ctx.history.outcomes.find((o) => o.outcome === 'calm' && o.categoryId === s.categoryId && o.templateIds.length);
  if (calmed && ctx.history.outcomes.filter((o) => o.categoryId === s.categoryId).length >= 2) {
    const t = index.templatesById.get(calmed.templateIds[0]!) ?? ctx.ownTemplates.find((x) => x.id === calmed.templateIds[0]);
    if (t) notes.push({ code: 'calmedWith', params: { templateId: t.id, text: t.textPlain } });
  }
  return notes;
}

export function consultFlags(s: AdviceInput, cfg: ScoringConfig): ConsultFlag[] {
  const ctx = s.ctx;
  if (!ctx) return [];
  const flags: ConsultFlag[] = [];
  const startOfDay = s.now - DAY;
  const today = ctx.history.appeals.filter((a) => a.categoryId === s.categoryId && a.at > startOfDay).length + 1;
  if (today >= cfg.consult.sameAppealPerDay) flags.push({ code: 'sameAppealToday', params: { count: today } });
  let worse = 0;
  for (const o of ctx.history.outcomes) {
    if (o.outcome !== 'worse') break;
    worse++;
  }
  if (worse >= cfg.consult.consecutiveWorse) flags.push({ code: 'consecutiveWorse', params: { count: worse } });
  const days = cfg.consult.newCategoryDays;
  const older = ctx.history.appeals.filter((a) => s.now - a.at > DAY);
  const seenBefore = older.some((a) => a.categoryId === s.categoryId && s.now - a.at <= days * DAY * 4);
  // 記録が十分にあるのに、初めて現れた訴え（いつもと違う様子が急に現れた）
  if (older.length >= 20 && !seenBefore) flags.push({ code: 'newAppeal', params: { days } });
  return flags;
}

export function selectAdvice(index: ContentIndex, s: AdviceInput, cfg: ScoringConfig): AdviceSelection | null {
  const candidates = index.content.advices
    .filter((a) => a.kind === 'patient' && a.categoryIds.includes(s.categoryId))
    .map((a) => ({ id: a.id, a, score: scoreAdvice(index, a, s) }))
    .sort(byScoreThenId);
  const best = candidates[0];
  if (!best) return null;
  return {
    advice: best.a,
    score: best.score,
    notes: personalNotes(index, s, cfg),
    consult: consultFlags(s, cfg),
    alternatives: candidates.slice(1, 4).map((c) => c.id),
  };
}
