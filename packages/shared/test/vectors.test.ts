import { describe, expect, it } from 'vitest';
import { VectorMatrix, encodeRows } from '../src/vectors';

const norm = (v: number[]) => {
  const n = Math.hypot(...v);
  return Float32Array.from(v.map((x) => x / n));
};

describe('int8-rowscale', () => {
  it('保存して戻すと内積がほぼ同じ', () => {
    const a = norm([0.1, -0.3, 0.25, 0.9]);
    const b = norm([0.2, 0.1, -0.5, 0.3]);
    const m = VectorMatrix.decode(encodeRows([a, b], 4), 2, 4);
    const exact = a.reduce((s, x, i) => s + x * b[i]!, 0);
    expect(m.dot(0, b)).toBeCloseTo(exact, 2);
    expect(m.maxDot(0, 2, a)).toBeCloseTo(1, 2);
  });
});
