/**
 * 対話のセッション（F-02・F-12・F-15）：入力 → 判断型AI → 共感・傾聴・転換のカード（各6件の候補）。記録は暗号化して保存する。
 * 候補を無作為に選ぶ種（seed）は、訴えごとにここで決めて入力に残す。直し（redo）では同じ種を使い、候補が入れ替わらないようにする（P11-07・ADR-0007）
 */
import { create } from 'zustand';
import type { ContentBundle } from '@yorisoi/content-schema';
import {
  EMERGENCY_RISKS,
  emptyMemo,
  markUsed,
  recordOutcome,
  rotateSelection,
  type AnalyzeInput,
  type AnalyzeOutput,
  type ConversationMemo,
  type PatientContext,
  type Selection,
} from '@yorisoi/engine';
import type { Outcome, RiskKind } from '@yorisoi/shared';
import { ai } from '../../ai/client';
import { newId, store } from '../../app/services';
import { buildPatientContext } from '../../app/patient-context';
import type { Patient, SelectionRec, SessionRec, UserRec } from '../../db/types';
import { usedVersion } from '../../lib/used-version';
import { PAST_TURNS, pushPast } from '../../lib/past-turns';

/** 訴えごとの種。判断型AIは乱数を使わないので、アプリの側で決めて渡す */
export function newSeed(): number {
  return crypto.getRandomValues(new Uint32Array(1))[0]!;
}

export interface Turn {
  utteranceId: string;
  /** 履歴に出す表示（クイック入力のボタン名など） */
  display?: string;
  selectionId: string;
  input: AnalyzeInput;
  memoBefore: ConversationMemo;
  output: AnalyzeOutput;
  selections: Selection[];
  used?: string;
  categoryCorrected: boolean;
  swapped: boolean;
  elapsedMs: number;
}

export interface Alert {
  id: string;
  risk: RiskKind;
  matches: string[];
  at: number;
}

interface SessionState {
  session: SessionRec | null;
  patient: Patient | null;
  ctx: PatientContext | null;
  memo: ConversationMemo;
  turn: Turn | null;
  /** 前の対応（新しい順に最大5件。P16-03）。見るだけで、使う・送るなどの操作は今の対応だけ */
  past: Turn[];
  busy: boolean;
  alert: Alert | null;
  /** 聞き取りの信頼度が低かった回数（マイクの品質の警告：P5-05） */
  lowAsrStreak: number;
  start(patient: Patient, user: UserRec, content: ContentBundle): Promise<void>;
  /** display：履歴に残す表示（クイック入力のボタン名など） */
  submit(input: AnalyzeInput, display?: string): Promise<void>;
  /** 今の発話を、条件を変えて判断し直す（場面の修正・非言語サイン・声の強さ） */
  redo(patch: Partial<AnalyzeInput>): Promise<void>;
  use(rank: number): Promise<void>;
  /** 次の候補へ送る（Shift＋1〜3） */
  swap(rank: number): void;
  /** カードの候補を steps 件ぶん送る（P15-02、スライド。負の数で戻る） */
  rotate(rank: number, steps: number): void;
  caregiverFix(): Promise<void>;
  soundAlert(risk: RiskKind, matches: string[]): void;
  resolveAlert(resolution: 'handled' | 'dismissed'): Promise<void>;
  end(outcome: Outcome | null): Promise<void>;
  reset(): void;
}

const initial = {
  session: null,
  patient: null,
  ctx: null,
  memo: emptyMemo(),
  turn: null,
  past: [] as Turn[],
  busy: false,
  alert: null,
  lowAsrStreak: 0,
};

const shownOf = (out: AnalyzeOutput): SelectionRec['shown'] =>
  out.selections.map((s) => ({
    templateId: s.templateId,
    version: s.version,
    rank: s.rank,
    score: s.score,
    breakdown: s.breakdown,
    reason: s.reason.code,
    type: s.type,
    alts: s.next.map((n) => ({ templateId: n.templateId, version: n.version, breakdown: n.breakdown })),
  }));

export const useSession = create<SessionState>((set, get) => ({
  ...initial,

  async start(patient, user, content) {
    const now = Date.now();
    const session: SessionRec = {
      id: newId(),
      patientId: patient.id,
      userId: user.id,
      startedAt: now,
      summary: { categories: {}, keywords: [], usedTemplateIds: [], checks: [], methods: {}, consultSuggested: false },
      locked: false,
      risks: [],
    };
    const ctx = await buildPatientContext(patient, content, user.displayName, now);
    await store.sessions.put(session);
    await store.savePatient({ ...patient, lastSeenAt: now });
    set({ ...initial, session, patient, ctx, memo: emptyMemo() });
  },

  async submit(raw, display) {
    const { session, ctx, memo } = get();
    if (!session) return;
    const input: AnalyzeInput = { ...raw, seed: raw.seed ?? newSeed() };
    set({ busy: true });
    try {
      const r = await ai().analyze(input, ctx, memo);
      const at = Date.now();
      const out = r.output;
      const utteranceId = newId();
      const selectionId = newId();
      const abuse = out.risk === 'abuse';
      await store.utterances.put({
        id: utteranceId,
        sessionId: session.id,
        patientId: session.patientId,
        at,
        speaker: 'patient',
        method: input.method,
        text: display ?? input.text,
        asrConfidence: input.asrConfidence,
        categoryId: out.category?.id,
        emotionId: out.emotion.id,
        intensity: out.emotion.intensity,
        risk: out.risk,
        locked: abuse,
      });
      await store.selections.put({
        id: selectionId,
        utteranceId,
        sessionId: session.id,
        patientId: session.patientId,
        at,
        categoryId: out.category?.id ?? null,
        confidence: out.category?.confidence ?? 0,
        shown: shownOf(out),
        swapped: false,
        categoryCorrected: Boolean(input.categoryOverride),
      });
      if (out.noMatch) await store.noMatch.put({ id: newId(), at, kind: 'utterance', categoryId: out.category?.id ?? null });
      const cats = session.summary.categories;
      const next: SessionRec = {
        ...session,
        locked: session.locked || abuse,
        summary: {
          ...session.summary,
          categories: out.category ? { ...cats, [out.category.id]: (cats[out.category.id] ?? 0) + 1 } : cats,
          keywords: [...new Set([...session.summary.keywords, ...out.keywords])].slice(0, 30),
          methods: { ...session.summary.methods, [input.method]: (session.summary.methods[input.method] ?? 0) + 1 },
          consultSuggested: session.summary.consultSuggested || Boolean(out.advice?.consult.length),
        },
        risks: out.risk !== 'none' ? [...session.risks, { at, risk: out.risk, matches: out.riskMatches }] : session.risks,
      };
      await store.sessions.put(next);
      set({
        session: next,
        memo: r.memo,
        lowAsrStreak: out.fallback === 'asr' ? get().lowAsrStreak + 1 : 0,
        alert: out.risk !== 'none' ? { id: newId(), risk: out.risk, matches: out.riskMatches, at } : get().alert,
        // 前の対応は、置き換える直前の今の対応（判断の間に「使う」を押していても、その印を残す）
        past: pushPast(get().past, get().turn, PAST_TURNS),
        turn: {
          utteranceId,
          selectionId,
          display,
          input,
          memoBefore: memo,
          output: out,
          selections: out.selections,
          categoryCorrected: Boolean(input.categoryOverride),
          swapped: false,
          elapsedMs: r.elapsedMs,
        },
      });
    } finally {
      set({ busy: false });
    }
  },

  async redo(patch) {
    const { turn, ctx } = get();
    if (!turn) return;
    set({ busy: true });
    try {
      const input = { ...turn.input, ...patch };
      const r = await ai().analyze(input, ctx, turn.memoBefore);
      const out = r.output;
      const corrected = turn.categoryCorrected || Boolean(patch.categoryOverride);
      const sel = await store.selections.get(turn.selectionId);
      if (sel) {
        await store.selections.put({
          ...sel,
          categoryId: out.category?.id ?? null,
          confidence: out.category?.confidence ?? 0,
          shown: shownOf(out),
          categoryCorrected: corrected,
        });
      }
      const u = await store.utterances.get(turn.utteranceId);
      if (u) await store.utterances.put({ ...u, categoryId: out.category?.id, emotionId: out.emotion.id, intensity: out.emotion.intensity, risk: out.risk });
      const newRisk = out.risk !== 'none' && out.risk !== turn.output.risk;
      set({
        memo: r.memo,
        alert: newRisk ? { id: newId(), risk: out.risk, matches: out.riskMatches, at: Date.now() } : get().alert,
        turn: { ...turn, input, output: out, selections: out.selections, categoryCorrected: corrected, used: undefined, elapsedMs: r.elapsedMs },
      });
    } finally {
      set({ busy: false });
    }
  },

  async use(rank) {
    const { turn, session, memo } = get();
    if (!turn || !session) return;
    const s = turn.selections.find((x) => x.rank === rank);
    if (!s) return;
    const sel = await store.selections.get(turn.selectionId);
    if (sel) await store.selections.put({ ...sel, usedTemplateId: s.templateId, swapped: turn.swapped });
    const next = {
      ...session,
      summary: { ...session.summary, usedTemplateIds: [...new Set([...session.summary.usedTemplateIds, s.templateId])] },
    };
    await store.sessions.put(next);
    set({ session: next, memo: markUsed(memo, s.templateId, s.type), turn: { ...turn, used: s.templateId } });
  },

  swap(rank) {
    get().rotate(rank, 1);
  },

  rotate(rank, steps) {
    const { turn } = get();
    if (!turn) return;
    const cur = turn.selections.find((s) => s.rank === rank);
    if (!cur) return;
    const next = rotateSelection(cur, steps);
    if (next === cur) return;
    set({ turn: { ...turn, swapped: true, selections: turn.selections.map((s) => (s.rank === rank ? next : s)) } });
  },

  async caregiverFix() {
    const { turn, session } = get();
    if (!turn || !session) return;
    const u = await store.utterances.get(turn.utteranceId);
    if (u) await store.utterances.put({ ...u, speaker: 'caregiver', categoryId: undefined });
    await store.selections.delete(turn.selectionId);
    const cat = turn.output.category?.id;
    const categories = { ...session.summary.categories };
    if (cat && categories[cat]) categories[cat] = categories[cat]! - 1;
    const next = { ...session, summary: { ...session.summary, categories } };
    await store.sessions.put(next);
    set({ session: next, memo: turn.memoBefore, turn: null });
  },

  soundAlert(risk, matches) {
    set({ alert: { id: newId(), risk, matches, at: Date.now() } });
  },

  async resolveAlert(resolution) {
    const { alert, session } = get();
    if (!alert) return;
    if (session) {
      const same = (r: SessionRec['risks'][number]) => r.at === alert.at && r.risk === alert.risk;
      const risks = session.risks.some(same)
        ? session.risks.map((r) => (same(r) ? { ...r, resolution } : r))
        : [...session.risks, { at: alert.at, risk: alert.risk, matches: alert.matches, resolution }];
      const next = { ...session, risks, locked: session.locked || alert.risk === 'abuse' };
      await store.sessions.put(next);
      set({ session: next });
    }
    set({ alert: null });
  },

  async end(outcome) {
    const { session, patient } = get();
    if (!session || !patient) return set({ ...initial });
    const now = Date.now();
    // 何も記録しなかったセッションは残さない
    if (!outcome && Object.keys(session.summary.methods).length === 0 && session.risks.length === 0) {
      await store.sessions.delete(session.id);
      return set({ ...initial });
    }
    await store.sessions.put({ ...session, endedAt: now, outcome: outcome ?? undefined });
    if (outcome) {
      const scope = store.forPatient(patient.id);
      const shown = (await store.selections.where('sessionId', session.id)).flatMap((s) => s.shown);
      for (const templateId of session.summary.usedTemplateIds) {
        const id = scope.statId(templateId);
        const prev = await store.templateStats.get(id);
        // 「ほかの候補」から選んだ文も、表示したときの版で数える（版が違うと学習に使われない）
        const version = usedVersion(shown, templateId) ?? get().ctx?.ownTemplates.find((x) => x.id === templateId)?.version ?? 1;
        const st = recordOutcome(prev, { id: templateId, version }, outcome, now);
        await store.templateStats.put({ ...st, id, patientId: patient.id });
      }
    }
    set({ ...initial });
  },

  reset() {
    set({ ...initial });
  },
}));

export const isEmergency = (r: RiskKind): boolean => EMERGENCY_RISKS.includes(r);
