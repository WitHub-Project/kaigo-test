import { describe, expect, it } from 'vitest';
import { slideOrder } from './slide-order';

describe('声かけのスライドの並び（P15-02）', () => {
  const prev = ['A', 'B', 'C', 'D', 'E', 'F'];
  it('送った（輪を回した）だけなら、並びはそのまま', () => {
    expect(slideOrder(prev, ['C', 'D', 'E', 'F', 'A', 'B'])).toBe(prev);
    expect(slideOrder(prev, ['F', 'A', 'B', 'C', 'D', 'E'])).toBe(prev);
    expect(slideOrder(prev, prev)).toBe(prev);
  });
  it('同じ6件でも順が変わったら（判断し直し）、新しい順で作り直す', () => {
    const ring = ['A', 'C', 'B', 'D', 'E', 'F'];
    expect(slideOrder(prev, ring)).toBe(ring);
  });
  it('候補が入れ替わった・数が違うときも作り直す', () => {
    const other = ['A', 'B', 'C', 'D', 'E', 'G'];
    expect(slideOrder(prev, other)).toBe(other);
    const fewer = ['A', 'B', 'C'];
    expect(slideOrder(prev, fewer)).toBe(fewer);
    expect(slideOrder(prev, [])).toEqual([]);
  });
});
