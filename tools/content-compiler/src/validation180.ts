/**
 * 一覧（バリデーション会話180例版）を今の一覧に足す（P11-08）
 * - 180例版はカテゴリ・感情・場面・行動のID体系が違うので、validation-180-map.json で今のIDに読みかえる
 * - 定型文は T1+3桁、アドバイスは C1+2桁・G1+2桁 の ID にする（今の一覧の ID とぶつからない）
 * - 今の一覧と同じ文は足さない。「〇〇様」などは差し込み欄（{呼び名}・{職員名}）にし、差し込めない欄がある文は足さない
 * - 状況相談の辞書は、場面・行動を今のIDに読みかえ、アドバイスは足したもの（C1+2桁）に結びつける
 */
import type { CaseAdvice, Category, ConsultDictEntry, Template, UtteranceDictEntry } from '@yorisoi/content-schema';
import type { ResponseType } from '@yorisoi/shared';
import { expandIds, parseSlots, parseType, quoted, splitList, templateTimeHints, type IssueLog } from './parse';
import type { SheetRow } from './xlsx';

export interface Validation180Map {
  categories: Record<string, string[]>;
  emotions: Record<string, string>;
  /** 場面（S）。対応するものがなければ空 */
  scenes: Record<string, string[]>;
  /** 行動（H）。対応するものがなければ空 */
  behaviors: Record<string, string[]>;
}

export interface Validation180Base {
  categories: Category[];
  templates: Template[];
  utteranceDict: UtteranceDictEntry[];
  advices: CaseAdvice[];
  consultDict: ConsultDictEntry[];
}

export const V180_SOURCE = '180例版';

const get = (r: SheetRow, key: string): string => {
  const v = (r.values[key] ?? '').trim();
  return v === '—' || v === '-' ? '' : v;
};

/** 句読点・空白を除いた比べ方（同じ文を足さないため） */
export const sameText = (s: string): string => s.replace(/[\s、。，．！？!?「」『』（）()…]/gu, '');

export interface ConvertedText {
  text: string;
  textPlain: string;
  deliveryNote?: string;
  changed: boolean;
}

/** 応対文の表記を、今の一覧の書き方（差し込み欄・言い方の指示）にそろえる。使えない文は null */
export function convertText(raw: string): ConvertedText | null {
  let text = raw.trim();
  let deliveryNote: string | undefined;
  let changed = false;
  const lead = text.match(/^[（(]([^）)]+)[）)]\s*/u);
  if (lead) {
    deliveryNote = (lead[1] ?? '').trim();
    text = text.slice(lead[0].length).trim();
    changed = true;
  }
  if (/〇〇(様|さん)/u.test(text)) {
    text = text.replace(/〇〇(様|さん)/gu, '{呼び名}さん');
    changed = true;
  }
  if (/〇〇です/u.test(text)) {
    text = text.replace(/〇〇です/gu, '{職員名}です');
    changed = true;
  }
  // 曜日・年は端末の日付から差し込む
  if (/〇曜日/u.test(text)) {
    text = text.replace(/〇曜日/gu, '{曜日}');
    changed = true;
  }
  if (/令和\{年\}年/u.test(text)) {
    text = text.replace(/令和\{年\}年/gu, '令和{令和の年}年');
    changed = true;
  }
  // まだ差し込めない欄が残る文は使わない
  if (/[〇○]/u.test(text) || /\{(?!呼び名\}|職員名\}|曜日\}|令和の年\})[^}]*\}/u.test(text)) return null;
  const slots = parseSlots(text);
  let textPlain = text;
  if (slots.includes('曜日') || slots.includes('令和の年')) {
    // 日付の欄を含む文を除いた残り（なければ空＝差し込めないときは使わない）
    textPlain = text
      .split(/(?<=。)/u)
      .filter((x) => !/\{(曜日|令和の年)\}/u.test(x))
      .join('')
      .trim();
  } else if (slots.includes('職員名')) textPlain = '';
  else if (slots.includes('呼び名')) textPlain = text.replace(/^\{呼び名\}さん、/u, '').replace(/\{呼び名\}さん/gu, 'あなた');
  return { text, textPlain, deliveryNote, changed };
}

export function mergeValidation180(
  wb: Map<string, SheetRow[]>,
  base: Validation180Base,
  map: Validation180Map,
  log: IssueLog,
): Validation180Base & { added: { templates: number; examples: number; dict: number; advices: number; consult: number; skipped: number } } {
  const sheet = (name: string) => {
    const s = wb.get(name);
    if (!s) throw new Error(`180例版にシート「${name}」がありません`);
    return s;
  };
  const where = (s: string, r: SheetRow) => `180例版 ${s} ${r.row}行目`;
  /** 場面・行動の ID を今の ID にする（対応がない ID は誤り、対応先が空なら落とす） */
  const mapTags = (raw: string, w: string): string[] => {
    const out: string[] = [];
    for (const id of expandIds(raw)) {
      const m = id.startsWith('S') ? map.scenes[id] : id.startsWith('H') ? map.behaviors[id] : undefined;
      if (!m) log.error(w, `場面・行動 ${id} の対応がありません（validation-180-map.json）`);
      for (const x of m ?? []) if (!out.includes(x)) out.push(x);
    }
    return out;
  };
  /** アドバイスの ID（C01 → C101、G01 → G101） */
  const adviceId = (id: string) => id.replace(/^([CG])(d{2})$/u, '$11$2');
  const mapCats = (raw: string, w: string): string[] => {
    const out: string[] = [];
    for (const id of expandIds(raw)) {
      const m = map.categories[id];
      if (!m) log.error(w, `カテゴリ ${id} の対応がありません（validation-180-map.json）`);
      for (const x of m ?? []) if (!out.includes(x)) out.push(x);
    }
    return out;
  };

  // 本人の言葉（出典問答一覧）
  const questions = new Map<string, { text: string; categoryId: string }>();
  for (const r of sheet('出典問答一覧')) {
    const id = get(r, '番号');
    if (/^Q\d{3}$/u.test(id)) questions.set(id, { text: get(r, '本人の言葉'), categoryId: get(r, 'カテゴリID') });
  }

  // 180例版のカテゴリの「想定発話の例」（想定発話が足りないときに使う）
  const v180Examples = new Map<string, string[]>();
  for (const r of sheet('②発話カテゴリ')) {
    const raw = get(r, '想定発話の例');
    const q = quoted(raw);
    // 「」がないときは、読点で区切った例と、カテゴリの名前を使う
    v180Examples.set(get(r, 'ID'), q.length ? q : [...splitList(raw), get(r, 'カテゴリ')].filter(Boolean));
  }
  /** （ ）だけの様子の説明（言葉ではない）は、例・想定発話にしない */
  const isSpeech = (x: string) => Boolean(x) && !/^[（(].*[）)]$/u.test(x);

  // 1. カテゴリの例に、本人の言葉を足す（主なカテゴリだけ。分類の手がかりになる）
  let examples = 0;
  const categories = base.categories.map((c) => ({ ...c, examples: [...c.examples] }));
  const catById = new Map(categories.map((c) => [c.id, c]));
  for (const [qid, q] of questions) {
    const first = map.categories[q.categoryId]?.[0];
    const c = first ? catById.get(first) : undefined;
    if (!c || c.emergency || !isSpeech(q.text)) continue;
    if (!c.examples.some((e) => sameText(e) === sameText(q.text))) {
      c.examples.push(q.text);
      if (!c.sources.includes(V180_SOURCE)) c.sources.push(V180_SOURCE);
      examples++;
    }
    void qid;
  }

  // 2. 定型文
  const templates = [...base.templates];
  const seen = new Set(templates.map((t) => sameText(t.text)));
  let skipped = 0;
  const added: Template[] = [];
  for (const r of sheet('①定型文ライブラリ')) {
    const srcId = get(r, 'ID');
    if (!/^T\d{3}$/u.test(srcId)) continue;
    const w = where('①定型文ライブラリ', r);
    const verdict = get(r, '判定');
    if (verdict !== '採用' && verdict !== '修正して採用') {
      log.warn(w, `${srcId}: 判定が「${verdict}」のため足しません`);
      skipped++;
      continue;
    }
    const conv = convertText(get(r, '応対文'));
    if (!conv) {
      log.warn(w, `${srcId}: 差し込めない欄があるため足しません`);
      skipped++;
      continue;
    }
    if (seen.has(sameText(conv.text))) {
      skipped++;
      continue;
    }
    const categoryIds = mapCats(get(r, 'カテゴリID'), w);
    if (categoryIds.length === 0) continue;
    const emotionIds: string[] = [];
    for (const e of splitList(get(r, '対象感情'))) {
      const m = map.emotions[e];
      if (!m) log.error(w, `感情 ${e} の対応がありません（validation-180-map.json）`);
      else if (!emotionIds.includes(m)) emotionIds.push(m);
    }
    const sources = splitList(get(r, '出典（問答）'));
    // 本人の言葉のうち、（ ）だけの様子の説明は想定発話にしない
    const own = sources.map((q) => questions.get(q)?.text ?? '').filter(isSpeech);
    own.push(...expandIds(get(r, 'カテゴリID')).flatMap((c) => v180Examples.get(c) ?? []));
    const fromCategory = categoryIds.flatMap((c) => catById.get(c)?.examples ?? []);
    const expectedUtterances = [...new Set([...own, ...fromCategory])].slice(0, 10);
    let type: ResponseType;
    try {
      type = parseType(get(r, '類型'));
    } catch (e) {
      log.error(w, `${srcId}: ${(e as Error).message}`);
      continue;
    }
    const t: Template = {
      id: `T1${srcId.slice(1)}`,
      version: 1,
      text: conv.text,
      textPlain: conv.textPlain,
      slots: parseSlots(conv.text),
      categoryIds,
      type,
      emotionIds,
      intensity: null,
      conditions: { excludeTimes: [], onlyTimes: [], excludeWhen: [], requiresProfile: [], excludeProfile: [] },
      role: 'normal',
      hasQuestion: /[？?]/u.test(conv.text),
      timeHints: templateTimeHints(conv.text),
      deliveryNote: conv.deliveryNote,
      expectedUtterances: expectedUtterances.length ? expectedUtterances : [conv.text],
      expectedUtterancesDraft: true,
      editedFromSource: verdict === '修正して採用' || conv.changed,
      sources: [...sources, V180_SOURCE],
      review: {},
    };
    seen.add(sameText(t.text));
    added.push(t);
    templates.push(t);
  }

  // 3. 言いかえ辞書（発話）。同じ入力語は今の一覧を優先する
  const utteranceDict = [...base.utteranceDict];
  const inputs = new Set(utteranceDict.map((d) => d.input));
  let dict = 0;
  for (const r of sheet('①言いかえ辞書_発話')) {
    const kind = get(r, '種類');
    const input = get(r, '入力語');
    if ((kind !== '言いかえ' && kind !== '方言') || !input || inputs.has(input)) continue;
    const categoryId = mapCats(get(r, 'カテゴリID'), where('①言いかえ辞書_発話', r))[0];
    if (!categoryId) continue;
    utteranceDict.push({ input, normalized: get(r, 'そろえる言葉'), categoryId, kind, note: [get(r, 'メモ'), V180_SOURCE].filter(Boolean).join('・') });
    inputs.add(input);
    dict++;
  }

  // 4. ケース別アドバイス・基本の考え方
  const advices = [...base.advices];
  let advCount = 0;
  for (const r of sheet('①ケース別アドバイス')) {
    const srcId = get(r, 'ID');
    const m = srcId.match(/^([CG])(\d{2})$/u);
    if (!m) continue;
    const w = where('①ケース別アドバイス', r);
    const kind: CaseAdvice['kind'] = m[1] === 'G' ? 'basics' : 'patient';
    const categoryIds = kind === 'basics' ? [] : mapCats(get(r, '関連カテゴリ'), w);
    const qs = splitList(get(r, '出典（問答）')).filter((q) => /^Q\d{3}$/u.test(q));
    // 関連する声かけ：出典の問答が同じ定型文から、類型ごとに1件ずつ
    const related: string[] = [];
    for (const type of ['empathy', 'listening', 'redirect'] as const) {
      const t = added.find((x) => x.type === type && x.sources.some((s) => qs.includes(s)));
      if (t) related.push(t.id);
    }
    const example = get(r, '声かけの例');
    advices.push({
      id: `${m[1]}1${m[2]}`,
      version: 1,
      kind,
      title: get(r, 'ケース'),
      categoryIds,
      sceneIds: kind === 'basics' ? [] : mapTags(get(r, '関連場面'), w),
      behaviorIds: kind === 'basics' ? [] : mapTags(get(r, '関連行動'), w),
      feelings: get(r, '気持ちの読み取り'),
      checks: [],
      points: [
        ...get(r, '対応のポイント')
          .split(/(?<=。)/u)
          .map((s) => s.trim())
          .filter(Boolean),
        ...(example ? [`声かけの例：${example}`] : []),
      ],
      avoid: splitList(get(r, '避けたい対応'), /／/u),
      environment: [],
      ifNotWorking: '',
      consultGuide: get(r, '注意・相談の目安'),
      situationExamples: splitList(get(r, '想定する相談文'), /／/u),
      relatedTemplateIds: kind === 'patient' ? related : [],
      timeHints: [],
      sources: [...(qs.length ? qs : splitList(get(r, '出典（問答）'))), V180_SOURCE],
      review: {},
      draftFields: ['categoryIds', 'sceneIds', 'behaviorIds', 'relatedTemplateIds'],
    });
    advCount++;
  }

  // 5. 言いかえ辞書（状況相談）。同じ入力語は今の一覧を優先する
  const consultDict = [...base.consultDict];
  const consultInputs = new Set(consultDict.map((d) => d.input));
  const adviceIds = new Set(advices.map((a) => a.id));
  let consult = 0;
  for (const r of sheet('③言いかえ辞書_状況相談')) {
    const kind = get(r, '種類');
    const input = get(r, '入力語');
    if ((kind !== '言いかえ' && kind !== 'ラベル語' && kind !== '場面語') || !input || consultInputs.has(input)) continue;
    const w = where('③言いかえ辞書_状況相談', r);
    const tagIds = mapTags(get(r, '場面・行動'), w);
    const ids = expandIds(get(r, '候補アドバイス')).map(adviceId).filter((id) => adviceIds.has(id));
    if (tagIds.length === 0 && ids.length === 0) continue;
    consultDict.push({ input, normalized: get(r, 'そろえる言葉'), kind, tagIds, adviceIds: ids, note: V180_SOURCE });
    consultInputs.add(input);
    consult++;
  }

  return { categories, templates, utteranceDict, advices, consultDict, added: { templates: added.length, examples, dict, advices: advCount, consult, skipped } };
}
