/**
 * 判断型AIの入出力の型（P4-01）。文は生成しない：出力は定型文の ID と差し込み済みの文、理由のコードだけ
 */
import type { CaseAdvice, Template } from '@yorisoi/content-schema';
import type {
  InputMethod,
  Intensity,
  Outcome,
  ProfileFlag,
  ResponseType,
  RiskKind,
  TimeOfDay,
} from '@yorisoi/shared';

/** 心のツボ（承認済みのものだけを渡す） */
export interface CarePoint {
  id: string;
  kind: 'likes' | 'avoid' | 'effective';
  content: string;
  /** 関連するカテゴリ（任意） */
  categoryIds?: string[];
}

export interface PatientProfile {
  id: string;
  /** 呼ばれたい名前 */
  callName: string;
  /** 出身地（{故郷}に差し込む） */
  hometown?: string;
  flags: ProfileFlag[];
  carePoints: CarePoint[];
  /** 食事の時刻（{食事の時刻}に差し込む。例："12時"） */
  mealTimes?: Partial<Record<'breakfast' | 'lunch' | 'dinner', string>>;
}

/** 患者ごとの成功記録（4.4） */
export interface TemplateStat {
  templateId: string;
  version: number;
  used: number;
  calm: number;
  unchanged: number;
  worse: number;
  /** 介護者が手動で「表示しない」にした */
  hidden: boolean;
  lastUsedAt?: number;
}

/** 「この方の場合」と相談の目安に使う、その患者の過去の記録（要約） */
export interface PatientHistory {
  /** 発話カテゴリごとの発生時刻（直近の分） */
  appeals: { categoryId: string; at: number }[];
  /** 対話の評価（新しい順） */
  outcomes: { at: number; outcome: Outcome; categoryId?: string; templateIds: string[] }[];
  /** ケース別アドバイスの「役に立った」記録 */
  adviceFeedback: { caseId: string; helpful: boolean }[];
}

export interface PatientContext {
  profile: PatientProfile;
  stats: Record<string, TemplateStat>;
  /** 承認済みの患者専用の定型文 */
  ownTemplates: Template[];
  history: PatientHistory;
  /** 職員名（{職員名}に差し込む） */
  staffName?: string;
}

export type SoundEvent = 'loud' | 'scream' | 'door' | 'agitation';

export interface AnalyzeInput {
  /** 文字起こし（アシスト時は復唱の言い回しを除いたもの） */
  text: string;
  method: InputMethod;
  /** 音声認識の信頼度（0〜1）。クイック入力・手入力は省略 */
  asrConfidence?: number;
  /** 文の埋め込み（正規化済み）。モデルがないときは省略し、語の一致だけで判断する */
  queryVector?: Float32Array;
  /** 非言語サイン（F-02） */
  nonverbal?: string[];
  /** 声の強さ（F-15 の1タップ） */
  voice?: 'calm' | 'strong';
  soundEvents?: SoundEvent[];
  /** 介護者がカテゴリを選んだ・直したとき */
  categoryOverride?: string;
  /** 復唱から取り出した気持ちの手がかり */
  emotionHints?: string[];
  /**
   * 候補を無作為に選ぶための種（P11-07・ADR-0007）。アプリが訴えごとに決めて渡し、記録に残す。
   * 同じ入力と同じ種なら同じ結果になる。省略すると点数の高い順に選ぶ
   */
  seed?: number;
}

export type ReasonCode =
  | 'angerEmpathyFirst'
  | 'agitationNoQuestion'
  | 'repeatRedirect'
  | 'wanderingRedirect'
  | 'calmedBefore'
  | 'calmRecordHigh'
  | 'carePoint'
  | 'ownTemplate'
  | 'timeOfDay'
  | 'emotionFit'
  | 'patientWords'
  | 'closeToUtterance'
  | 'flowContinues'
  | 'firstAppeal'
  | 'listenWhenCalm'
  | 'emergency'
  | 'fallbackCategory'
  | 'fallbackAsr';

export interface Reason {
  code: ReasonCode;
  params?: Record<string, string | number>;
}

export interface ScoreBreakdown {
  sim: number;
  emo: number;
  flow: number;
  fit: number;
  tsubo: number;
  time: number;
  own: number;
  total: number;
}

export interface Candidate {
  templateId: string;
  version: number;
  type: ResponseType;
  /** 差し込み済みの文 */
  text: string;
  usedPatientWords: boolean;
  score: number;
  breakdown: ScoreBreakdown;
  hasQuestion: boolean;
  /** 「次の候補」に入れ替えたときに表示する理由 */
  reason?: Reason;
}

export interface Selection extends Candidate {
  rank: number;
  reason: Reason;
  /** 「次の候補」（同じ類型の、選ばれなかった文） */
  next: Candidate[];
}

export interface CategoryGuess {
  id: string;
  score: number;
}

export interface EmotionGuess {
  id: string;
  intensity: Intensity;
}

export interface MemoTurn {
  categoryId: string | null;
  emotion: EmotionGuess;
  keywords: string[];
  shown: string[];
  used?: string;
  usedType?: ResponseType;
}

/** 会話メモ（4.1）：直近5往復 */
export interface ConversationMemo {
  turns: MemoTurn[];
  /** この対話でのカテゴリごとの回数 */
  categoryCounts: Record<string, number>;
  /** 直前に使った文への反応（推定） */
  lastReaction: Outcome | null;
}

export interface AdviceNote {
  code: 'frequentTime' | 'calmedWith' | 'helpfulBefore';
  params: Record<string, string | number>;
}

export interface ConsultFlag {
  code: 'sameAppealToday' | 'consecutiveWorse' | 'newAppeal';
  params: Record<string, string | number>;
}

export interface AdviceSelection {
  advice: CaseAdvice;
  score: number;
  notes: AdviceNote[];
  consult: ConsultFlag[];
  alternatives: string[];
}

export interface AnalyzeOutput {
  utterance: string;
  normalized: string;
  timeOfDay: TimeOfDay;
  risk: RiskKind;
  riskMatches: string[];
  category: { id: string; confidence: number } | null;
  topCategories: CategoryGuess[];
  emotion: EmotionGuess;
  keywords: string[];
  repeatCount: number;
  fallback: 'category' | 'asr' | null;
  selections: Selection[];
  advice: AdviceSelection | null;
  hint: CarePoint | null;
  /** 合う文がなかった（5.4 の記録用） */
  noMatch: boolean;
}
