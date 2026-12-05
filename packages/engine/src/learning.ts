/**
 * 患者ごとの学習（P4-11、仕様4.4）：評価を、使った定型文ごとに数える。モデル自体は学習しない
 */
import type { Template } from '@yorisoi/content-schema';
import type { Outcome } from '@yorisoi/shared';
import type { TemplateStat } from './types';

export function emptyStat(t: Pick<Template, 'id' | 'version'>): TemplateStat {
  return { templateId: t.id, version: t.version, used: 0, calm: 0, unchanged: 0, worse: 0, hidden: false };
}

/** 版が上がった文の記録は引き継がない（5.4） */
export function recordOutcome(
  stat: TemplateStat | undefined,
  t: Pick<Template, 'id' | 'version'>,
  outcome: Outcome,
  at: number,
): TemplateStat {
  const base = stat && stat.version === t.version ? stat : { ...emptyStat(t), hidden: stat?.hidden ?? false };
  return {
    ...base,
    used: base.used + 1,
    calm: base.calm + (outcome === 'calm' ? 1 : 0),
    unchanged: base.unchanged + (outcome === 'unchanged' ? 1 : 0),
    worse: base.worse + (outcome === 'worse' ? 1 : 0),
    lastUsedAt: at,
  };
}

/** 「表示しない」から戻す（悪化の回数も数え直す） */
export function restoreStat(stat: TemplateStat): TemplateStat {
  return { ...stat, hidden: false, worse: 0 };
}

export interface CarePointSuggestion {
  templateId: string;
  /** 心のツボ（効果のあった声かけ）として登録する文の案（差し込みなしの文） */
  content: string;
  categoryIds: string[];
  calm: number;
  used: number;
}

/**
 * 心のツボの更新の提案（P4-16、F-03）：「落ち着いた」が続いた文を、承認待ちの候補として出す。
 * 登録は介護者が承認したものだけ
 */
export function suggestCarePoints(
  stats: Record<string, TemplateStat>,
  templates: Map<string, Template>,
  existing: string[],
  opts: { minCalm?: number; minRate?: number } = {},
): CarePointSuggestion[] {
  const minCalm = opts.minCalm ?? 3;
  const minRate = opts.minRate ?? 0.6;
  const out: CarePointSuggestion[] = [];
  for (const s of Object.values(stats)) {
    const t = templates.get(s.templateId);
    if (!t || t.version !== s.version) continue;
    const n = s.calm + s.unchanged + s.worse;
    if (s.calm < minCalm || n === 0 || s.calm / n < minRate) continue;
    if (existing.includes(t.textPlain)) continue;
    out.push({ templateId: t.id, content: t.textPlain, categoryIds: t.categoryIds, calm: s.calm, used: n });
  }
  return out.sort((a, b) => b.calm - a.calm || (a.templateId < b.templateId ? -1 : 1));
}
