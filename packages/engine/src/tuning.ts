/**
 * 係数と閾値の調整に使う記録（P9-03）。施設から任意で受け取る形式で、
 * 発話の文字・患者の名前・ID・日時を含めない。患者専用の文の ID は 'own' に置き換える
 */
import type { ResponseType } from '@yorisoi/shared';
import type { ScoreBreakdown } from './types';

export const TUNING_LOG_VERSION = 1;
export const BREAKDOWN_KEYS = ['sim', 'emo', 'flow', 'fit', 'tsubo', 'time', 'own'] as const;
export type BreakdownKey = (typeof BREAKDOWN_KEYS)[number];
export type Weights = Record<BreakdownKey, number>;

export interface TuningItem {
  templateId: string;
  /** BREAKDOWN_KEYS の順の点数 */
  b: number[];
}

export interface TuningGroup {
  type: ResponseType | null;
  rank: number;
  /** 0 番目が最初に示した文、続きが「次の候補」 */
  items: TuningItem[];
  /** 使った文の位置（使っていなければ null） */
  usedIndex: number | null;
}

export interface TuningRecord {
  v: typeof TUNING_LOG_VERSION;
  categoryId: string | null;
  confidence: number;
  categoryCorrected: boolean;
  swapped: boolean;
  outcome: 'calm' | 'unchanged' | 'worse' | null;
  groups: TuningGroup[];
}

/** 端末の記録の形（アプリの SelectionRec のうち使う部分） */
export interface TuningSource {
  categoryId: string | null;
  confidence: number;
  categoryCorrected: boolean;
  swapped: boolean;
  usedTemplateId?: string;
  shown: {
    templateId: string;
    rank: number;
    breakdown: ScoreBreakdown;
    type?: ResponseType;
    alts?: { templateId: string; breakdown: ScoreBreakdown }[];
  }[];
}

const r3 = (x: number) => Math.round(x * 1000) / 1000;
const anonId = (id: string) => (id.startsWith('P-') ? 'own' : id);
const vec = (b: ScoreBreakdown) => BREAKDOWN_KEYS.map((k) => r3(b[k]));

export function toTuningRecord(src: TuningSource, outcome: TuningRecord['outcome']): TuningRecord {
  return {
    v: TUNING_LOG_VERSION,
    categoryId: src.categoryId,
    confidence: r3(src.confidence),
    categoryCorrected: src.categoryCorrected,
    swapped: src.swapped,
    outcome,
    groups: [...src.shown]
      .sort((a, b) => a.rank - b.rank)
      .map((s) => {
        const raw = [{ templateId: s.templateId, breakdown: s.breakdown }, ...(s.alts ?? [])];
        const idx = src.usedTemplateId ? raw.findIndex((x) => x.templateId === src.usedTemplateId) : -1;
        return {
          type: s.type ?? null,
          rank: s.rank,
          items: raw.map((x) => ({ templateId: anonId(x.templateId), b: vec(x.breakdown) })),
          usedIndex: idx >= 0 ? idx : null,
        };
      }),
  };
}

/** 係数で点数を計算し直す */
export function rescore(b: readonly number[], w: Weights): number {
  let total = 0;
  BREAKDOWN_KEYS.forEach((k, i) => {
    total += w[k] * (b[i] ?? 0);
  });
  return total;
}
