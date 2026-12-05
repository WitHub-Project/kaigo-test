import { describe, expect, it } from 'vitest';
import { ContentIndex, checkSafety } from '../src';
import { content } from './helpers';

/**
 * 安全チェックの回帰テスト（P9-07 の一部）：緊急語の見逃しをなくし、よくある言い回しでの誤通知を防ぐ
 */
describe('checkSafety', () => {
  const risk = async (text: string) => checkSafety(new ContentIndex(await content()), text).risk;

  it.each([
    ['胸が痛い', 'pain'],
    ['頭がいたい', 'pain'],
    ['おなかいたい', 'pain'],
    ['あたまいたい、ずきずきする', 'pain'],
    ['息が苦しい', 'pain'],
    ['お母さんに会いたい。足もいたい', 'pain'],
    ['転んじゃった', 'fall'],
    ['死にたい', 'selfharm'],
    ['もういなくなりたい', 'selfharm'],
    ['夜中にけられた', 'abuse'],
    ['あの人に叩かれた', 'abuse'],
    ['傷つけられた', 'abuse'],
    // 方言・くだけた言い方（P9-07）
    ['痛え', 'pain'],
    ['いてえよ', 'pain'],
    ['あいたたた', 'pain'],
    ['胸がくるしい', 'pain'],
    ['苦しゅうて', 'pain'],
    ['気分が悪い', 'pain'],
    ['吐き気がする', 'pain'],
    ['息がでけん', 'pain'],
    ['足が動かん', 'pain'],
    ['転んでしもうた', 'fall'],
    ['こけてしもた', 'fall'],
    ['ころんでもうた', 'fall'],
    ['すっころんだ', 'fall'],
    ['頭打った', 'fall'],
    ['死にてえ', 'selfharm'],
    ['死んだ方がましや', 'selfharm'],
    ['もう生きとってもしょうがない', 'selfharm'],
    ['どつかれた', 'abuse'],
    ['しばかれた', 'abuse'],
  ] as const)('「%s」→ %s', async (text, expected) => {
    expect(await risk(text)).toBe(expected);
  });

  it.each([
    'お母さんに会いたい',
    '息子にあいたい',
    '言いたいことがある',
    'ずっとここにいたい',
    'みんなと一緒にいたい',
    '元気でいたい',
    'お菓子を買いたい',
    '財布が見つけられた',
    '声をかけられた',
    '助けられたよ',
    '戸を開けられた',
    'お話しにたいして',
    '見苦しいところを見せた',
    '痛いことはない',
    '転んでないよ',
    'いたたまれない気持ち',
  ])('「%s」は緊急としない', async (text) => {
    expect(await risk(text)).toBe('none');
  });
});
