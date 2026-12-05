import { describe, expect, it } from 'vitest';
import { timeOfDayOf, greetingOf } from '../src';

const at = (h: number, m = 0) => new Date(2026, 11, 5, h, m).getTime();

describe('timeOfDayOf', () => {
  it.each([
    [3, 'lateNight'],
    [4, 'early'],
    [6, 'morning'],
    [9, 'morning'],
    [10, 'daytime'],
    [15, 'evening'],
    [17, 'evening'],
    [18, 'night'],
    [22, 'lateNight'],
    [23, 'lateNight'],
    [0, 'lateNight'],
  ])('%i時は %s', (h, expected) => {
    expect(timeOfDayOf(at(h))).toBe(expected);
  });

  it('あいさつ', () => {
    expect(greetingOf('morning')).toBe('おはようございます');
    expect(greetingOf('evening')).toBe('こんにちは');
    expect(greetingOf('lateNight')).toBe('こんばんは');
  });
});
