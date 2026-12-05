/**
 * 一覧の行を、配信コンテンツの型に変換する（P2-02・P2-03）
 */
import type {
  Behavior,
  CaseAdvice,
  Category,
  ConsultDictEntry,
  Emotion,
  Scene,
  Template,
  TemplateConditions,
  TemplateRole,
  UtteranceDictEntry,
} from '@yorisoi/content-schema';
import { SLOT_NAMES } from '@yorisoi/content-schema';
import type { Intensity, ResponseType, TimeOfDay } from '@yorisoi/shared';
import type { SheetRow } from './xlsx';

export class ContentError extends Error {}

export interface Issue {
  severity: 'error' | 'warn';
  where: string;
  message: string;
}

export class IssueLog {
  readonly issues: Issue[] = [];
  error(where: string, message: string): void {
    this.issues.push({ severity: 'error', where, message });
  }
  warn(where: string, message: string): void {
    this.issues.push({ severity: 'warn', where, message });
  }
  get errorCount(): number {
    return this.issues.filter((i) => i.severity === 'error').length;
  }
}

const at = (sheet: string, r: SheetRow) => `${sheet} ${r.row}行目`;
const get = (r: SheetRow, key: string): string => r.values[key] ?? '';

/** 「A02,A06,仕様書」→配列 */
export function splitList(s: string, sep: RegExp = /[,、，]\s*/u): string[] {
  return s
    .split(sep)
    .map((x) => x.trim())
    .filter((x) => x && x !== '—' && x !== '-' && x !== '全般');
}

/** 「K01〜K12」のような範囲を展開する */
export function expandIds(s: string): string[] {
  const out: string[] = [];
  for (const part of splitList(s)) {
    const m = part.match(/^([A-Z])(\d+)[〜~～]([A-Z])?(\d+)$/u);
    if (m) {
      const [, p, a, , b] = m;
      const width = (a ?? '').length;
      for (let i = Number(a); i <= Number(b); i++) out.push(`${p}${String(i).padStart(width, '0')}`);
    } else {
      out.push(part);
    }
  }
  return out;
}

/** 「」で囲まれた語を取り出す */
export function quoted(s: string): string[] {
  return [...s.matchAll(/「([^」]+)」/gu)].map((m) => (m[1] ?? '').trim()).filter(Boolean);
}

const INTENSITY: Record<string, Intensity> = { 弱: 1, 中: 2, 強: 3 };

/** 「弱〜強」「中」「—」→ 範囲 */
export function parseIntensity(s: string): { min: Intensity; max: Intensity } | null {
  const t = s.trim();
  if (!t || t === '—' || t === '-') return null;
  const parts = t.split(/[〜~～]/u).map((x) => INTENSITY[x.trim()]);
  const min = parts[0];
  const max = parts[1] ?? parts[0];
  if (!min || !max) throw new ContentError(`強さの表記が読めません: ${s}`);
  return { min, max };
}

const TYPES: Record<string, ResponseType> = { 共感: 'empathy', 傾聴: 'listening', 転換: 'redirect' };

export function parseType(s: string): ResponseType {
  const t = TYPES[s.replace('型', '').trim()];
  if (!t) throw new ContentError(`類型が読めません: ${s}`);
  return t;
}

/** 「共感型→傾聴型（…）」→ ['empathy','listening'] */
export function parseLeadTypes(s: string): ResponseType[] {
  const out: ResponseType[] = [];
  for (const m of s.matchAll(/(共感|傾聴|転換)型/gu)) {
    const t = TYPES[m[1] ?? ''];
    if (t && !out.includes(t)) out.push(t);
  }
  return out;
}

export function parseSlots(text: string): (typeof SLOT_NAMES)[number][] {
  const out: (typeof SLOT_NAMES)[number][] = [];
  for (const m of text.matchAll(/\{([^}]+)\}/gu)) {
    const name = m[1] as (typeof SLOT_NAMES)[number];
    if (!(SLOT_NAMES as readonly string[]).includes(name)) {
      throw new ContentError(`未定義の差し込み欄です: {${m[1]}}`);
    }
    if (!out.includes(name)) out.push(name);
  }
  return out;
}

/** 本文の語から、合う時間帯の手がかりを推定する（f_time の加点用。除外には使わない） */
export function templateTimeHints(text: string): TimeOfDay[] {
  const hints = new Set<TimeOfDay>();
  if (/夜|今夜|朝まで|ぐっすり|眠|休みましょう/u.test(text)) {
    hints.add('night');
    hints.add('lateNight');
  }
  if (/おはよう|朝ごはん|朝食/u.test(text)) {
    hints.add('early');
    hints.add('morning');
  }
  if (/お昼|昼寝/u.test(text)) hints.add('daytime');
  if (/夕飯|夕ご飯|お夕飯|夕方/u.test(text)) hints.add('evening');
  return [...hints];
}

const SCENE_TIME: Record<string, TimeOfDay[]> = {
  S01: ['early', 'morning'],
  S16: ['night', 'lateNight'],
  S17: ['evening'],
};

export interface ConditionMapEntry {
  conditions?: Partial<TemplateConditions>;
  role?: TemplateRole;
  note?: string;
}

export interface TemplateEdit {
  text: string;
  textPlain: string;
  deliveryNote?: string;
  reason: string;
}

export function parseCategories(
  rows: SheetRow[],
  labels: Record<string, string>,
  log: IssueLog,
): Category[] {
  const out: Category[] = [];
  for (const r of rows) {
    const id = get(r, 'ID');
    if (!/^U\d{2}$/u.test(id)) {
      log.error(at('②発話カテゴリ', r), `IDが不正です: ${id}`);
      continue;
    }
    const displayName = labels[id];
    if (!displayName) log.warn(at('②発話カテゴリ', r), `${id} の表示用の言い方がありません`);
    out.push({
      id,
      name: get(r, 'カテゴリ'),
      displayName: displayName ?? get(r, 'カテゴリ'),
      examples: quoted(get(r, '想定発話の例')),
      feelings: get(r, '背景にありそうな気持ち・原因'),
      bodyChecks: get(r, '先に確かめたい体の要因'),
      sceneIds: splitList(get(r, '関連場面')),
      emotionIds: splitList(get(r, '主な感情')),
      sources: splitList(get(r, '出典')),
      emergency: id === 'U99',
    });
  }
  return out;
}

export function parseEmotions(
  rows: SheetRow[],
  labels: Record<string, string>,
  log: IssueLog,
): Emotion[] {
  return rows.map((r) => {
    const id = get(r, 'ID');
    const guide: Partial<Record<1 | 2 | 3, string>> = {};
    for (const part of get(r, '強さの目安').split('／')) {
      const m = part.match(/^(弱|中|強)：(.+)$/u);
      if (m) guide[INTENSITY[m[1] ?? ''] as 1 | 2 | 3] = (m[2] ?? '').trim();
    }
    const lead = parseLeadTypes(get(r, '先頭に出す類型'));
    if (lead.length === 0) log.warn(at('②感情', r), `${id} の「先頭に出す類型」が読めません`);
    const words = get(r, '言葉のサイン');
    return {
      id,
      name: get(r, '感情'),
      displayName: labels[id] ?? get(r, '感情'),
      description: get(r, '説明'),
      wordSigns: quoted(words),
      behaviorSigns: splitList(get(r, '声・表情・行動のサイン'), /[・／]/u),
      intensityGuide: guide,
      leadTypes: lead,
      avoid: get(r, '避けたい応対'),
      sources: splitList(get(r, '資料での例')),
    };
  });
}

export function parseScenes(rows: SheetRow[]): Scene[] {
  return rows.map((r) => {
    const id = get(r, 'ID');
    return {
      id,
      name: get(r, '場面'),
      description: get(r, '説明'),
      behaviorIds: expandIds(get(r, '主な関連行動')),
      adviceIds: expandIds(get(r, '関連アドバイス')),
      timeHints: SCENE_TIME[id] ?? [],
    };
  });
}

export function parseBehaviors(rows: SheetRow[]): Behavior[] {
  return rows.map((r) => ({
    id: get(r, 'ID'),
    name: get(r, '行動'),
    factExample: get(r, '記録の書き方（事実で書く例）'),
    labelWords: splitList(get(r, 'ラベル語（記録では使わない言い方）'), /[・、]/u),
    categoryIds: expandIds(get(r, '関連カテゴリ')),
    adviceIds: expandIds(get(r, '関連アドバイス')),
  }));
}

export interface TemplateInputs {
  conditionMap: Record<string, ConditionMapEntry>;
  edits: Record<string, TemplateEdit>;
  expected: Record<string, string[]>;
  categories: Category[];
}

export function parseTemplates(rows: SheetRow[], inputs: TemplateInputs, log: IssueLog): Template[] {
  const sheet = '①定型文ライブラリ';
  const catById = new Map(inputs.categories.map((c) => [c.id, c]));
  const out: Template[] = [];
  for (const r of rows) {
    const where = at(sheet, r);
    const id = get(r, 'ID');
    try {
      const catRaw = get(r, 'カテゴリID');
      const categoryIds = catRaw === '共通' ? ['COMMON'] : splitList(catRaw);
      for (const c of categoryIds) {
        if (c !== 'COMMON' && !catById.has(c)) log.error(where, `${id}: カテゴリ ${c} がありません`);
      }
      const edit = inputs.edits[id];
      const text = edit?.text ?? get(r, '応対文');
      const slots = parseSlots(text);
      let textPlain = edit?.textPlain ?? get(r, '差し込みなしの文');
      if (slots.length === 0) textPlain = text;
      parseSlots(textPlain); // 差し込みなしの文の欄（{あいさつ}など）も検査する

      const emotionRaw = get(r, '対象感情');
      const emotionIds = emotionRaw === '全般' ? [] : splitList(emotionRaw);

      // 条件の変換（P2-06）
      const conditions: TemplateConditions = {
        excludeTimes: [],
        onlyTimes: [],
        excludeWhen: [],
        requiresProfile: [],
        excludeProfile: [],
      };
      let role: TemplateRole = 'normal';
      const notes: string[] = [];
      const condRaw = get(r, '使わない／注意する条件');
      if (condRaw) {
        const mapped = inputs.conditionMap[condRaw];
        if (!mapped) {
          log.error(where, `${id}: 条件「${condRaw}」が変換表（condition-map.json）にありません`);
        } else {
          const c = mapped.conditions ?? {};
          conditions.excludeTimes.push(...(c.excludeTimes ?? []));
          conditions.onlyTimes.push(...(c.onlyTimes ?? []));
          conditions.excludeWhen.push(...(c.excludeWhen ?? []));
          conditions.requiresProfile.push(...(c.requiresProfile ?? []));
          conditions.excludeProfile.push(...(c.excludeProfile ?? []));
          if (mapped.role) role = mapped.role;
          if (mapped.note) notes.push(mapped.note);
        }
      }

      // 想定発話（P2-08）：テンプレートごとの原案＋カテゴリの例
      const own = inputs.expected[id] ?? [];
      if (own.length === 0) log.warn(where, `${id}: 想定発話の原案がありません`);
      const fromCategory = categoryIds.flatMap((c) => catById.get(c)?.examples ?? []);
      const expectedUtterances = [...new Set([...own, ...fromCategory])].slice(0, 10);
      if (expectedUtterances.length < 3) {
        log.warn(where, `${id}: 想定発話が${expectedUtterances.length}個です（3〜10個）`);
      }

      out.push({
        id,
        version: 1,
        text,
        textPlain,
        slots,
        categoryIds,
        type: parseType(get(r, '類型')),
        emotionIds,
        intensity: parseIntensity(get(r, '強さ')),
        conditions,
        role,
        hasQuestion: /[？?]/u.test(text),
        timeHints: templateTimeHints(text),
        caregiverNote: notes.length ? notes.join('。') : undefined,
        deliveryNote: edit?.deliveryNote,
        expectedUtterances: expectedUtterances.length ? expectedUtterances : [text],
        expectedUtterancesDraft: true,
        editedFromSource: Boolean(edit),
        sources: splitList(get(r, '出典')),
        review: {},
      });
    } catch (e) {
      log.error(where, `${id}: ${(e as Error).message}`);
    }
  }
  return out;
}

const ADVICE_KIND: Record<string, CaseAdvice['kind']> = {
  利用者: 'patient',
  '職員・チーム': 'staff',
  基本の考え方: 'basics',
};

export function parseAdvices(
  rows: SheetRow[],
  templates: Template[],
  scenes: Scene[],
  log: IssueLog,
): CaseAdvice[] {
  const sheet = '①ケース別アドバイス';
  const sceneById = new Map(scenes.map((s) => [s.id, s]));
  return rows.map((r) => {
    const id = get(r, 'ID');
    const kind = ADVICE_KIND[get(r, '区分')];
    if (!kind) log.error(at(sheet, r), `${id}: 区分が読めません: ${get(r, '区分')}`);
    const categoryIds = expandIds(get(r, '関連カテゴリ'));
    const sceneIds = expandIds(get(r, '関連場面'));
    // 関連する声かけ例（P2-09 の原案）：関連カテゴリの通常の文から、類型ごとに先頭の1件ずつ
    const related: string[] = [];
    if (kind === 'patient') {
      for (const type of ['empathy', 'listening', 'redirect'] as const) {
        for (const c of categoryIds) {
          const t = templates.find(
            (x) => x.role === 'normal' && x.type === type && x.categoryIds.includes(c),
          );
          if (t && !related.includes(t.id)) {
            related.push(t.id);
            break;
          }
        }
      }
    }
    const timeHints = [...new Set(sceneIds.flatMap((s) => sceneById.get(s)?.timeHints ?? []))];
    return {
      id,
      version: 1,
      kind: kind ?? 'patient',
      title: get(r, 'ケース'),
      categoryIds,
      sceneIds,
      behaviorIds: expandIds(get(r, '関連行動')),
      feelings: get(r, '気持ちの読み取り'),
      checks: splitList(get(r, 'まず確認すること'), /／/u),
      points: get(r, '対応のポイント')
        .split(/(?<=。)/u)
        .map((s) => s.trim())
        .filter(Boolean),
      avoid: splitList(get(r, '避けたい対応'), /／/u),
      environment: splitList(get(r, '環境の工夫'), /／/u),
      ifNotWorking: get(r, 'うまくいかないとき'),
      consultGuide: get(r, '相談の目安'),
      situationExamples: splitList(get(r, '想定する相談文（状況相談の例）'), /／/u),
      relatedTemplateIds: related,
      timeHints,
      sources: splitList(get(r, '出典')),
      review: {},
      draftFields: ['relatedTemplateIds', 'timeHints'],
    };
  });
}

export function parseUtteranceDict(rows: SheetRow[], log: IssueLog): UtteranceDictEntry[] {
  return rows.flatMap((r) => {
    const kind = get(r, '種類');
    if (kind !== '言いかえ' && kind !== '方言') {
      log.warn(at('①言いかえ辞書_発話', r), `種類が読めません: ${kind}`);
      return [];
    }
    return [
      {
        input: get(r, '入力語'),
        normalized: get(r, 'そろえる言葉'),
        categoryId: get(r, 'カテゴリID'),
        kind,
        note: get(r, 'メモ'),
      },
    ];
  });
}

export function parseConsultDict(rows: SheetRow[], log: IssueLog): ConsultDictEntry[] {
  return rows.flatMap((r) => {
    const kind = get(r, '種類');
    if (kind !== '言いかえ' && kind !== 'ラベル語' && kind !== '場面語') {
      log.warn(at('③言いかえ辞書_状況相談', r), `種類が読めません: ${kind}`);
      return [];
    }
    return [
      {
        input: get(r, '入力語'),
        normalized: get(r, 'そろえる言葉'),
        kind,
        tagIds: expandIds(get(r, '場面・行動')),
        adviceIds: expandIds(get(r, '候補アドバイス')),
        note: get(r, 'メモ'),
      },
    ];
  });
}

/** ID の参照先がすべて存在するかを確かめる（P2-03） */
export function checkReferences(
  b: {
    categories: Category[];
    emotions: Emotion[];
    scenes: Scene[];
    behaviors: Behavior[];
    templates: Template[];
    advices: CaseAdvice[];
    utteranceDict: UtteranceDictEntry[];
    consultDict: ConsultDictEntry[];
  },
  log: IssueLog,
): void {
  const ids = new Set<string>([
    ...b.categories.map((x) => x.id),
    ...b.emotions.map((x) => x.id),
    ...b.scenes.map((x) => x.id),
    ...b.behaviors.map((x) => x.id),
    ...b.templates.map((x) => x.id),
    ...b.advices.map((x) => x.id),
    'COMMON',
  ]);
  const check = (where: string, refs: string[]) => {
    for (const r of refs) if (!ids.has(r)) log.error(where, `参照先 ${r} がありません`);
  };
  for (const c of b.categories) check(`カテゴリ ${c.id}`, [...c.sceneIds, ...c.emotionIds]);
  for (const s of b.scenes) check(`場面 ${s.id}`, [...s.behaviorIds, ...s.adviceIds]);
  for (const h of b.behaviors) check(`行動 ${h.id}`, [...h.categoryIds, ...h.adviceIds]);
  for (const t of b.templates) check(`定型文 ${t.id}`, [...t.categoryIds, ...t.emotionIds]);
  for (const a of b.advices) {
    check(`アドバイス ${a.id}`, [...a.categoryIds, ...a.sceneIds, ...a.behaviorIds, ...a.relatedTemplateIds]);
  }
  for (const d of b.utteranceDict) check(`発話の辞書「${d.input}」`, [d.categoryId]);
  for (const d of b.consultDict) check(`相談の辞書「${d.input}」`, [...d.tagIds, ...d.adviceIds]);
  const dup = (arr: { id: string }[], what: string) => {
    const seen = new Set<string>();
    for (const x of arr) {
      if (seen.has(x.id)) log.error(what, `ID ${x.id} が重複しています`);
      seen.add(x.id);
    }
  };
  dup(b.templates, '定型文');
  dup(b.advices, 'アドバイス');
  dup(b.categories, 'カテゴリ');
}
