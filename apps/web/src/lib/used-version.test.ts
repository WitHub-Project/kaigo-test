import { describe, expect, it } from 'vitest';
import type { SelectionRec } from '../db/types';
import { usedVersion } from './used-version';

const b = { sim: 0, emo: 0, flow: 0, fit: 0, tsubo: 0, time: 0, own: 0, total: 0 };
const shown: SelectionRec['shown'] = [
  { templateId: 'T1', version: 2, rank: 1, score: 1, breakdown: b, reason: 'firstAppeal', alts: [{ templateId: 'T2', version: 3, breakdown: b }] },
  { templateId: 'T4', version: 1, rank: 2, score: 1, breakdown: b, reason: 'firstAppeal', alts: [{ templateId: 'T5', breakdown: b }] },
];

describe('使った声かけの版（P14-04）', () => {
  it('カードの先頭とほかの候補の両方から探す', () => {
    expect(usedVersion(shown, 'T1')).toBe(2);
    expect(usedVersion(shown, 'T2')).toBe(3);
    expect(usedVersion(shown, 'T4')).toBe(1);
  });
  it('版の記録がないときは undefined', () => {
    expect(usedVersion(shown, 'T5')).toBeUndefined();
    expect(usedVersion(shown, 'T9')).toBeUndefined();
  });
});
