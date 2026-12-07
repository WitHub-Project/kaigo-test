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
    // 活用した形（P13-05）
    ['足が痛くて歩けない', 'pain'],
    ['足がいたくて歩けない', 'pain'],
    ['お腹が痛くなってきた', 'pain'],
    ['さっきまで頭が痛かった', 'pain'],
    ['腰が痛む', 'pain'],
    ['膝の痛みがひどい', 'pain'],
    ['胸が痛んで眠れない', 'pain'],
    ['息が苦しくて', 'pain'],
    ['胸がくるしくなる', 'pain'],
    ['死にたくなる', 'selfharm'],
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
    // 活用した形の打ち消し・ほかの意味（P13-05）
    '痛くないよ',
    'もう苦しくはない',
    '死にたくない',
    'ずっとここにいたくて',
    'お母さんにあいたくて',
    'もっと一緒にいたかった',
  ])('「%s」は緊急としない', async (text) => {
    expect(await risk(text)).toBe('none');
  });
});
