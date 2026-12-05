/** 応対の3類型（仕様2.2） */
export const RESPONSE_TYPES = ['empathy', 'listening', 'redirect'] as const;
export type ResponseType = (typeof RESPONSE_TYPES)[number];

export const RESPONSE_TYPE_LABEL: Record<ResponseType, string> = {
  empathy: '共感',
  listening: '傾聴',
  redirect: '転換',
};

/** 感情の強さ（弱・中・強） */
export type Intensity = 1 | 2 | 3;
export const INTENSITY_LABEL: Record<Intensity, string> = { 1: '弱', 2: '中', 3: '強' };

/** 入力方法（F-15：直接／アシスト／クイック） */
export type InputMethod = 'direct' | 'assist' | 'quick';

/** 話者 */
export type Speaker = 'patient' | 'caregiver';

/** 対話の結果の評価（F-01） */
export type Outcome = 'calm' | 'unchanged' | 'worse';
export const OUTCOME_LABEL: Record<Outcome, string> = {
  calm: '落ち着いた',
  unchanged: '変化なし',
  worse: '悪化した',
};

/** 緊急検知の種別（仕様12.1） */
export type RiskKind = 'none' | 'pain' | 'fall' | 'selfharm' | 'abuse' | 'wandering' | 'agitation';
export const RISK_LABEL: Record<RiskKind, string> = {
  none: 'なし',
  pain: '身体の痛み・不調',
  fall: '転倒・事故',
  selfharm: '自傷・希死念慮',
  abuse: '虐待の疑い',
  wandering: '徘徊・離設',
  agitation: '激しい興奮',
};

/** 患者プロフィールの「ケアの手がかり」（定型文の使う条件・使わない条件に使う） */
export const PROFILE_FLAGS = [
  'familyPhoto',
  'familyLetter',
  'familyShoppingAgreement',
  'dislikesBathtub',
  'likesHotSpring',
  'dietRestriction',
  'bedRest',
] as const;
export type ProfileFlag = (typeof PROFILE_FLAGS)[number];
export const PROFILE_FLAG_LABEL: Record<ProfileFlag, string> = {
  familyPhoto: 'ご家族の写真がある',
  familyLetter: 'ご家族からの手紙がある',
  familyShoppingAgreement: '買い物のルールを家族と決めてある',
  dislikesBathtub: '湯船が苦手',
  likesHotSpring: '温泉が好き',
  dietRestriction: '食事制限がある',
  bedRest: '安静の指示がある',
};
