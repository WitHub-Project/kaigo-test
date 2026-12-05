/**
 * 係数と閾値の調整（P9-03）。施設から受け取った調整用の記録（toTuningRecord の JSONL）を読み、
 * 1) 使った文が同じ枠のほかの候補より上に来る割合（落ち着いた対話を重く数える）を最大にする係数を探し、
 * 2) カテゴリの自信の度合いごとに、介護者が場面を直した割合を出して minCategoryConfidence の目安を示す。
 * 結果は提案だけで、反映は人が判断する（コンテンツの scoring を書き換えて監修に回す）
 */
import { BREAKDOWN_KEYS, rescore, type TuningRecord, type Weights } from '@yorisoi/engine';

/** 対話のあとの様子ごとの重み（落ち着いたときの選択を最も信じる） */
export const OUTCOME_WEIGHT = { calm: 1, unchanged: 0.5, worse: 0, none: 0.5 } as const;

export interface Pair {
  pos: number[];
  neg: number[];
  weight: number;
}

/** 使った文（pos）と、同じ枠で見せた・見せられたはずの文（neg）の組を作る */
export function pairsOf(records: TuningRecord[]): Pair[] {
  const out: Pair[] = [];
  for (const r of records) {
    const weight = OUTCOME_WEIGHT[r.outcome ?? 'none'];
    if (weight === 0) continue;
    for (const g of r.groups) {
      if (g.usedIndex === null) continue;
      const pos = g.items[g.usedIndex]!;
      g.items.forEach((it, i) => {
        if (i !== g.usedIndex) out.push({ pos: pos.b, neg: it.b, weight });
      });
    }
  }
  return out;
}

/** 重み付きの順位の正しさ（同点は半分） */
export function pairAccuracy(pairs: Pair[], w: Weights): number {
  let ok = 0;
  let total = 0;
  for (const p of pairs) {
    const d = rescore(p.pos, w) - rescore(p.neg, w);
    ok += p.weight * (d > 1e-9 ? 1 : Math.abs(d) <= 1e-9 ? 0.5 : 0);
    total += p.weight;
  }
  return total ? ok / total : 0;
}

export const GRID = [0, 0.25, 0.5, 1, 1.5, 2, 3, 4] as const;

/**
 * 座標ごとの探索（決定的）。sim の係数は尺度の基準として固定する。
 * 改善が minGain に満たない変更はしない（少ないデータで係数を振り回さない）
 */
export function searchWeights(pairs: Pair[], start: Weights, { passes = 3, minGain = 0.005 } = {}): Weights {
  const w = { ...start };
  let best = pairAccuracy(pairs, w);
  for (let pass = 0; pass < passes; pass++) {
    let changed = false;
    for (const k of BREAKDOWN_KEYS) {
      if (k === 'sim') continue;
      for (const v of GRID) {
        if (v === w[k]) continue;
        const trial = { ...w, [k]: v };
        const acc = pairAccuracy(pairs, trial);
        if (acc > best + minGain) {
          best = acc;
          w[k] = v;
          changed = true;
        }
      }
    }
    if (!changed) break;
  }
  return w;
}

export interface ConfidenceRow {
  from: number;
  to: number;
  n: number;
  corrected: number;
}

/** 自信の度合い（0.1 刻み）ごとの、場面を直した割合 */
export function confidenceTable(records: TuningRecord[]): ConfidenceRow[] {
  const rows: ConfidenceRow[] = Array.from({ length: 10 }, (_, i) => ({ from: i / 10, to: (i + 1) / 10, n: 0, corrected: 0 }));
  for (const r of records) {
    const row = rows[Math.min(9, Math.max(0, Math.floor(r.confidence * 10)))]!;
    row.n++;
    if (r.categoryCorrected) row.corrected++;
  }
  return rows;
}

/**
 * 閾値の目安：それより上のどの区間でも、直した割合が maxRate 以下になる最小の下限。
 * 記録が minN 未満の区間は判断に使わない
 */
export function suggestThreshold(rows: ConfidenceRow[], { maxRate = 0.2, minN = 20 } = {}): number | null {
  let suggestion: number | null = null;
  for (let i = rows.length - 1; i >= 0; i--) {
    const r = rows[i]!;
    if (r.n < minN) continue;
    if (r.corrected / r.n > maxRate) break;
    suggestion = r.from;
  }
  return suggestion;
}

export interface TuneReport {
  records: number;
  pairs: number;
  current: { weights: Weights; accuracy: number };
  suggested: { weights: Weights; accuracy: number };
  confidence: ConfidenceRow[];
  threshold: number | null;
  enoughData: boolean;
}

export const MIN_PAIRS = 200;

export function tune(records: TuningRecord[], current: Weights): TuneReport {
  const pairs = pairsOf(records);
  const suggested = searchWeights(pairs, current);
  const confidence = confidenceTable(records);
  return {
    records: records.length,
    pairs: pairs.length,
    current: { weights: current, accuracy: pairAccuracy(pairs, current) },
    suggested: { weights: suggested, accuracy: pairAccuracy(pairs, suggested) },
    confidence,
    threshold: suggestThreshold(confidence),
    enoughData: pairs.length >= MIN_PAIRS,
  };
}

export function parseJsonl(text: string): TuningRecord[] {
  return text
    .split(/\r?\n/u)
    .filter((l) => l.trim())
    .map((l) => JSON.parse(l) as TuningRecord)
    .filter((r) => r.v === 1 && Array.isArray(r.groups));
}

export function reportMarkdown(r: TuneReport, currentThreshold: number): string {
  const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
  const lines = [
    '# 係数と閾値の調整（提案）',
    '',
    `記録 ${r.records}件・比較の組 ${r.pairs}件${r.enoughData ? '' : `（${MIN_PAIRS}組未満のため参考値。係数は変えないでください）`}`,
    '',
    '| 係数 | 現在 | 提案 |',
    '| --- | --- | --- |',
    ...BREAKDOWN_KEYS.map((k) => `| ${k} | ${r.current.weights[k]} | ${r.suggested.weights[k]}${r.suggested.weights[k] !== r.current.weights[k] ? ' ←' : ''} |`),
    `| 順位の正しさ | ${pct(r.current.accuracy)} | ${pct(r.suggested.accuracy)} |`,
    '',
    '## カテゴリの自信と、場面を直した割合',
    '',
    '| 自信 | 件数 | 直した割合 |',
    '| --- | --- | --- |',
    ...r.confidence.filter((c) => c.n > 0).map((c) => `| ${c.from.toFixed(1)}〜${c.to.toFixed(1)} | ${c.n} | ${pct(c.corrected / c.n)} |`),
    '',
    `minCategoryConfidence：現在 ${currentThreshold}、目安 ${r.threshold ?? '判断できるだけの記録がありません'}`,
    '',
    '反映するときは content/source の scoring を書き換え、評価（pnpm --filter @yorisoi/eval eval）で下がらないことを確かめてから監修に回す。',
    '',
  ];
  return lines.join('\n');
}
