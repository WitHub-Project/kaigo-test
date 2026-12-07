import { describe, expect, it } from 'vitest';
import { buildContent } from '../src/build-content';
import { convertText, sameText, V180_SOURCE } from '../src/validation180';

describe('180例版の表記の変換（P11-08）', () => {
  it('「〇〇様」は呼び名の差し込みにし、差し込めないときは「あなた」にする', () => {
    expect(convertText('いつも〇〇様のことを一番に大切に思っている味方ですよ')).toMatchObject({
      text: 'いつも{呼び名}さんのことを一番に大切に思っている味方ですよ',
      textPlain: 'いつもあなたのことを一番に大切に思っている味方ですよ',
      changed: true,
    });
    expect(convertText('〇〇様、今日も穏やかなお顔ですね')?.textPlain).toBe('今日も穏やかなお顔ですね');
  });

  it('「〇〇です」は職員名の差し込みにする（差し込めないときは使わない）', () => {
    expect(convertText('毎日お会いしている〇〇です')).toMatchObject({ text: '毎日お会いしている{職員名}です', textPlain: '' });
  });

  it('先頭の（ ）は言い方の指示にする', () => {
    expect(convertText('（否定せず微笑んで）〇〇さん、こんにちは')).toMatchObject({ text: '{呼び名}さん、こんにちは', textPlain: 'こんにちは', deliveryNote: '否定せず微笑んで' });
  });

  it('曜日・令和の年は端末の日付の差し込みにし、ほかの差し込めない欄がある文は使わない', () => {
    expect(convertText('今日は〇曜日です。ゴミ出しは私たちがしますから大丈夫ですよ')).toMatchObject({
      text: '今日は{曜日}です。ゴミ出しは私たちがしますから大丈夫ですよ',
      textPlain: 'ゴミ出しは私たちがしますから大丈夫ですよ',
    });
    expect(convertText('今は令和{年}年ですよ')).toMatchObject({ text: '今は令和{令和の年}年ですよ', textPlain: '' });
    expect(convertText('〇〇の日ですね')).toBeNull();
    expect(convertText('{季節}ですね')).toBeNull();
    expect(convertText('お子さんのことが気になりますね')).toMatchObject({ text: 'お子さんのことが気になりますね', changed: false });
  });
});

describe('180例版を今の一覧に足す', () => {
  it('ID がぶつからず、同じ文を足さず、カテゴリと感情は今の ID になる', async () => {
    const { bundle } = await buildContent('demo');
    const added = bundle.templates.filter((t) => t.sources.includes(V180_SOURCE));
    expect(added.length).toBeGreaterThan(300);
    for (const t of added) expect(t.id).toMatch(/^T1\d{3}$/u);
    const others = new Set(bundle.templates.filter((t) => !added.includes(t)).map((t) => sameText(t.text)));
    const texts = added.map((t) => sameText(t.text));
    expect(new Set(texts).size).toBe(texts.length);
    expect(texts.some((x) => others.has(x))).toBe(false);
    const cats = new Set(bundle.categories.map((c) => c.id));
    const emos = new Set(bundle.emotions.map((e) => e.id));
    for (const t of added) {
      expect(t.categoryIds.every((c) => cats.has(c)), t.id).toBe(true);
      expect(t.emotionIds.every((e) => emos.has(e)), t.id).toBe(true);
      expect(t.text).not.toMatch(/[〇○]/u);
    }
    // 本人の言葉は、カテゴリの例（分類の手がかり）と想定発話に入る
    expect(bundle.categories.find((c) => c.id === 'U01')!.examples).toContain('そろそろ家に帰らないと、子供が待ってるから');
    expect(bundle.templates.find((t) => t.id === 'T1001')!.expectedUtterances).toContain('そろそろ家に帰らないと、子供が待ってるから');
    // アドバイスと辞書
    expect(bundle.advices.filter((a) => a.sources.includes(V180_SOURCE))).toHaveLength(40);
    expect(bundle.utteranceDict.some((d) => d.note.includes(V180_SOURCE))).toBe(true);
    // 場面・行動は今の ID に読みかえる（C01 は夕方・帰ろうとする）
    const c101 = bundle.advices.find((a) => a.id === 'C101')!;
    expect(c101.sceneIds).toContain('S17');
    expect(c101.behaviorIds).toContain('H05');
    // 状況相談の辞書は、足したアドバイスに結びつく
    const consult = bundle.consultDict.filter((d) => d.note === V180_SOURCE);
    expect(consult.length).toBeGreaterThan(50);
    const advIds = new Set(bundle.advices.map((a) => a.id));
    for (const d of consult) expect(d.adviceIds.every((id) => advIds.has(id)), d.input).toBe(true);
    // 緊急の問答の受け止めの文は、緊急時に探すカテゴリ（U25）に入る
    expect(bundle.templates.find((t) => t.id === 'T1254')!.categoryIds).toEqual(['U25']);
    // 「ワンちゃん」「赤ちゃん」・曜日・令和の年の文も入る（除いた文はない）
    for (const id of ['T1023', 'T1147', 'T1307', 'T1313']) expect(bundle.templates.some((t) => t.id === id), id).toBe(true);
  }, 30000);
});
