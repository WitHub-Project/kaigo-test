import { describe, expect, it } from 'vitest';
import { BREAKDOWN_KEYS, rescore, toTuningRecord } from '../src';

const b = (sim: number) => ({ sim, emo: 1, flow: 0, fit: 0.5, tsubo: 0, time: 1, own: 0, total: 0 });

describe('調整用の記録', () => {
  it('文字・患者のID・日時を含めず、患者専用の文の ID を伏せる', () => {
    const rec = toTuningRecord(
      {
        categoryId: 'U01',
        confidence: 0.61234,
        categoryCorrected: false,
        swapped: true,
        usedTemplateId: 'P-abc',
        shown: [
          { templateId: 'T2', rank: 2, breakdown: b(0.2), type: 'listening' },
          { templateId: 'T1', rank: 1, breakdown: b(0.9), type: 'empathy', alts: [{ templateId: 'P-abc', breakdown: b(0.5) }] },
        ],
      },
      'calm',
    );
    expect(rec.confidence).toBe(0.612);
    expect(rec.groups.map((g) => g.rank)).toEqual([1, 2]);
    expect(rec.groups[0]!.items.map((i) => i.templateId)).toEqual(['T1', 'own']);
    expect(rec.groups[0]!.usedIndex).toBe(1);
    expect(rec.groups[1]!.usedIndex).toBeNull();
    expect(Object.keys(rec).sort()).toEqual(['categoryCorrected', 'categoryId', 'confidence', 'groups', 'outcome', 'swapped', 'v']);
    expect(JSON.stringify(rec)).not.toMatch(/P-abc|text|patient|at"/u);
  });

  it('係数で点数を計算し直す', () => {
    const w = { sim: 2, emo: 1, flow: 1, fit: 3, tsubo: 1, time: 0.5, own: 0.5 };
    expect(rescore(BREAKDOWN_KEYS.map((k) => b(0.5)[k]), w)).toBeCloseTo(2 * 0.5 + 1 + 3 * 0.5 + 0.5);
  });
});
