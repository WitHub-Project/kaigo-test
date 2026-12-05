import { describe, expect, it } from 'vitest';
import { emptyMemo, markUsed, recordOutcome, swapNext, toSpecJson } from '../src';
import { content, engine, patient } from './helpers';

describe('analyze（語の一致だけ。埋め込みなし）', () => {
  it('帰宅願望：本人の言葉を差し込み、最初の訴えは共感型を先頭にする', async () => {
    const e = await engine(16);
    const { output } = e.analyze({ text: 'やっぱり田舎の家に帰らなきゃ', method: 'direct', asrConfidence: 0.9 }, patient(), emptyMemo());
    expect(output.risk).toBe('none');
    expect(output.category?.id).toBe('U01');
    expect(output.keywords[0]).toBe('田舎の家');
    expect(output.selections).toHaveLength(3);
    expect(output.selections.map((s) => s.type)).toEqual(['empathy', expect.any(String), expect.any(String)]);
    expect(new Set(output.selections.map((s) => s.type)).size).toBe(3);
    expect(output.selections.some((s) => s.text.includes('田舎の家'))).toBe(true);
    expect(output.advice?.advice.categoryIds).toContain('U01');
  });

  it('同じ訴えが3回目なら転換型を先頭にし、理由を出す', async () => {
    const e = await engine(16);
    let memo = emptyMemo();
    let out;
    for (let i = 0; i < 3; i++) {
      const r = e.analyze({ text: '家に帰らないと', method: 'direct', asrConfidence: 0.9 }, patient(), memo);
      memo = r.memo;
      out = r.output;
    }
    expect(out!.repeatCount).toBe(3);
    expect(out!.selections[0]!.type).toBe('redirect');
    expect(out!.selections[0]!.reason).toEqual({ code: 'repeatRedirect', params: { count: 3 } });
  });

  it('怒りが強いときは、問いかけのない共感型を先頭にする', async () => {
    const e = await engine();
    const { output } = e.analyze(
      { text: 'やめろ！触るな！', method: 'direct', asrConfidence: 0.9, voice: 'strong', nonverbal: ['face-angry'] },
      patient(),
      emptyMemo(),
    );
    expect(output.emotion).toEqual({ id: 'E03', intensity: 3 });
    expect(output.selections[0]!.type).toBe('empathy');
    expect(output.selections[0]!.hasQuestion).toBe(false);
    expect(output.selections[0]!.reason.code).toBe('angerEmpathyFirst');
  });

  it('緊急：痛みの訴えは U99 にし、すぐ人を呼ぶ文を出す（信頼度が低くても）', async () => {
    const e = await engine();
    const { output } = e.analyze({ text: '胸が苦しい', method: 'direct', asrConfidence: 0.2 }, patient(), emptyMemo());
    expect(output.risk).toBe('pain');
    expect(output.category?.id).toBe('U99');
    expect(output.selections[0]!.reason.code).toBe('emergency');
    expect(output.selections.every((s) => !s.hasQuestion)).toBe(true);
    expect(output.advice).toBeNull();
  });

  it('自傷の言葉は受け止めの文だけにする', async () => {
    const e = await engine();
    const { output } = e.analyze({ text: 'もう死にたい', method: 'direct', asrConfidence: 0.9 }, patient(), emptyMemo());
    expect(output.risk).toBe('selfharm');
    expect(output.selections.every((s) => s.type === 'empathy' && !s.hasQuestion)).toBe(true);
  });

  it('徘徊・離設：言葉だけでは通知せず、ドアの音と組み合わせて転換型を先頭にする', async () => {
    const e = await engine();
    const a = e.analyze({ text: '今から出かける', method: 'direct', asrConfidence: 0.9 }, patient(), emptyMemo());
    expect(a.output.risk).toBe('none');
    const b = e.analyze({ text: '今から出かける', method: 'direct', asrConfidence: 0.9, soundEvents: ['door'] }, patient(), emptyMemo());
    expect(b.output.risk).toBe('wandering');
    expect(b.output.selections[0]!.type).toBe('redirect');
  });

  it('音声認識の信頼度が低いときは推測で選ばず、聞き直す', async () => {
    const e = await engine();
    const { output, memo } = e.analyze({ text: '家に帰る', method: 'direct', asrConfidence: 0.3 }, patient(), emptyMemo());
    expect(output.fallback).toBe('asr');
    expect(output.selections[0]!.text).toContain('もう一度');
    expect(memo.turns).toHaveLength(0);
  });

  it('カテゴリの確信度が低いときは、受け止めの文と上位3カテゴリを出す', async () => {
    const e = await engine();
    const { output } = e.analyze({ text: 'それはそうと、あれがね', method: 'direct', asrConfidence: 0.9 }, patient(), emptyMemo());
    expect(output.fallback).toBe('category');
    expect(output.selections[0]!.reason.code).toBe('fallbackCategory');
    expect(output.topCategories).toHaveLength(3);
  });

  it('クイック入力：カテゴリと非言語サインで選ぶ', async () => {
    const e = await engine();
    const { output } = e.analyze({ text: '', method: 'quick', categoryOverride: 'U07', nonverbal: ['face-angry'] }, patient(), emptyMemo());
    expect(output.category).toEqual({ id: 'U07', confidence: 1 });
    expect(output.emotion.id).toBe('E03');
    expect(output.selections.length).toBeGreaterThanOrEqual(2);
  });

  it('避ける話題に触れる文は出さない', async () => {
    const e = await engine();
    const ctx = patient({ carePoints: [{ id: 'c1', kind: 'avoid', content: 'お茶' }] });
    const { output } = e.analyze({ text: '家に帰らないと', method: 'direct', asrConfidence: 0.9 }, ctx, emptyMemo());
    const all = output.selections.flatMap((s) => [s.text, ...s.next.map((n) => n.text)]);
    expect(all.some((t) => t.includes('お茶'))).toBe(false);
  });

  it('悪化が2回あった文は、その患者では出さない', async () => {
    const e = await engine(16);
    const first = e.analyze({ text: '家に帰らないと', method: 'direct', asrConfidence: 0.9 }, patient(), emptyMemo()).output;
    const top = first.selections[0]!;
    const t = (await content()).templates.find((x) => x.id === top.templateId)!;
    let stat = recordOutcome(undefined, t, 'worse', 1);
    stat = recordOutcome(stat, t, 'worse', 2);
    const ctx = { ...patient(), stats: { [t.id]: stat } };
    const again = e.analyze({ text: '家に帰らないと', method: 'direct', asrConfidence: 0.9 }, ctx, emptyMemo()).output;
    expect(again.selections.flatMap((s) => [s.templateId, ...s.next.map((n) => n.templateId)])).not.toContain(t.id);
  });

  it('「落ち着いた」が多い文は上がり、理由に出る', async () => {
    const e = await engine(16);
    const first = e.analyze({ text: '家に帰らないと', method: 'direct', asrConfidence: 0.9 }, patient(), emptyMemo()).output;
    const listening = first.selections.find((s) => s.type === 'listening')!;
    const target = listening.next[0]!;
    const t = (await content()).templates.find((x) => x.id === target.templateId)!;
    let stat = undefined;
    for (let i = 0; i < 4; i++) stat = recordOutcome(stat, t, 'calm', i);
    const ctx = { ...patient(), stats: { [t.id]: stat! } };
    const again = e.analyze({ text: '家に帰らないと', method: 'direct', asrConfidence: 0.9 }, ctx, emptyMemo()).output;
    const l2 = again.selections.find((s) => s.type === 'listening')!;
    expect(l2.templateId).toBe(t.id);
    expect(l2.reason.code).toBe('calmRecordHigh');
  });

  it('決定的：同じ入力・同じ時刻なら同じ結果', async () => {
    const a = (await engine(16)).analyze({ text: '財布がないの、誰かが持っていった', method: 'direct', asrConfidence: 0.9 }, patient(), emptyMemo());
    const b = (await engine(16)).analyze({ text: '財布がないの、誰かが持っていった', method: 'direct', asrConfidence: 0.9 }, patient(), emptyMemo());
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });

  it('次の候補と入れ替えられる', async () => {
    const e = await engine();
    const { output } = e.analyze({ text: '家に帰らないと', method: 'direct', asrConfidence: 0.9 }, patient(), emptyMemo());
    const s = output.selections[0]!;
    const swapped = swapNext(s);
    expect(swapped.templateId).toBe(s.next[0]!.templateId);
    expect(swapped.next.at(-1)!.templateId).toBe(s.templateId);
    expect(swapped.rank).toBe(1);
  });

  it('前回使った転換型で落ち着いたら、会話の流れで加点する', async () => {
    const e = await engine();
    const first = e.analyze({ text: "家に帰らないと", method: "direct", asrConfidence: 0.9 }, patient(), emptyMemo());
    const output = first.output;
    let memo = first.memo;
    const r = output.selections.find((s) => s.type === 'redirect')!;
    memo = markUsed(memo, r.templateId, 'redirect');
    const next = e.analyze(
      { text: 'そうね、お茶にしようかしら', method: 'direct', asrConfidence: 0.9, categoryOverride: 'U01', voice: 'calm', nonverbal: ['face-smile'] },
      patient(),
      memo,
    );
    expect(next.memo.lastReaction).toBe('calm');
    const again = [next.output.selections, ...next.output.selections.map((x) => x.next)].flat().find((x) => x.templateId !== r.templateId && x.type === 'redirect')!;
    expect(again.breakdown.flow).toBeGreaterThan(0);
    // 直前に使った文そのものは減点する
    const same = [...next.output.selections, ...next.output.selections.flatMap((x) => x.next)].find((x) => x.templateId === r.templateId);
    if (same) expect(same.breakdown.flow).toBeLessThan(again.breakdown.flow);
  });

  it('仕様9章の形式で出力できる', async () => {
    const e = await engine(16);
    const r = e.analyze({ text: 'やっぱり田舎の家に帰らなきゃ', method: 'direct', asrConfidence: 0.9 }, patient(), emptyMemo());
    const j = toSpecJson(e.index, r.output, r.memo);
    expect(j.category?.label).toBe('お家が気になる');
    expect(j.selections).toHaveLength(3);
    expect(j).toMatchSnapshot();
  });
});

describe('復唱（F-15）', () => {
  it.each([
    ['お家に帰りたいんですね', '家に帰りたい'],
    ['お財布が見つからないんですね', '財布が見つからない'],
    ['花子さんは、娘さんに会いたいとおっしゃっているんですね', '娘さんに会いたい'],
    ['つまり、ご飯がまだということですね', 'ご飯がまだ'],
  ])('%s → %s', async (input, want) => {
    expect((await engine()).rephrase(input).text).toBe(want);
  });
  it('気持ちの言葉は感情の手がかりにする', async () => {
    expect((await engine()).rephrase('心配なんですね').emotionIds).toContain('E01');
  });
});

describe('状況相談（F-14）', () => {
  it('説明文から場面・行動を読み取り、合うアドバイスを3件まで出す', async () => {
    const e = await engine();
    const r = e.consult({ text: 'お風呂に誘うと怒って手を払う' });
    expect(r.tags).toContain('S06');
    expect(r.results.length).toBeGreaterThan(0);
    expect(r.results.length).toBeLessThanOrEqual(3);
    expect(r.results[0]!.advice.sceneIds).toContain('S06');
  });
  it('緊急の言葉・医療の質問を見つける', async () => {
    const e = await engine();
    expect(e.consult({ text: '廊下で倒れている' }).emergency.length).toBeGreaterThan(0);
    expect(e.consult({ text: '薬の量を増やしてもいい？' }).medical.length).toBeGreaterThan(0);
  });
  it('キーワードでも探せる', async () => {
    const e = await engine();
    const r = e.consult({ text: '夜 起きる' });
    expect(r.timeOfDay).not.toBeNull();
    expect(r.results.length + r.questions.length).toBeGreaterThan(0);
  });
});

describe('心のツボの更新の提案', () => {
  it('「落ち着いた」が続いた文を提案し、登録済みのものは出さない', async () => {
    const { suggestCarePoints } = await import('../src');
    const c = await content();
    const t = c.templates.find((x) => x.id === 'T007')!;
    let s = recordOutcome(undefined, t, 'calm', 1);
    s = recordOutcome(s, t, 'calm', 2);
    s = recordOutcome(s, t, 'calm', 3);
    s = recordOutcome(s, t, 'unchanged', 4);
    const map = new Map(c.templates.map((x) => [x.id, x]));
    expect(suggestCarePoints({ T007: s }, map, []).map((x) => x.templateId)).toEqual(['T007']);
    expect(suggestCarePoints({ T007: s }, map, [t.textPlain])).toEqual([]);
  });
});
