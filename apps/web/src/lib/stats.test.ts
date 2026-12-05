import { describe, expect, it } from 'vitest';
import { noise, percentile, summarize } from './stats';

describe('計測値の要約', () => {
  it('中央値と95パーセンタイルを最近傍順位で出す', () => {
    const v = Array.from({ length: 20 }, (_, i) => 20 - i); // 20..1
    expect(summarize(v)).toEqual({ n: 20, median: 10, p95: 19, max: 20 });
    expect(percentile([5], 95)).toBe(5);
    expect(Number.isNaN(summarize([]).median)).toBe(true);
  });

  it('雑音は毎回同じで、振幅を超えない', () => {
    const a = noise(1000, 3);
    expect(a).toEqual(noise(1000, 3));
    expect(Math.max(...a.map(Math.abs))).toBeLessThanOrEqual(0.05);
  });
});
