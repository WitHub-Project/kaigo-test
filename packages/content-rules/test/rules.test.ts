import { describe, expect, it } from 'vitest';
import { hasErrors, lintUtteranceText } from '../src';

const rules = (t: string) => lintUtteranceText(t).map((f) => f.rule);

describe('lintUtteranceText', () => {
  it('仕様2.2の例文は通る', () => {
    for (const t of [
      'お家に帰りたいのですね、ご不安ですよね',
      'どんなお家ですか？昔はどんなところにいらしたんですか？',
      'お茶を一杯飲んでから、一緒にゆっくり考えましょうか',
      '{本人の言葉}が気になるんですね',
    ]) {
      expect(hasErrors(lintUtteranceText(t)), t).toBe(false);
    }
  });

  it('問い詰め・否定・命令・子ども扱い・なりすまし・危険な約束・専門用語を見つける', () => {
    expect(rules('なぜそんなことを言うんですか？')).toContain('no-why');
    expect(rules('ここがお家ですよ')).toContain('no-denial');
    expect(rules('もう亡くなっていますよ')).toContain('no-denial');
    expect(rules('座っていなさい')).toContain('no-command');
    expect(rules('〇〇ちゃん、えらいね')).toContain('no-childish');
    expect(rules('お母さんですよ、安心して')).toContain('no-impersonation');
    expect(rules('今から車で送りますね')).toContain('no-unsafe-promise');
    expect(rules('帰宅願望が出ていますね')).toContain('no-jargon');
  });

  it('おやすみなさい は命令口調にしない、ちゃんと は子ども扱いにしない', () => {
    expect(rules('ゆっくりおやすみなさい')).not.toContain('no-command');
    expect(rules('ちゃんと見ていますね')).not.toContain('no-childish');
    // 本人を呼ぶのではない「赤ちゃん」「ワンちゃん」は子ども扱いにしない（P11-08）
    expect(rules('可愛いワンちゃんが待っているんですね')).not.toContain('no-childish');
    expect(rules('赤ちゃんを授かったお気持ちなんですね')).not.toContain('no-childish');
    expect(rules('花子ちゃん、ご飯ですよ')).toContain('no-childish');
  });

  it('長さと文の数', () => {
    expect(rules('一つ目です。二つ目です。三つ目です。')).toContain('sentences');
    const long = lintUtteranceText('あ'.repeat(45));
    expect(long.find((f) => f.rule === 'length')?.severity).toBe('error');
    const slightly = lintUtteranceText('あ'.repeat(33));
    expect(slightly.find((f) => f.rule === 'length')?.severity).toBe('warn');
  });

  it('差し込み欄は最大長で数え、未定義の欄はエラー', () => {
    expect(rules('{本人の言葉}{本人の言葉}{本人の言葉}ですね')).toContain('length');
    expect(rules('{好きな食べ物}はいかがですか？')).toContain('unknown-slot');
  });

  it('なじみのないカタカナ語は注意', () => {
    expect(rules('リハビリテーションに行きましょうか')).toContain('katakana');
    expect(rules('トイレに行きましょうか')).not.toContain('katakana');
  });
});

describe('誤検知しない', () => {
  it.each(['大丈夫ですよ', 'ごめんなさい', '気がかりなんですね', 'そうなんですね。もう少し聞かせてください'])(
    '%s',
    (t) => {
      expect(hasErrors(lintUtteranceText(t))).toBe(false);
    },
  );
});
