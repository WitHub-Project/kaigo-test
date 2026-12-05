import { describe, expect, it } from 'vitest';
import { extractPatientWords } from '../src/extract';

describe('本人の言葉の取り出し', () => {
  it.each([
    ['やっぱり田舎の家に帰らなきゃ', '田舎の家'],
    ['財布がないの、誰かが持っていった', '財布'],
    ['娘の花子はどこにいるの', '娘の花子'],
    ['お母さんが待ってるから帰らないと', 'お母さん'],
    ['主人の会社に行かなきゃいけない', '主人の会社'],
    ['トイレに行きたい', 'トイレ'],
    ['うちに帰りたい', 'うち'],
  ])('%s → %s', (text, want) => {
    expect(extractPatientWords(text)[0]).toBe(want);
  });
  it('避ける話題・否定語・長すぎる語は使わない', () => {
    expect(extractPatientWords('息子の嫁が来ない', { avoidTopics: ['息子'] })).not.toContain('息子の嫁');
    expect(extractPatientWords('ここはどこなの')).toEqual([]);
    expect(extractPatientWords('東京都千代田区丸の内一丁目二番地三号の家')).toEqual([]);
  });
});
