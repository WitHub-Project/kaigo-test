import { describe, expect, it } from 'vitest';
import { ContentIndex, canonicalText, unifySpelling } from '../src';
import { content } from './helpers';

/** 表記のゆれ（P13-04）：音声認識がかなで書いた言葉を、一覧の書き方にそろえる */
describe('unifySpelling', () => {
  it.each([
    ['ごはんはまだですか', 'ご飯はまだですか'],
    ['さいふがない', '財布がない'],
    ['息子にあいたい', '息子に会いたい'],
    ['おうちにかえりたい', 'お家に帰りたい'],
    ['おはらがすいた', 'お腹がすいた'],
    ['ねむれない', '眠れない'],
    ['だれかがとられた', '誰かが盗られた'],
  ])('「%s」→「%s」', (input, expected) => {
    expect(unifySpelling(input)).toBe(expected);
  });

  it('ほかの語の一部は変えない', () => {
    expect(unifySpelling('よだれが出る')).toBe('よだれが出る');
    expect(unifySpelling('だれもいない')).toBe('誰もいない');
    expect(unifySpelling('ここにいたい')).toBe('ここにいたい');
  });

  it('判定に使う文は、表記をそろえてから言いかえ辞書を当てる', async () => {
    const index = new ContentIndex(await content());
    expect(canonicalText(index, 'さいふがない').canonical).toBe(canonicalText(index, '財布がない').canonical);
  });
});
