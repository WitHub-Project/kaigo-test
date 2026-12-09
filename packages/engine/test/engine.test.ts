import { describe, expect, it } from 'vitest';
import { decideOrder, emptyMemo, markUsed, pickNext, recordOutcome, rotateSelection, seededRandom, swapNext, toSpecJson } from '../src';
import { at, content, engine, patient } from './helpers';
import type { Selection } from '../src';

describe('analyze（語の一致だけ。埋め込みなし）', () => {
  it('帰宅願望：本人の言葉を差し込み、最初の訴えは共感型を先頭にする', async () => {
    const e = await engine(16);
    const { output } = e.analyze({ text: 'やっぱり田舎の家に帰らなきゃ', method: 'direct', asrConfidence: 0.9 }, patient(), emptyMemo());
    expect(output.risk).toBe('none');
    expect(output.category?.id).toBe('U01');
    expect(output.keywords[0]).toBe('田舎の家');
    expect(output.selections).toHaveLength(3);
    expect(output.selections[0]!.type).toBe('empathy');
    expect(new Set(output.selections.map((s) => s.type)).size).toBe(3);
    expect(output.selections.flatMap((s) => [s, ...s.next]).some((s) => s.text.includes('田舎の家'))).toBe(true);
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
    const s = output.selections.find((x) => x.next.length > 0)!;
    const swapped = swapNext(s);
    expect(swapped.templateId).toBe(s.next[0]!.templateId);
    expect(swapped.next.at(-1)!.templateId).toBe(s.templateId);
    expect(swapped.rank).toBe(s.rank);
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

describe('類型ごとに1枚・各6件（P14-02・ADR-0008、P11-07・ADR-0007）', () => {
  const input = (seed?: number) => ({ text: '家に帰らないと', method: 'direct' as const, asrConfidence: 0.9, seed });
  const cards = (o: { selections: Selection[] }) => o.selections.map((s) => [s.templateId, ...s.next.map((n) => n.templateId)]);
  const ids = (o: { selections: Selection[] }) => cards(o).flat();

  it('同じ種なら同じ候補、種を変えると候補が変わる', async () => {
    const e = await engine(16);
    const a = e.analyze(input(1), patient(), emptyMemo()).output;
    const b = e.analyze(input(1), patient(), emptyMemo()).output;
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    const seen = new Set<string>();
    for (let seed = 1; seed <= 20; seed++) seen.add(ids(e.analyze(input(seed), patient(), emptyMemo()).output).join(','));
    expect(seen.size).toBeGreaterThan(1);
  });

  it('共感・傾聴・転換が1枚ずつで、それぞれ6件。文は重ならない', async () => {
    const e = await engine(16);
    for (let seed = 1; seed <= 20; seed++) {
      const o = e.analyze(input(seed), patient(), emptyMemo()).output;
      expect(o.selections).toHaveLength(3);
      expect(new Set(o.selections.map((s) => s.type)).size).toBe(3);
      expect(o.selections.map((s) => s.rank)).toEqual([1, 2, 3]);
      for (const sel of o.selections) {
        expect(sel.next).toHaveLength(5);
        expect(sel.next.every((n) => n.type === sel.type)).toBe(true);
      }
      expect(new Set(ids(o)).size).toBe(18);
    }
  });

  it('各類型で点数の上位3件は、種によらず必ず入る。残りはカテゴリそのものの文から選ぶ', async () => {
    const e = await engine(16);
    const own = new Set((await content()).templates.filter((t) => t.categoryIds.includes('U01')).map((t) => t.id));
    const base = e.analyze(input(), patient(), emptyMemo()).output;
    for (const sel of base.selections) {
      const scores = [sel, ...sel.next].map((c) => c.score);
      // 種がないときは点数の高い順
      expect([...scores].sort((x, y) => y - x)).toEqual(scores);
    }
    const top3 = cards(base).map((c) => c.slice(0, 3));
    for (let seed = 1; seed <= 20; seed++) {
      const o = e.analyze(input(seed), patient(), emptyMemo()).output;
      cards(o).forEach((c, i) => {
        expect(c.slice(0, 3)).toEqual(top3[i]);
        expect(c.slice(3).every((id) => own.has(id))).toBe(true);
      });
    }
  });

  it('怒りが強いときは、共感型のカードに問いかけを入れない', async () => {
    const e = await engine();
    for (let seed = 1; seed <= 10; seed++) {
      const { output } = e.analyze({ text: 'やめろ！触るな！', method: 'direct', asrConfidence: 0.9, voice: 'strong', nonverbal: ['face-angry'], seed }, patient(), emptyMemo());
      const emp = output.selections[0]!;
      expect(emp.type).toBe('empathy');
      expect([emp, ...emp.next].every((c) => !c.hasQuestion)).toBe(true);
    }
  });

  it('前に落ち着いた声かけは、種によらず必ず候補に入る', async () => {
    const e = await engine(16);
    const first = e.analyze(input(1), patient(), emptyMemo()).output;
    const pool = first.selections.flatMap((s) => s.next);
    const target = pool.find((c) => c.type === 'redirect') ?? pool[0]!;
    const t = (await content()).templates.find((x) => x.id === target.templateId)!;
    const ctx = { ...patient(), stats: { [t.id]: recordOutcome(undefined, t, 'calm', 1) } };
    for (let seed = 1; seed <= 20; seed++) {
      const o = e.analyze(input(seed), ctx, emptyMemo()).output;
      const hit = o.selections.find((s) => s.templateId === t.id);
      expect(hit).toBeDefined();
      expect(hit!.reason.code).toBe('calmedBefore');
      // 同じ類型のカードの先頭に置く
      expect(o.selections.find((s) => s.type === hit!.type)!.templateId).toBe(t.id);
    }
  });

  it('悪化が続いた文は、無作為でも出さない', async () => {
    const e = await engine(16);
    const first = e.analyze(input(3), patient(), emptyMemo()).output;
    const t = (await content()).templates.find((x) => x.id === first.selections[0]!.templateId)!;
    const ctx = { ...patient(), stats: { [t.id]: recordOutcome(recordOutcome(undefined, t, 'worse', 1), t, 'worse', 2) } };
    for (let seed = 1; seed <= 20; seed++) {
      const o = e.analyze(input(seed), ctx, emptyMemo()).output;
      expect(o.selections.flatMap((s) => [s.templateId, ...s.next.map((n) => n.templateId)])).not.toContain(t.id);
    }
  });

  it('怒りが強いときは、無作為でも問いかけのない共感型が先頭', async () => {
    const e = await engine();
    for (let seed = 1; seed <= 10; seed++) {
      const { output } = e.analyze({ text: 'やめろ！触るな！', method: 'direct', asrConfidence: 0.9, voice: 'strong', nonverbal: ['face-angry'], seed }, patient(), emptyMemo());
      expect(output.selections[0]!.type).toBe('empathy');
      expect(output.selections[0]!.hasQuestion).toBe(false);
      expect(output.selections[0]!.reason.code).toBe('angerEmpathyFirst');
    }
  });

  it('緊急のときは種によらず、人を呼ぶ文が先頭', async () => {
    const e = await engine();
    for (let seed = 1; seed <= 5; seed++) {
      const { output } = e.analyze({ text: '胸が苦しい', method: 'direct', asrConfidence: 0.9, seed }, patient(), emptyMemo());
      expect(output.selections[0]!.reason.code).toBe('emergency');
    }
  });
});

describe('言いかえ辞書の当て方（P11-08）', () => {
  it('ひらがなで始まる語は、漢字の送りがなの中では当てない', async () => {
    const { dictWordIn } = await import('../src');
    expect(dictWordIn('しゅじんに会いたい', 'いたい')).toBe(false);
    expect(dictWordIn('おなかがいたい', 'いたい')).toBe(true);
    expect(dictWordIn('いたいよ', 'いたい')).toBe(true);
    expect(dictWordIn('会いたい、あしがいたい', 'いたい')).toBe(true);
    expect(dictWordIn('家に帰らなきゃ', '帰らなきゃ')).toBe(true);
  });

  it('「主人に会いたい」は体のつらさにしない', async () => {
    const e = await engine();
    const { output } = e.analyze({ text: '主人に会いたい', method: 'direct', asrConfidence: 0.9 }, patient(), emptyMemo());
    expect(output.category?.id).not.toBe('U19');
  });
});

describe('日付の差し込み（P11-08）', () => {
  it('曜日と令和の年は、注入された時刻から決まる', async () => {
    const { slotValues } = await import('../src');
    const v = slotValues(null, 'daytime', undefined, at(14));
    expect(v.曜日).toBe('土曜日'); // 2026-12-05
    expect(v.令和の年).toBe('8');
    expect(slotValues(null, 'daytime', undefined).曜日).toBeUndefined();
  });
});

describe('seededRandom', () => {
  it('同じ種で同じ列、0以上1未満', () => {
    const a = seededRandom(42);
    const b = seededRandom(42);
    for (let i = 0; i < 100; i++) {
      const x = a();
      expect(x).toBe(b());
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThan(1);
    }
    expect(seededRandom(1)()).not.toBe(seededRandom(2)());
  });
});

describe('会話の段階で並べ順を変える（Issue #3・P14-03）', () => {
  const memo = emptyMemo();
  const calm = { id: 'E11', intensity: 1 as const };
  it('最初の訴えは、落ち着いていても共感型が先頭', () => {
    expect(decideOrder({ emotion: calm, risk: 'none', repeatCount: 1, memo }, []).order[0]).toBe('empathy');
  });
  it('2回目で落ち着いて話しているときは傾聴型が先頭', () => {
    expect(decideOrder({ emotion: calm, risk: 'none', repeatCount: 2, memo }, []).order[0]).toBe('listening');
  });
  it('3回目以降は転換型が先頭', () => {
    expect(decideOrder({ emotion: calm, risk: 'none', repeatCount: 3, memo }, []).order[0]).toBe('redirect');
  });
  it('怒りが強いときは、3回目でも共感型が先頭', () => {
    const d = decideOrder({ emotion: { id: 'E03', intensity: 3 }, risk: 'none', repeatCount: 3, memo }, []);
    expect(d.order[0]).toBe('empathy');
    expect(d.rule?.code).toBe('angerEmpathyFirst');
  });
  // Issue #5：「落ち着いて話している」を、穏やかな感情に限らず判断する
  it('2回目で強さが「弱」なら、感情によらず傾聴型が先頭', () => {
    expect(decideOrder({ emotion: { id: 'E01', intensity: 1 }, risk: 'none', repeatCount: 2, memo }, ['empathy']).order[0]).toBe('listening');
  });
  it('2回目で「落ち着いた声」を選んだら、強さが「中」でも傾聴型が先頭', () => {
    expect(decideOrder({ emotion: { id: 'E01', intensity: 2 }, risk: 'none', repeatCount: 2, memo, voice: 'calm' }, ['empathy']).order[0]).toBe('listening');
  });
  it('2回目でも、強い声・強さ「中」以上・前の声かけで悪化したときは傾聴型にしない', () => {
    const lead: ('empathy' | 'listening' | 'redirect')[] = ['empathy'];
    expect(decideOrder({ emotion: { id: 'E01', intensity: 1 }, risk: 'none', repeatCount: 2, memo, voice: 'strong' }, lead).order[0]).toBe('empathy');
    expect(decideOrder({ emotion: { id: 'E01', intensity: 2 }, risk: 'none', repeatCount: 2, memo }, lead).order[0]).toBe('empathy');
    expect(decideOrder({ emotion: { id: 'E01', intensity: 1 }, risk: 'none', repeatCount: 2, memo: { ...memo, lastReaction: 'worse' } }, lead).order[0]).toBe('empathy');
  });
});

describe('会話の段階で並べ順を変える：analyze を通して（Issue #5）', () => {
  const firstType = (o: { selections: { type: string }[] }) => o.selections[0]!.type;
  it('同じ訴えの1回目は共感型、2回目（落ち着いて）は傾聴型、3回目は転換型が先頭', async () => {
    const e = await engine(16);
    let memo = emptyMemo();
    const types: string[] = [];
    for (let i = 0; i < 3; i++) {
      const r = e.analyze({ text: '家に帰りたいんです', method: 'direct', asrConfidence: 0.9 }, patient(), memo);
      memo = r.memo;
      types.push(firstType(r.output));
    }
    expect(types).toEqual(['empathy', 'listening', 'redirect']);
  });
  it('怒りが強いときは、2回目・3回目でも問いかけのない共感型が先頭', async () => {
    const e = await engine(16);
    let memo = emptyMemo();
    for (let i = 0; i < 3; i++) {
      const r = e.analyze({ text: 'やめろ！触るな！', method: 'direct', asrConfidence: 0.9, voice: 'strong', nonverbal: ['face-angry'] }, patient(), memo);
      memo = r.memo;
      expect(r.output.emotion.id).toBe('E03');
      expect(firstType(r.output)).toBe('empathy');
      expect(r.output.selections[0]!.hasQuestion).toBe(false);
    }
  });
});

describe('ほかの候補から選ぶ（P14-02）', () => {
  it('選んだ文が先頭になり、今の文はその位置に入る', async () => {
    const e = await engine(16);
    const s = e.analyze({ text: '家に帰らないと', method: 'direct', asrConfidence: 0.9 }, patient(), emptyMemo()).output.selections[0]!;
    const p = pickNext(s, 2);
    expect(p.templateId).toBe(s.next[2]!.templateId);
    expect(p.rank).toBe(s.rank);
    expect(p.next[2]!.templateId).toBe(s.templateId);
    expect(p.next.map((x) => x.templateId).filter((_, i) => i !== 2)).toEqual(s.next.map((x) => x.templateId).filter((_, i) => i !== 2));
    expect(pickNext(s, 99)).toBe(s);
  });
});

describe('候補をスライドで送る（P15-02）', () => {
  const ring = (x: { templateId: string; next: { templateId: string }[] }) => [x.templateId, ...x.next.map((n) => n.templateId)];
  it('送っても戻しても、輪の順は変わらない', async () => {
    const e = await engine(16);
    const s = e.analyze({ text: '家に帰らないと', method: 'direct', asrConfidence: 0.9 }, patient(), emptyMemo()).output.selections[0]!;
    const ids = ring(s);
    expect(ids.length).toBeGreaterThan(2);
    const f2 = rotateSelection(s, 2);
    expect(f2.templateId).toBe(ids[2]);
    expect(ring(f2)).toEqual([...ids.slice(2), ...ids.slice(0, 2)]);
    expect(f2.rank).toBe(s.rank);
    const back = rotateSelection(s, -1);
    expect(back.templateId).toBe(ids.at(-1));
    expect(ring(rotateSelection(back, 1))).toEqual(ids);
    expect(ring(rotateSelection(s, ids.length))).toEqual(ids);
    expect(rotateSelection(s, 0)).toBe(s);
  });
  it('ほかの候補がないときはそのまま', async () => {
    const e = await engine(16);
    const s = { ...e.analyze({ text: '家に帰らないと', method: 'direct', asrConfidence: 0.9 }, patient(), emptyMemo()).output.selections[0]!, next: [] };
    expect(rotateSelection(s, 3)).toBe(s);
  });
});
