import { describe, expect, it } from 'vitest';
import { PAST_TURNS, pushPast } from './past-turns';

const t = (id: string) => ({ selectionId: id });

describe('前の対応（P16-03）', () => {
  it('新しい順に足し、5件を超えたら古いものを外す', () => {
    let past: { selectionId: string }[] = [];
    for (const id of ['1', '2', '3', '4', '5', '6', '7']) past = pushPast(past, t(id));
    expect(PAST_TURNS).toBe(5);
    expect(past.map((p) => p.selectionId)).toEqual(['7', '6', '5', '4', '3']);
  });
  it('今の対応がないときと、同じ対応を二重に足すときは変えない', () => {
    const past = [t('1')];
    expect(pushPast(past, null)).toBe(past);
    expect(pushPast(past, t('1'))).toBe(past);
  });
});
