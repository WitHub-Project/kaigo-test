import { describe, expect, it } from 'vitest';
import { cer, corpusCer, editDistance, normalizeForCer } from '../src/cer';

describe('CER', () => {
  it('編集距離', () => {
    expect(editDistance('かえりたい', 'かえりたい')).toBe(0);
    expect(editDistance('かえりたい', 'かえたい')).toBe(1);
    expect(editDistance('', 'あ')).toBe(1);
  });
  it('正規化：句読点・空白・カタカナの違いは誤りにしない', () => {
    expect(normalizeForCer('トイレ、行きたい。')).toBe('といれ行きたい');
    expect(cer('財布がないの、誰か', '財布がないの誰か')).toBe(0);
  });
  it('全体のCERは文字数で重み付け', () => {
    expect(corpusCer([
      { reference: 'あいうえお', hypothesis: 'あいうえお' },
      { reference: 'かき', hypothesis: 'か' },
    ])).toBeCloseTo(1 / 7);
  });
});
