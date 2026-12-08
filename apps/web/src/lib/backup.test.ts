import { describe, expect, it } from 'vitest';
import { passphraseLength, samePassphrase } from './backup';

describe('合言葉（P15-05）', () => {
  it('日本語も1字を1文字と数える', () => {
    expect(passphraseLength('さくらさくはる')).toBe(7);
    expect(passphraseLength('さくら咲く春の日')).toBe(8);
    // サロゲートペア（𠮷・絵文字）も1文字
    expect(passphraseLength('𠮷野家🌸')).toBe(4);
  });
  it('全角・半角の違いは同じ合言葉として扱う', () => {
    expect(samePassphrase('ｻｸﾗ２０２６', 'サクラ2026')).toBe(true);
    expect(samePassphrase('さくら2026', 'サクラ2026')).toBe(false);
  });
});
