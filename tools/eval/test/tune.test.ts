import { describe, expect, it } from 'vitest';
import { BREAKDOWN_KEYS, rescore, type TuningRecord, type Weights } from '@yorisoi/engine';
import { confidenceTable, pairAccuracy, pairsOf, parseJsonl, suggestThreshold, tune } from '../src/tune';

/** 決まった順の擬似乱数（テストを毎回同じにする） */
function lcg(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

const base: Weights = { sim: 2, emo: 1, flow: 1, fit: 3, tsubo: 1, time: 0.5, own: 0.5 };

/** 「本当の好み」の係数で使う文を決めた記録を作る */
function synth(truth: Weights, n: number, seed = 1): TuningRecord[] {
  const rnd = lcg(seed);
  const out: TuningRecord[] = [];
  for (let i = 0; i < n; i++) {
    const items = Array.from({ length: 4 }, (_, j) => ({ templateId: `T${j}`, b: BREAKDOWN_KEYS.map(() => Math.round(rnd() * 100) / 100) }));
    const scores = items.map((it) => rescore(it.b, truth));
    const usedIndex = scores.indexOf(Math.max(...scores));
    const confidence = Math.round(rnd() * 100) / 100;
    out.push({
      v: 1,
      categoryId: 'U01',
      confidence,
      categoryCorrected: confidence < 0.4 ? rnd() < 0.6 : rnd() < 0.05,
      swapped: usedIndex > 0,
      outcome: 'calm',
      groups: [{ type: 'empathy', rank: 1, items, usedIndex }],
    });
  }
  return out;
}

describe('係数の調整', () => {
  it('本当の好みに近い係数を見つけ、順位の正しさが上がる', () => {
    const truth: Weights = { ...base, fit: 0, emo: 4 };
    const records = synth(truth, 300);
    const r = tune(records, base);
    expect(r.enoughData).toBe(true);
    expect(r.suggested.accuracy).toBeGreaterThan(r.current.accuracy + 0.05);
    expect(r.suggested.weights.emo).toBeGreaterThan(base.emo);
    expect(r.suggested.weights.fit).toBeLessThan(base.fit);
    expect(r.suggested.weights.sim).toBe(base.sim);
  });

  it('同じ入力なら同じ提案になる', () => {
    const records = synth({ ...base, tsubo: 3 }, 120, 7);
    expect(tune(records, base)).toEqual(tune(records, base));
  });

  it('悪化した対話の選択は数えず、使っていない枠は組を作らない', () => {
    const [a] = synth(base, 1);
    const worse: TuningRecord = { ...a!, outcome: 'worse' };
    const unused: TuningRecord = { ...a!, groups: a!.groups.map((g) => ({ ...g, usedIndex: null })) };
    expect(pairsOf([worse, unused])).toEqual([]);
    expect(pairAccuracy([], base)).toBe(0);
  });

  it('記録が少なければ参考値と示す', () => {
    expect(tune(synth(base, 10), base).enoughData).toBe(false);
  });
});

describe('閾値の目安', () => {
  it('直した割合が高い区間より上を目安にする', () => {
    const rows = confidenceTable(synth(base, 1000, 3));
    expect(rows.reduce((n, r) => n + r.n, 0)).toBe(1000);
    expect(suggestThreshold(rows)).toBe(0.4);
  });

  it('記録が足りなければ目安を出さない', () => {
    expect(suggestThreshold(confidenceTable(synth(base, 30)))).toBeNull();
  });
});

it('JSONL の読み込みは別の版や壊れた行を除く', () => {
  const ok = JSON.stringify(synth(base, 1)[0]);
  expect(parseJsonl(`${ok}\n\n{"v":2,"groups":[]}\n`)).toHaveLength(1);
});
