import { describe, expect, it } from 'vitest';
import { respectfulTitles } from '../src/build-content';

describe('respectfulTitles（本人を尊重する語）', () => {
  const behaviors = [{ labelWords: ['異食', '妄想', '幻覚', '失語'] }];
  it('ラベル語だけの括弧書きを題から外し、元の題を残す', () => {
    const [a, b, c] = respectfulTitles(
      [
        { id: 'C06', title: 'お金や物を盗られたと言う（物盗られ妄想）' },
        { id: 'C12', title: '食べられない物を口に入れる・食べ過ぎる（異食・過食）' },
        { id: 'C02', title: '帰宅要求とともに興奮している（怒鳴る・手を上げる）' },
      ],
      behaviors,
    );
    expect(a).toMatchObject({ title: 'お金や物を盗られたと言う', sourceTitle: 'お金や物を盗られたと言う（物盗られ妄想）' });
    expect(b!.title).toBe('食べられない物を口に入れる・食べ過ぎる');
    expect(c).toEqual({ id: 'C02', title: '帰宅要求とともに興奮している（怒鳴る・手を上げる）' });
  });
  it('本文の「物盗られ妄想」は、引用でなければ言い換える', () => {
    const [a] = respectfulTitles([{ id: 'X', title: 't', points: ['黙って片付けると物盗られ妄想につながる', '「物盗られ妄想」と決めつけない'] }], behaviors);
    expect((a as { points: string[] }).points).toEqual(['黙って片付けると「盗られた」という不安につながる', '「物盗られ妄想」と決めつけない']);
  });
});
