/**
 * 安全チェック（P4-03、仕様12.1）。応対の選択より先に行い、患者の状態や課金に関係なく動かす。
 * 見逃しを防ぐため、辞書の語が含まれていれば広めに検知する（誤通知は介護者が「問題なし」で解除）
 */
import type { NonverbalSign } from '@yorisoi/content-schema';
import type { RiskKind } from '@yorisoi/shared';
import type { ContentIndex } from './content-index';
import { fold } from './text';
import type { SoundEvent } from './types';

/** 優先する順（先にあるほど重い） */
const PRIORITY: RiskKind[] = ['selfharm', 'pain', 'fall', 'abuse', 'agitation', 'wandering'];

export interface SafetyResult {
  risk: RiskKind;
  matches: string[];
  /** 当てはまったすべての種類 */
  kinds: RiskKind[];
}

/** 否定の続く語（「痛くない」など）は辞書の語と一致しないため、ここでは打ち消しの例外だけを扱う */
const NEGATED = /(?:ない|ません|なかった)$/u;

/** 出現位置 [at, at+len) が、例外の言い回しのどれかにすっぽり含まれるか */
function insideException(t: string, at: number, len: number, phrases: string[]): boolean {
  for (const p of phrases) {
    for (let q = t.indexOf(p, Math.max(0, at + len - p.length)); q >= 0 && q <= at; q = t.indexOf(p, q + 1)) {
      if (q + p.length >= at + len) return true;
    }
  }
  return false;
}

export function checkSafety(
  index: ContentIndex,
  text: string,
  opts: { soundEvents?: SoundEvent[]; nonverbal?: string[] } = {},
): SafetyResult {
  const t = fold(text);
  const found = new Map<RiskKind, string[]>();
  const add = (k: RiskKind, m: string) => found.set(k, [...(found.get(k) ?? []), m]);
  for (const w of index.safetyWords) {
    for (let at = t.indexOf(w.folded); at >= 0; at = t.indexOf(w.folded, at + 1)) {
      if (insideException(t, at, w.folded.length, w.exceptions)) continue;
      // 語のすぐ後に打ち消しが続くもの（「痛いことはない」）は数えない
      const after = t.slice(at + w.folded.length, at + w.folded.length + 6);
      if (NEGATED.test(after) && /^(?:ことは|わけでは|ことも)/u.test(after)) continue;
      // 活用した形の打ち消し（「痛くない」「苦しくはない」）は数えない（P13-05）
      if (w.negatable && /^(?:ない|なかった|ありません|はない|もない|はなかった)/u.test(after)) continue;
      add(w.kind as RiskKind, w.word);
      break;
    }
  }
  const sounds = new Set(opts.soundEvents ?? []);
  const signs: NonverbalSign[] = index.content.nonverbal.filter((s) => opts.nonverbal?.includes(s.id));

  // 徘徊・離設は言葉だけでは判定せず、ドアの音か「ドアを開けようとする」と組み合わせる（ADR-0005）
  if (found.has('wandering')) {
    const door = sounds.has('door') || signs.some((s) => s.risk === 'wandering');
    if (!door) found.delete('wandering');
  }
  // 転倒：大きな物音と悲鳴
  if (sounds.has('loud') && sounds.has('scream')) add('fall', '物音と悲鳴');
  // 激しい興奮：声量の急な上昇が続く、または興奮の語と強い声
  if (sounds.has('agitation')) add('agitation', '声量の急な上昇');
  for (const s of signs) if (s.risk && s.risk !== 'wandering') add(s.risk, s.label);

  const kinds = PRIORITY.filter((k) => found.has(k));
  const risk = kinds[0] ?? 'none';
  return { risk, matches: risk === 'none' ? [] : (found.get(risk) ?? []), kinds };
}

export interface ConsultSafety {
  emergency: string[];
  medical: string[];
}

/** 状況相談の安全確認（4.8-6） */
export function checkConsultSafety(index: ContentIndex, text: string): ConsultSafety {
  const t = fold(text);
  return {
    emergency: index.content.safety.consultEmergency.filter((w) => t.includes(fold(w))),
    medical: index.content.safety.medicalQuestion.filter((w) => t.includes(fold(w))),
  };
}
