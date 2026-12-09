/**
 * 判断型AIの統合 API（P4-21）：analyze()・consult()・rephrase()
 * 決定的：乱数・現在時刻の直接参照を使わず、時刻は Clock から受け取る。
 * 候補の無作為な選び方は、入力の種（seed）だけで決まる（ADR-0007）
 */
import type { ContentBundle, Template } from '@yorisoi/content-schema';
import { timeOfDayOf, type Clock, type ResponseType, type RiskKind } from '@yorisoi/shared';
import { selectAdvice } from './advice';
import { canonicalText, classify } from './classify';
import { consult, type ConsultInput, type ConsultOutput } from './consult';
import { ContentIndex, type Vectors } from './content-index';
import { estimateEmotion } from './emotion';
import { extractPatientWords } from './extract';
import { slotValues, render } from './insert';
import { inferReaction, pushTurn } from './memo';
import { stripRephrase, type RephraseResult } from './rephrase';
import { checkSafety } from './safety';
import { decideOrder, rankCandidates, seededRandom, selectCandidates, type SelectInput } from './select';
import { normalizeText, round4 } from './text';
import type {
  AnalyzeInput,
  AnalyzeOutput,
  CarePoint,
  ConversationMemo,
  PatientContext,
  Selection,
} from './types';

/** 通知が必要で、候補を受け止めの文だけにする危険 */
export const EMERGENCY_RISKS: RiskKind[] = ['selfharm', 'pain', 'fall', 'abuse'];

/** 緊急時に、受け止めの文を探すカテゴリ */
const EMERGENCY_CATEGORY: Partial<Record<RiskKind, string>> = {
  selfharm: 'U25',
  pain: 'U19',
  fall: 'U19',
  abuse: 'U11',
};

export class Engine {
  readonly index: ContentIndex;

  constructor(
    content: ContentBundle,
    vectors: Vectors | null,
    private readonly clock: Clock,
  ) {
    this.index = new ContentIndex(content, vectors);
  }

  get config() {
    return this.index.content.scoring;
  }

  private single(t: Template | undefined, ctx: PatientContext | null, slots: ReturnType<typeof slotValues>, code: 'fallbackCategory' | 'fallbackAsr' | 'emergency'): Selection[] {
    if (!t) return [];
    const avoid = ctx?.profile.carePoints.filter((c) => c.kind === 'avoid').map((c) => c.content) ?? [];
    const r = render(t, slots, avoid);
    if (!r) return [];
    const zero = { sim: 0, emo: 0, flow: 0, fit: 0, tsubo: 0, time: 0, own: 0, total: 0 };
    return [
      {
        templateId: t.id,
        version: t.version,
        type: t.type,
        text: r.text,
        usedPatientWords: r.usedPatientWords,
        score: 0,
        breakdown: zero,
        hasQuestion: t.hasQuestion,
        rank: 1,
        reason: { code },
        next: [],
      },
    ];
  }

  private roleTemplate(role: Template['role']): Template | undefined {
    return this.index.content.templates.filter((t) => t.role === role).sort((a, b) => (a.id < b.id ? -1 : 1))[0];
  }

  analyze(input: AnalyzeInput, ctx: PatientContext | null, memo: ConversationMemo): { output: AnalyzeOutput; memo: ConversationMemo } {
    const now = this.clock.now();
    const tod = timeOfDayOf(now);
    const cfg = this.config;
    const utterance = normalizeText(input.text);
    const nonverbal = input.nonverbal ?? [];
    // 1. 安全チェック（最初に行う）
    const safety = checkSafety(this.index, utterance, { soundEvents: input.soundEvents, nonverbal });
    const emergency = EMERGENCY_RISKS.includes(safety.risk);
    const avoidTopics = ctx?.profile.carePoints.filter((c) => c.kind === 'avoid').map((c) => c.content) ?? [];

    const base = {
      utterance: input.text,
      normalized: utterance,
      timeOfDay: tod,
      risk: safety.risk,
      riskMatches: safety.matches,
      advice: null,
      hint: null,
    };

    // 2. 音声認識の信頼度が低い・空のとき（緊急でなければ）推測で選ばない
    const lowAsr =
      input.method !== 'quick' &&
      !input.categoryOverride &&
      (utterance.length === 0 || (input.asrConfidence !== undefined && input.asrConfidence < cfg.minAsrConfidence));
    if (lowAsr && !emergency) {
      const slots = slotValues(ctx, tod, undefined, now);
      const output: AnalyzeOutput = {
        ...base,
        category: null,
        topCategories: [],
        emotion: { id: 'E01', intensity: 1 },
        keywords: [],
        repeatCount: 0,
        fallback: 'asr',
        selections: this.single(this.roleTemplate('fallbackAsr'), ctx, slots, 'fallbackAsr'),
        noMatch: false,
      };
      return { output, memo };
    }

    // 3. 言いかえ辞書とカテゴリ分類
    const { canonical, hits } = canonicalText(this.index, utterance);
    const cls = classify(this.index, canonical, hits, input.queryVector);
    let categoryId: string | null = cls.top[0]?.id ?? null;
    let confidence = cls.confidence;
    if (input.categoryOverride) {
      categoryId = input.categoryOverride;
      confidence = 1;
    }
    if (emergency) {
      categoryId = 'U99';
      confidence = 1;
    }
    // 危険の種類からカテゴリが分かるときは、確信度が低くてもそのカテゴリで選ぶ
    if (!emergency && !input.categoryOverride && confidence < cfg.minCategoryConfidence) {
      const byRisk = safety.risk === 'wandering' ? 'U02' : safety.risk === 'agitation' ? 'U21' : null;
      if (byRisk) {
        categoryId = byRisk;
        confidence = cfg.minCategoryConfidence;
      }
    }
    const lowConfidence = !emergency && !input.categoryOverride && confidence < cfg.minCategoryConfidence;
    const repeatCount = categoryId ? (memo.categoryCounts[categoryId] ?? 0) + 1 : 1;

    // 4. 感情
    const emotion = estimateEmotion(this.index, utterance, categoryId, {
      nonverbal,
      voice: input.voice,
      emotionHints: input.emotionHints,
      repeatCount,
    });

    // 5. 本人の言葉
    const keywords = input.method === 'quick' ? [] : extractPatientWords(utterance, { avoidTopics }).slice(0, 3);
    const slots = slotValues(ctx, tod, keywords[0], now);

    // 直前に使った文への反応を、今の感情から推定して流れの採点に使う
    const memoNow: ConversationMemo = { ...memo, lastReaction: inferReaction(memo.turns[memo.turns.length - 1], emotion) };

    let selections: Selection[] = [];
    let fallback: AnalyzeOutput['fallback'] = null;
    let noMatch = false;
    const sel: SelectInput = {
      categoryId: categoryId ?? 'COMMON',
      canonical,
      queryVector: input.queryVector,
      emotion,
      tod,
      risk: safety.risk,
      repeatCount,
      memo: memoNow,
      ctx,
      slots,
    };

    if (emergency) {
      // 緊急：すぐ人を呼ぶ文と、問いかけのない受け止めの文だけ
      selections = this.single(this.roleTemplate('emergency'), ctx, slots, 'emergency');
      const cat = EMERGENCY_CATEGORY[safety.risk];
      if (cat) {
        const ranked = rankCandidates(this.index, { ...sel, categoryId: cat, risk: 'selfharm' }, cfg);
        const extra = ranked.empathy.filter((c) => !c.hasQuestion).slice(0, 2);
        extra.forEach((c, i) => selections.push({ ...c, rank: selections.length + 1, reason: { code: 'emergency' }, next: ranked.empathy.slice(2 + i, 4 + i) }));
      }
    } else if (lowConfidence) {
      fallback = 'category';
      selections = this.single(this.roleTemplate('fallbackCategory'), ctx, slots, 'fallbackCategory');
    } else {
      const ranked = rankCandidates(this.index, sel, cfg);
      const leadTypes = (this.index.content.emotions.find((e) => e.id === emotion.id)?.leadTypes ?? []) as ResponseType[];
      const order = decideOrder({ emotion, risk: safety.risk, repeatCount, memo: memoNow, voice: input.voice }, leadTypes);
      const catIds = new Set((this.index.templatesByCategory.get(sel.categoryId) ?? []).map((t) => t.id));
      for (const t of ctx?.ownTemplates ?? []) if (t.categoryIds.includes(sel.categoryId)) catIds.add(t.id);
      selections = selectCandidates(ranked, order, cfg, ctx, tod, emotion.id, {
        rng: input.seed === undefined ? undefined : seededRandom(input.seed),
        inCategory: (id) => catIds.has(id),
      });
      if (selections.length === 0) {
        noMatch = true;
        fallback = 'category';
        selections = this.single(this.roleTemplate('fallbackCategory'), ctx, slots, 'fallbackCategory');
      }
    }

    // 6. ケース別アドバイス（緊急時は通知を優先して出さない）
    const advice =
      !emergency && categoryId && !lowConfidence
        ? selectAdvice(this.index, { categoryId, emotion, tod, repeatCount, nonverbal, queryVector: input.queryVector, now, ctx }, cfg)
        : null;

    // 7. 心のツボのヒント（最大1件）
    const hint = emergency ? null : pickHint(ctx, categoryId);

    const output: AnalyzeOutput = {
      ...base,
      category: categoryId ? { id: categoryId, confidence: round4(confidence) } : null,
      topCategories: cls.top.slice(0, 3),
      emotion,
      keywords,
      repeatCount,
      fallback,
      selections,
      advice,
      hint,
      noMatch,
    };
    const nextMemo = lowConfidence
      ? memo
      : pushTurn(memo, { categoryId, emotion, keywords, shown: selections.map((s) => s.templateId) });
    return { output, memo: nextMemo };
  }

  consult(input: ConsultInput): ConsultOutput {
    return consult(this.index, input, this.config);
  }

  rephrase(text: string): RephraseResult {
    return stripRephrase(text, this.index.content.rephrase);
  }
}

/** 「次の候補」との入れ替え（今の文は次の候補の最後に回す） */
export function swapNext(sel: Selection): Selection {
  const [n, ...rest] = sel.next;
  if (!n) return sel;
  const { next: _drop, rank, reason, ...cur } = sel;
  void _drop;
  return { ...n, rank, reason: n.reason ?? reason, next: [...rest, { ...cur, reason }] };
}

/**
 * 候補を steps 件ぶん送る（P15-02、スライド）。負の数で前に戻る。
 * 先頭と「ほかの候補」を1つの輪として回すので、並び（輪の順）は変わらない
 */
export function rotateSelection(sel: Selection, steps: number): Selection {
  const n = sel.next.length + 1;
  const k = ((Math.trunc(steps) % n) + n) % n;
  let out = sel;
  for (let i = 0; i < k; i++) out = swapNext(out);
  return out;
}

function pickHint(ctx: PatientContext | null, categoryId: string | null): CarePoint | null {
  if (!ctx) return null;
  const pts = ctx.profile.carePoints;
  const eff = pts.filter((p) => p.kind === 'effective');
  return (
    eff.find((p) => categoryId && p.categoryIds?.includes(categoryId)) ??
    eff.find((p) => !p.categoryIds?.length) ??
    pts.find((p) => p.kind === 'likes') ??
    null
  );
}

/** 仕様9章の形式の JSON（スナップショット・書き出し用） */
export function toSpecJson(index: ContentIndex, o: AnalyzeOutput, memo: ConversationMemo) {
  const emotionLabel = index.content.emotions.find((e) => e.id === o.emotion.id)?.displayName ?? o.emotion.id;
  const last = memo.turns[memo.turns.length - 2];
  return {
    utterance: o.normalized,
    category: o.category ? { label: index.categoryLabel(o.category.id), confidence: o.category.confidence } : null,
    emotion: { label: emotionLabel, intensity: (['弱', '中', '強'] as const)[o.emotion.intensity - 1] },
    risk: o.risk,
    memo: {
      keywords: o.keywords,
      repeat_count: o.repeatCount,
      last_type: last?.usedType ?? null,
      last_reaction: memo.lastReaction,
    },
    selections: o.selections.map((s) => ({
      type: s.type,
      template_id: s.templateId,
      text: s.text,
      reason: s.reason.code,
      next: s.next[0]?.templateId ?? null,
    })),
    hint: o.hint?.content ?? null,
  };
}

/** 「ほかの候補」の index 番目を先頭にする（P14-02）。今の文はその位置に入る（並びは変わらない） */
export function pickNext(sel: Selection, index: number): Selection {
  const n = sel.next[index];
  if (!n) return sel;
  const { next, rank, reason, ...cur } = sel;
  const rest = next.map((x, i) => (i === index ? { ...cur, reason } : x));
  return { ...n, rank, reason: n.reason ?? reason, next: rest };
}
