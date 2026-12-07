/**
 * 絞り込み・除外（P4-09）、採点（P4-10）、患者ごとの学習（P4-11）、候補の選択と並べ順（P4-12・P11-07）、理由（P4-15）
 * 点数 = Σ 係数 × 要素（PLAN 3.3）。同点は ID の順。
 * 候補は最大5件。前に落ち着いた声かけを先に入れ、残りはカテゴリ内から無作為に選ぶ（P11-07）。
 * 無作為の選び方は、アプリが渡す種（seed）から決まる擬似乱数で行い、Math.random は使わない（ADR-0007）
 */
import type { ScoringConfig, Template } from '@yorisoi/content-schema';
import { RESPONSE_TYPES, type ResponseType, type RiskKind, type TimeOfDay } from '@yorisoi/shared';
import type { ContentIndex } from './content-index';
import { render, type SlotValues } from './insert';
import { byScoreThenId, fold, lexicalSimilarity, round4 } from './text';
import type {
  Candidate,
  ConversationMemo,
  EmotionGuess,
  PatientContext,
  Reason,
  ScoreBreakdown,
  Selection,
  TemplateStat,
} from './types';

export interface SelectInput {
  categoryId: string;
  canonical: string;
  queryVector?: Float32Array;
  emotion: EmotionGuess;
  tod: TimeOfDay;
  risk: RiskKind;
  repeatCount: number;
  memo: ConversationMemo;
  ctx: PatientContext | null;
  slots: SlotValues;
}

/** 縮小推定した「落ち着いた」の割合と事前の差（4.4） */
export function fitScore(stat: TemplateStat | undefined, t: Template, cfg: ScoringConfig): number {
  if (!stat || stat.version !== t.version) return 0;
  const n = stat.calm + stat.unchanged + stat.worse;
  const { p0, m } = cfg.prior;
  return (stat.calm + m * p0) / (n + m) - p0;
}

export function isHidden(stat: TemplateStat | undefined, t: Template, cfg: ScoringConfig): boolean {
  if (!stat) return false;
  if (stat.hidden) return true;
  return stat.version === t.version && stat.worse >= cfg.hideAfterWorse;
}

/** 使わない条件（5.1）に当たれば true */
export function excludedByConditions(t: Template, s: SelectInput): boolean {
  const c = t.conditions;
  if (c.excludeTimes.includes(s.tod)) return true;
  if (c.onlyTimes.length && !c.onlyTimes.includes(s.tod)) return true;
  for (const w of c.excludeWhen) {
    if ((w.emotionIds?.length ? w.emotionIds.includes(s.emotion.id) : true) && s.emotion.intensity >= w.minIntensity) {
      return true;
    }
  }
  const flags = s.ctx?.profile.flags ?? [];
  if (c.requiresProfile.some((f) => !flags.includes(f))) return true;
  if (c.excludeProfile.some((f) => flags.includes(f))) return true;
  return false;
}

function simOf(index: ContentIndex, t: Template, s: SelectInput): number {
  const lex = Math.max(0, ...t.expectedUtterances.map((e) => lexicalSimilarity(s.canonical, e)));
  const v = t.patientId ? null : index.vectorSim('template', t.id, s.queryVector);
  return v === null ? lex : 0.85 * v + 0.15 * lex;
}

function breakdownOf(index: ContentIndex, t: Template, s: SelectInput, cfg: ScoringConfig): ScoreBreakdown {
  const w = cfg.weights;
  const sim = simOf(index, t, s);
  // 感情との合い方
  let emo = t.emotionIds.length === 0 ? 0.5 : t.emotionIds.includes(s.emotion.id) ? 1 : 0;
  if (t.intensity && (s.emotion.intensity < t.intensity.min || s.emotion.intensity > t.intensity.max)) emo -= 0.5;
  if (s.emotion.id === 'E03' && s.emotion.intensity >= 3 && t.hasQuestion) emo -= 1;
  // 会話の流れ
  let flow = 0;
  const last = s.memo.turns[s.memo.turns.length - 1];
  if (s.memo.lastReaction === 'calm' && last?.usedType === t.type) flow += 0.5;
  if (s.memo.lastReaction === 'worse' && last?.usedType === t.type) flow -= 0.5;
  if (last?.used === t.id) flow -= 1;
  else if (s.memo.turns.some((x) => x.used === t.id)) flow -= 0.5;
  if (s.repeatCount >= 3 && t.type === 'redirect') flow += 0.5;
  // 本人に合うか
  const fit = fitScore(s.ctx?.stats[t.id], t, cfg);
  // 心のツボ
  let tsubo = 0;
  const likes = s.ctx?.profile.carePoints.filter((c) => c.kind === 'likes' || c.kind === 'effective') ?? [];
  if (t.slots.includes('好きな話題') && s.slots.好きな話題) tsubo = 1;
  if (t.slots.includes('故郷') && s.slots.故郷) tsubo = Math.max(tsubo, 0.5);
  const tf = fold(t.text + t.textPlain);
  if (likes.some((l) => fold(l.content).length >= 2 && tf.includes(fold(l.content)))) tsubo = 1;
  // 時間帯
  const time = t.timeHints.includes(s.tod) ? 1 : 0;
  // 患者専用の文
  const own = t.patientId ? 1 : 0;
  const total = w.sim * sim + w.emo * emo + w.flow * flow + w.fit * fit + w.tsubo * tsubo + w.time * time + w.own * own;
  return {
    sim: round4(sim),
    emo: round4(emo),
    flow: round4(flow),
    fit: round4(fit),
    tsubo: round4(tsubo),
    time: round4(time),
    own: round4(own),
    total: round4(total),
  };
}

/** 候補の文を集めて除外し、採点して類型ごとに並べる */
export function rankCandidates(index: ContentIndex, s: SelectInput, cfg: ScoringConfig): Record<ResponseType, Candidate[]> {
  const pool = new Map<string, Template>();
  for (const t of index.templatesByCategory.get(s.categoryId) ?? []) if (t.role === 'normal') pool.set(t.id, t);
  for (const t of index.templatesByCategory.get('COMMON') ?? []) if (t.role === 'normal') pool.set(t.id, t);
  for (const t of s.ctx?.ownTemplates ?? []) {
    if (t.categoryIds.includes(s.categoryId) || t.categoryIds.includes('COMMON')) pool.set(t.id, t);
  }
  const avoid = s.ctx?.profile.carePoints.filter((c) => c.kind === 'avoid').map((c) => c.content) ?? [];
  const noQuestion = s.risk === 'agitation' || s.risk === 'selfharm';

  // 近さで candidateLimit 件に絞る（仕様4.2：約20〜50文）
  const pre = [...pool.values()]
    .filter((t) => !isHidden(s.ctx?.stats[t.id], t, cfg))
    .filter((t) => !excludedByConditions(t, s))
    .filter((t) => !(noQuestion && t.hasQuestion))
    .map((t) => ({ t, id: t.id, score: simOf(index, t, s) }))
    .sort(byScoreThenId)
    .slice(0, cfg.candidateLimit);

  const out: Record<ResponseType, Candidate[]> = { empathy: [], listening: [], redirect: [] };
  for (const { t } of pre) {
    const r = render(t, s.slots, avoid);
    if (!r) continue;
    const b = breakdownOf(index, t, s, cfg);
    // 本人の言葉を受けた文を少し上げる（会話の流れを反映：仕様4章の冒頭）
    const bonus = r.usedPatientWords ? 0.1 : 0;
    out[t.type].push({
      templateId: t.id,
      version: t.version,
      type: t.type,
      text: r.text,
      usedPatientWords: r.usedPatientWords,
      score: round4(b.total + bonus),
      breakdown: b,
      hasQuestion: t.hasQuestion,
    });
  }
  for (const k of RESPONSE_TYPES) out[k].sort(byScoreThenId);
  return out;
}

export interface OrderDecision {
  order: ResponseType[];
  rule: Reason | null;
}

/** 並べ順（4.3・12.1） */
export function decideOrder(
  s: Pick<SelectInput, 'emotion' | 'risk' | 'repeatCount' | 'memo'>,
  leadTypes: ResponseType[],
): OrderDecision {
  const rest = (first: ResponseType): ResponseType[] => {
    const tail = [...leadTypes, ...RESPONSE_TYPES].filter((t, i, a) => t !== first && a.indexOf(t) === i);
    return [first, ...tail];
  };
  if (s.risk === 'agitation') return { order: rest('empathy'), rule: { code: 'agitationNoQuestion' } };
  if (s.emotion.id === 'E03' && s.emotion.intensity >= 3) return { order: rest('empathy'), rule: { code: 'angerEmpathyFirst' } };
  if (s.risk === 'wandering') return { order: rest('redirect'), rule: { code: 'wanderingRedirect' } };
  if (s.repeatCount >= 3) return { order: rest('redirect'), rule: { code: 'repeatRedirect', params: { count: s.repeatCount } } };
  const calm = s.emotion.id === 'E11' || s.emotion.id === 'E12' || (s.memo.lastReaction === 'calm' && s.emotion.intensity <= 1);
  if (calm) return { order: rest('listening'), rule: { code: 'listenWhenCalm' } };
  if (s.repeatCount <= 1) return { order: rest('empathy'), rule: { code: 'firstAppeal' } };
  return { order: rest(leadTypes[0] ?? 'empathy'), rule: null };
}

/** いちばん影響した要素から理由を決める（4.6） */
export function reasonFor(c: Candidate, cfg: ScoringConfig, ctx: PatientContext | null, tod: TimeOfDay, emotionId: string): Reason {
  const w = cfg.weights;
  const b = c.breakdown;
  const stat = ctx?.stats[c.templateId];
  // その方に合わせた要素（成功記録・心のツボ・専用の文・時間帯）を先に見る
  const personal: { r: Reason; v: number }[] = [
    {
      r: stat && stat.calm >= 3 ? { code: 'calmRecordHigh', params: { count: stat.calm } } : { code: 'calmedBefore' },
      v: stat && stat.calm > 0 && b.fit > 0 ? w.fit * b.fit * 2 : 0,
    },
    { r: { code: 'carePoint' }, v: w.tsubo * b.tsubo },
    { r: { code: 'ownTemplate' }, v: w.own * b.own },
    { r: { code: 'timeOfDay', params: { tod } }, v: w.time * b.time },
  ];
  const best = personal.filter((p) => p.v >= 0.4).sort((a, b2) => b2.v - a.v)[0];
  if (best) return best.r;
  if (c.usedPatientWords) return { code: 'patientWords' };
  if (b.flow > 0) return { code: 'flowContinues' };
  if (b.emo >= 1) return { code: 'emotionFit', params: { emotionId } };
  return { code: 'closeToUtterance' };
}

/** 候補の最大の件数（P11-07） */
export const MAX_SELECTIONS = 5;

/** 種から決まる擬似乱数（mulberry32）。同じ種なら同じ列を返す（ADR-0007） */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** この方で前に「落ち着いた」声かけか（同じ版で、落ち着いた記録があり、悪化が上回っていない） */
export function isEffective(c: Candidate, ctx: PatientContext | null): boolean {
  const st = ctx?.stats[c.templateId];
  return Boolean(st && st.version === c.version && st.calm > 0 && c.breakdown.fit >= 0);
}

export interface PickOptions {
  /** 無作為に選ぶための擬似乱数。省略すると点数の高い順に選ぶ（評価・テスト用） */
  rng?: () => number;
  /** カテゴリそのものの文か（共通の文より先に選ぶ） */
  inCategory?: (templateId: string) => boolean;
  limit?: number;
  nextLimit?: number;
}

/**
 * 候補を最大5件選ぶ（P11-07）
 * 1. この方で前に落ち着いた声かけを、本人に合う度合い（fit）の高い順に入れる
 * 2. まだ出ていない類型を、並べ順の規則の順に1件ずつ、カテゴリ内から無作為に入れる
 * 3. 残りの枠を、カテゴリ内（足りなければ共通の文）から無作為に埋める
 * 並べ順は類型の規則（4.3）を保ち、同じ類型の中では落ち着いた声かけを先にする
 */
export function selectCandidates(
  ranked: Record<ResponseType, Candidate[]>,
  order: OrderDecision,
  cfg: ScoringConfig,
  ctx: PatientContext | null,
  tod: TimeOfDay,
  emotionId: string,
  opts: PickOptions = {},
): Selection[] {
  const limit = opts.limit ?? MAX_SELECTIONS;
  const nextLimit = opts.nextLimit ?? 4;
  const inCategory = opts.inCategory ?? (() => true);
  const all = order.order.flatMap((type) => ranked[type]);
  const picked: Candidate[] = [];
  const has = (c: Candidate) => picked.some((p) => p.templateId === c.templateId);
  const remaining = (list: Candidate[]) => list.filter((c) => !has(c));
  const draw = (list: Candidate[]): Candidate | undefined => {
    const rest = remaining(list);
    const own = rest.filter((c) => inCategory(c.templateId));
    const from = own.length ? own : rest;
    if (!from.length) return undefined;
    return opts.rng ? from[Math.floor(opts.rng() * from.length)] : from[0];
  };

  // 1. 前に落ち着いた声かけ
  const effective = all.filter((c) => isEffective(c, ctx)).sort((a, b) => b.breakdown.fit - a.breakdown.fit || byScoreThenId(a, b));
  for (const c of effective) if (picked.length < limit && !has(c)) picked.push(c);
  // 2. まだ出ていない類型
  for (const type of order.order) {
    if (picked.length >= limit) break;
    if (picked.some((p) => p.type === type)) continue;
    const c = draw(ranked[type]);
    if (c) picked.push(c);
  }
  // 3. 残りの枠
  while (picked.length < limit) {
    const c = draw(all);
    if (!c) break;
    picked.push(c);
  }

  const typeIndex = (t: ResponseType) => order.order.indexOf(t);
  const sorted = picked
    .map((c, i) => ({ c, i, eff: isEffective(c, ctx) }))
    .sort((a, b) => typeIndex(a.c.type) - typeIndex(b.c.type) || Number(b.eff) - Number(a.eff) || a.i - b.i)
    .map((x) => x.c);

  // 「次の候補」は、同じ類型の選ばれなかった文を、カード同士で重ならないように分ける
  const spare: Record<ResponseType, Candidate[]> = { empathy: [], listening: [], redirect: [] };
  for (const type of RESPONSE_TYPES) {
    const rest = remaining(ranked[type]);
    if (opts.rng) {
      for (let i = rest.length - 1; i > 0; i--) {
        const j = Math.floor(opts.rng() * (i + 1));
        [rest[i], rest[j]] = [rest[j]!, rest[i]!];
      }
    }
    spare[type] = rest;
  }
  const sameType = (type: ResponseType) => sorted.filter((c) => c.type === type).length;
  const seen: Record<ResponseType, number> = { empathy: 0, listening: 0, redirect: 0 };

  return sorted.map((best, i) => {
    const rank = i + 1;
    let reason = reasonFor(best, cfg, ctx, tod, emotionId);
    if (rank === 1 && order.rule && ['angerEmpathyFirst', 'agitationNoQuestion', 'repeatRedirect', 'wanderingRedirect'].includes(order.rule.code)) {
      reason = order.rule;
    }
    const k = seen[best.type]++;
    const n = sameType(best.type);
    const next = spare[best.type]
      .filter((_, j) => j % n === k)
      .slice(0, nextLimit)
      .map((c) => ({ ...c, reason: reasonFor(c, cfg, ctx, tod, emotionId) }));
    return { ...best, rank, reason, next };
  });
}
