/**
 * 利用者データの型（仕様9章）。保存時は、索引に使う項目以外をすべて暗号化する（ADR-0002）
 */
import type { InputMethod, Intensity, Outcome, ProfileFlag, ResponseType, RiskKind, Speaker } from '@yorisoi/shared';
import type { ScoreBreakdown, ReasonCode } from '@yorisoi/engine';
import type { KdfParams, WrappedKey } from '@yorisoi/crypto';

export type Role = 'admin' | 'staff' | 'family';
export type PatientStatus = 'active' | 'readonly' | 'archived';

/** 利用者（ロック画面で選ぶため、表示名と役割は平文） */
export interface UserRec {
  id: string;
  displayName: string;
  role: Role;
  /** 家族の場合、見られる患者 */
  patientIds: string[];
  wrapped: WrappedKey;
  failedAttempts: number;
  lockedUntil: number;
  createdAt: number;
}

export interface DeviceRec {
  id: 'device';
  /** 端末ラップ鍵（取り出し不可の CryptoKey をそのまま保存） */
  dwk: CryptoKey;
  createdAt: number;
  kdfDefault: KdfParams['alg'];
}

export interface Patient {
  id: string;
  callName: string;
  birthYear?: number;
  hometown?: string;
  occupation?: string;
  family?: string;
  hearing?: string;
  vision?: string;
  /** 施設の管理番号（氏名は持たない） */
  facilityRef?: string;
  defaultInputMethod: 'direct' | 'assist';
  flags: ProfileFlag[];
  mealTimes?: Partial<Record<'breakfast' | 'lunch' | 'dinner', string>>;
  consent: { obtained: boolean; scope: string; by: string; at?: number };
  status: PatientStatus;
  lastSeenAt: number;
  createdAt: number;
  note?: string;
}

export interface CarePointRec {
  id: string;
  patientId: string;
  kind: 'likes' | 'avoid' | 'effective';
  content: string;
  categoryIds?: string[];
  status: 'approved' | 'pending' | 'rejected';
  proposedBy: string;
  approvedBy?: string;
  source: 'manual' | 'suggestion';
  createdAt: number;
}

export interface PatientTemplateRec {
  id: string;
  patientId: string;
  text: string;
  type: ResponseType;
  categoryIds: string[];
  status: 'pending' | 'approved' | 'rejected';
  createdBy: string;
  approvedBy?: string;
  createdAt: number;
}

export interface TemplateStatRec {
  /** `${patientId}:${templateId}` */
  id: string;
  patientId: string;
  templateId: string;
  version: number;
  used: number;
  calm: number;
  unchanged: number;
  worse: number;
  hidden: boolean;
  lastUsedAt?: number;
}

export interface SessionRec {
  id: string;
  patientId: string;
  userId: string;
  startedAt: number;
  endedAt?: number;
  outcome?: Outcome;
  summary: {
    categories: Record<string, number>;
    keywords: string[];
    usedTemplateIds: string[];
    checks: string[];
    methods: Partial<Record<InputMethod, number>>;
    consultSuggested: boolean;
  };
  /** 虐待の疑いなどで削除できない記録 */
  locked: boolean;
  risks: { at: number; risk: RiskKind; matches: string[]; resolution?: 'handled' | 'dismissed' }[];
}

export interface UtteranceRec {
  id: string;
  sessionId: string;
  patientId: string;
  at: number;
  speaker: Speaker;
  method: InputMethod;
  text: string;
  asrConfidence?: number;
  categoryId?: string;
  emotionId?: string;
  intensity?: Intensity;
  risk: RiskKind;
  locked: boolean;
}

export interface SelectionRec {
  id: string;
  utteranceId: string;
  sessionId: string;
  patientId: string;
  at: number;
  categoryId: string | null;
  confidence: number;
  shown: {
    templateId: string;
    version: number;
    rank: number;
    score: number;
    breakdown: ScoreBreakdown;
    reason: ReasonCode;
    type?: ResponseType;
    /** 「次の候補」の点数の内訳（係数の調整用。P9-03） */
    alts?: { templateId: string; version?: number; breakdown: ScoreBreakdown }[];
  }[];
  usedTemplateId?: string;
  swapped: boolean;
  categoryCorrected: boolean;
}

export interface AdviceLogRec {
  id: string;
  sessionId?: string;
  patientId?: string;
  caseId: string;
  at: number;
  opened: boolean;
  checked: string[];
  helpful?: boolean;
  consultShown: boolean;
}

export interface ConsultLogRec {
  id: string;
  at: number;
  userId: string;
  patientId?: string;
  inputKind: 'voice' | 'keyword';
  text: string;
  tags: string[];
  results: string[];
  opened: string[];
  feedback: { caseId: string; helpful: boolean }[];
  noMatch: boolean;
}

/** 合う文がなかった場面（5.4）：カテゴリと件数だけ */
export interface NoMatchRec {
  id: string;
  at: number;
  kind: 'utterance' | 'consult';
  categoryId: string | null;
}

/** 施設の補足（管理者） */
export interface FacilityNoteRec {
  id: string;
  text: string;
  updatedBy: string;
  updatedAt: number;
}

export type AuditAction =
  | 'unlock'
  | 'lock'
  | 'view-history'
  | 'view-dashboard'
  | 'print'
  | 'export'
  | 'import'
  | 'settings'
  | 'user-add'
  | 'user-remove'
  | 'pin-change'
  | 'patient-add'
  | 'patient-archive'
  | 'patient-delete'
  | 'delete'
  | 'retention'
  | 'approve';

export interface AuditRec {
  id: string;
  seq: number;
  at: number;
  userId: string;
  action: AuditAction;
  target?: string;
  detail?: string;
  prevHash: string;
  hash: string;
}

export interface Settings {
  id: 'device';
  talkMode: 'hold' | 'toggle';
  assistMode: 'hold' | 'toggle';
  micDeviceId?: string;
  /**
   * マイクの音の処理（P13-03、端末ごと）。call：ブラウザの雑音抑制・エコー除去・自動音量を使う（標準）。
   * natural：自動音量だけを使い、雑音抑制とエコー除去を切る（離れた声・小さい声を削りにくい）
   */
  micProcessing?: 'call' | 'natural';
  endSilenceMs: number;
  retentionDays: number;
  autoLockMinutes: number;
  quickButtons: { categoryId: string; label: string }[];
  /** 小さい音量の基準（端末ごとに調整。RMS） */
  quietLevel?: number;
  lastBackupAt?: number;
  theme: 'system' | 'light' | 'dark';
  onboardingDone: boolean;
}
