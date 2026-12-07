/**
 * 配信コンテンツのスキーマ（P2-01）
 * 一覧xlsx（content/source/initial-list.xlsx）と補助のJSONから、tools/content-compiler が作る。
 */
import { z } from 'zod';
import { PROFILE_FLAGS, RESPONSE_TYPES, TIMES_OF_DAY } from '@yorisoi/shared';

export const ResponseTypeSchema = z.enum(RESPONSE_TYPES);
export const TimeOfDaySchema = z.enum(TIMES_OF_DAY);
export const IntensitySchema = z.union([z.literal(1), z.literal(2), z.literal(3)]);
export const ProfileFlagSchema = z.enum(PROFILE_FLAGS);

const id = (prefix: string) => z.string().regex(new RegExp(`^${prefix}\\d{2,4}$`));

/** 監修の情報（仕様5.1・5.5）。一覧は原案なので、デモでは未記入が多い */
export const ReviewSchema = z.object({
  reviewer: z.string().optional(),
  approvedAt: z.string().optional(),
});

export const CategorySchema = z.object({
  id: z.string().regex(/^U\d{2}$/),
  name: z.string(),
  /** 画面に出す、本人を尊重する言い方（仕様8.1） */
  displayName: z.string(),
  examples: z.array(z.string()),
  feelings: z.string(),
  bodyChecks: z.string(),
  sceneIds: z.array(z.string()),
  emotionIds: z.array(z.string()),
  sources: z.array(z.string()),
  emergency: z.boolean(),
});
export type Category = z.infer<typeof CategorySchema>;

export const EmotionSchema = z.object({
  id: id('E'),
  name: z.string(),
  displayName: z.string(),
  description: z.string(),
  wordSigns: z.array(z.string()),
  behaviorSigns: z.array(z.string()),
  intensityGuide: z.object({ 1: z.string(), 2: z.string(), 3: z.string() }).partial(),
  /** 先頭に出す類型（例：「共感型→傾聴型」） */
  leadTypes: z.array(ResponseTypeSchema),
  avoid: z.string(),
  sources: z.array(z.string()),
});
export type Emotion = z.infer<typeof EmotionSchema>;

export const SceneSchema = z.object({
  id: id('S'),
  name: z.string(),
  description: z.string(),
  behaviorIds: z.array(z.string()),
  adviceIds: z.array(z.string()),
  timeHints: z.array(TimeOfDaySchema),
});
export type Scene = z.infer<typeof SceneSchema>;

export const BehaviorSchema = z.object({
  id: id('H'),
  name: z.string(),
  factExample: z.string(),
  labelWords: z.array(z.string()),
  categoryIds: z.array(z.string()),
  adviceIds: z.array(z.string()),
});
export type Behavior = z.infer<typeof BehaviorSchema>;

/** 定型文の役割。normal 以外は通常の採点では選ばない */
export const TemplateRoleSchema = z.enum([
  'normal',
  'fallbackCategory', // カテゴリが判断できないとき（仕様4.5）
  'fallbackAsr', // 音声認識の信頼度が低いとき（仕様4.5）
  'emergency', // 緊急時（仕様12.1）
  'closing', // ケアや会話の終わり
]);
export type TemplateRole = z.infer<typeof TemplateRoleSchema>;

export const ExcludeWhenSchema = z.object({
  /** 指定がなければ全感情 */
  emotionIds: z.array(z.string()).optional(),
  minIntensity: IntensitySchema,
});

/** 使う条件・使わない条件（仕様5.1）。機械で判定できるものだけを入れる */
export const TemplateConditionsSchema = z.object({
  excludeTimes: z.array(TimeOfDaySchema).default([]),
  onlyTimes: z.array(TimeOfDaySchema).default([]),
  excludeWhen: z.array(ExcludeWhenSchema).default([]),
  requiresProfile: z.array(ProfileFlagSchema).default([]),
  excludeProfile: z.array(ProfileFlagSchema).default([]),
});
export type TemplateConditions = z.infer<typeof TemplateConditionsSchema>;

export const SLOT_NAMES = [
  '本人の言葉',
  '呼び名',
  '故郷',
  '好きな話題',
  '職員名',
  '食事の時刻',
  'あいさつ',
  /** 今日の曜日（例：月曜日）。端末の日付から差し込む（P11-08） */
  '曜日',
  /** 今年の令和の年（例：8）。端末の日付から差し込む（P11-08） */
  '令和の年',
] as const;
export type SlotName = (typeof SLOT_NAMES)[number];

export const TemplateSchema = z.object({
  id: z.string().regex(/^T\d{3,4}$|^P-[0-9a-f-]+$/),
  version: z.number().int().positive(),
  text: z.string().min(1),
  /** 差し込めないときの文。差し込み欄がなければ text と同じ。空なら差し込めないと使えない */
  textPlain: z.string(),
  slots: z.array(z.enum(SLOT_NAMES)),
  /** 'COMMON' は全カテゴリ共通 */
  categoryIds: z.array(z.string()).min(1),
  type: ResponseTypeSchema,
  /** 空配列は「全般」 */
  emotionIds: z.array(z.string()),
  /** null は強さを問わない（一覧の「—」） */
  intensity: z.object({ min: IntensitySchema, max: IntensitySchema }).nullable(),
  conditions: TemplateConditionsSchema,
  role: TemplateRoleSchema,
  /** 問いかけを含むか（怒りが強いときは下げる：仕様4.2） */
  hasQuestion: z.boolean(),
  timeHints: z.array(TimeOfDaySchema),
  /** 介護者向けの注意（画面に小さく出す） */
  caregiverNote: z.string().optional(),
  /** 言い方の指示（例：小さな声で） */
  deliveryNote: z.string().optional(),
  expectedUtterances: z.array(z.string()).min(1),
  /** 想定発話が未監修の原案か */
  expectedUtterancesDraft: z.boolean(),
  /** 本文を一覧から変えたか（差し込み欄の整理など。監修で確認する） */
  editedFromSource: z.boolean(),
  sources: z.array(z.string()),
  review: ReviewSchema,
  /** 患者専用の文（端末内のみ）。配信の文では undefined */
  patientId: z.string().optional(),
});
export type Template = z.infer<typeof TemplateSchema>;

export const AdviceKindSchema = z.enum(['patient', 'staff', 'basics']);
export type AdviceKind = z.infer<typeof AdviceKindSchema>;

export const CaseAdviceSchema = z.object({
  id: z.string().regex(/^[CKG]\d{2,3}$/),
  version: z.number().int().positive(),
  kind: AdviceKindSchema,
  title: z.string(),
  /** 元の題（ラベル語を外す前。監修の確認用） */
  sourceTitle: z.string().optional(),
  categoryIds: z.array(z.string()),
  sceneIds: z.array(z.string()),
  behaviorIds: z.array(z.string()),
  feelings: z.string(),
  checks: z.array(z.string()),
  points: z.array(z.string()),
  avoid: z.array(z.string()),
  environment: z.array(z.string()),
  ifNotWorking: z.string(),
  consultGuide: z.string(),
  situationExamples: z.array(z.string()),
  relatedTemplateIds: z.array(z.string()),
  /** 状況の条件（4.7）。時間帯の手がかりと、合いやすい強さ */
  timeHints: z.array(TimeOfDaySchema),
  minIntensity: IntensitySchema.optional(),
  sources: z.array(z.string()),
  review: ReviewSchema,
  draftFields: z.array(z.string()),
});
export type CaseAdvice = z.infer<typeof CaseAdviceSchema>;

export const UtteranceDictEntrySchema = z.object({
  input: z.string(),
  normalized: z.string(),
  categoryId: z.string(),
  kind: z.enum(['言いかえ', '方言']),
  note: z.string(),
});
export type UtteranceDictEntry = z.infer<typeof UtteranceDictEntrySchema>;

export const ConsultDictEntrySchema = z.object({
  input: z.string(),
  normalized: z.string(),
  kind: z.enum(['言いかえ', 'ラベル語', '場面語']),
  tagIds: z.array(z.string()),
  adviceIds: z.array(z.string()),
  note: z.string(),
});
export type ConsultDictEntry = z.infer<typeof ConsultDictEntrySchema>;

export const RiskKindSchema = z.enum(['pain', 'fall', 'selfharm', 'abuse', 'wandering', 'agitation']);

/** 安全のための辞書（P2-10） */
export const SafetyLexiconSchema = z.object({
  /** 発話の緊急語（12.1） */
  utterance: z.array(z.object({ kind: RiskKindSchema, words: z.array(z.string()) })),
  /** 状況相談の緊急語（4.8-6） */
  consultEmergency: z.array(z.string()),
  /** 医療の質問（4.8-6：答えずに看護師・主治医への相談を案内する） */
  medicalQuestion: z.array(z.string()),
  /** 語を含むが緊急ではない言い回し（例：「会いたい」の「いたい」）。この中に現れた語は数えない */
  exceptions: z.array(z.object({ word: z.string(), phrases: z.array(z.string()) })).default([]),
});
export type SafetyLexicon = z.infer<typeof SafetyLexiconSchema>;

/** 復唱（F-15）の言い回しと、気持ちの言葉 */
export const RephraseSchema = z.object({
  suffixes: z.array(z.string()),
  prefixes: z.array(z.string()),
  emotionWords: z.array(z.object({ word: z.string(), emotionId: z.string() })),
});
export type Rephrase = z.infer<typeof RephraseSchema>;

/** 非言語サイン（F-02） */
export const NonverbalSignSchema = z.object({
  id: z.string(),
  label: z.string(),
  group: z.enum(['face', 'behavior']),
  emotionId: z.string(),
  intensity: IntensitySchema,
  risk: RiskKindSchema.optional(),
});
export type NonverbalSign = z.infer<typeof NonverbalSignSchema>;

export const QuickButtonSchema = z.object({ categoryId: z.string(), label: z.string() });
export type QuickButton = z.infer<typeof QuickButtonSchema>;

/** 採点の係数と閾値（仕様4.2。開発側が専門家と調整して配信する） */
export const ScoringConfigSchema = z.object({
  version: z.number().int(),
  weights: z.object({
    sim: z.number(),
    emo: z.number(),
    flow: z.number(),
    fit: z.number(),
    tsubo: z.number(),
    time: z.number(),
    own: z.number(),
  }),
  /** 学習（4.4）の縮小推定 */
  prior: z.object({ p0: z.number(), m: z.number() }),
  /** 悪化がこの回数に達した文は、その患者では出さない */
  hideAfterWorse: z.number().int(),
  /** カテゴリの確信度がこれ未満なら「自信がない」 */
  minCategoryConfidence: z.number(),
  /** 音声認識の信頼度がこれ未満なら聞き直す */
  minAsrConfidence: z.number(),
  /** 絞り込む文の数（仕様4.2：約20〜50） */
  candidateLimit: z.number().int(),
  /** 相談の目安（4.7） */
  consult: z.object({
    sameAppealPerDay: z.number().int(),
    consecutiveWorse: z.number().int(),
    newCategoryDays: z.number().int(),
  }),
  /** 状況相談（4.8）の自信の閾値 */
  consultMinTopScore: z.number(),
  consultMinMargin: z.number(),
  /** 「この方の場合」を出すのに必要な記録の数 */
  personalNoteMinRecords: z.number().int(),
});
export type ScoringConfig = z.infer<typeof ScoringConfigSchema>;

export const ContentBundleSchema = z.object({
  schemaVersion: z.literal(1),
  contentVersion: z.string(),
  generatedAt: z.string(),
  /** 本番用（承認済みのみ）か、デモ用（原案を含む）か */
  channel: z.enum(['production', 'demo']),
  categories: z.array(CategorySchema),
  emotions: z.array(EmotionSchema),
  scenes: z.array(SceneSchema),
  behaviors: z.array(BehaviorSchema),
  templates: z.array(TemplateSchema),
  advices: z.array(CaseAdviceSchema),
  utteranceDict: z.array(UtteranceDictEntrySchema),
  consultDict: z.array(ConsultDictEntrySchema),
  safety: SafetyLexiconSchema,
  rephrase: RephraseSchema,
  nonverbal: z.array(NonverbalSignSchema),
  quickButtons: z.array(QuickButtonSchema),
  scoring: ScoringConfigSchema,
  /** 安全に関わる更新を含むか（仕様11.3：次回起動を待たずに適用を促す） */
  safetyUpdate: z.boolean(),
});
export type ContentBundle = z.infer<typeof ContentBundleSchema>;

/** 埋め込みの索引（ベクトル本体は別のバイナリ） */
export const EmbeddingIndexSchema = z.object({
  /** 対応するコンテンツの版 */
  contentVersion: z.string(),
  model: z.string(),
  dim: z.number().int(),
  /** 行ごとの尺度（float32 × rows）に続けて int8 × rows × dim を並べる */
  format: z.literal("int8-rowscale"),
  /** 埋め込んだ文（デバッグ・照合用。行と同じ順） */
  texts: z.array(z.string()).optional(),
  /** 'template' | 'advice' | 'category' ごとの、ID→[開始行, 行数] */
  entries: z.array(
    z.object({
      kind: z.enum(['template', 'advice', 'category', 'scene', 'behavior']),
      id: z.string(),
      offset: z.number().int(),
      count: z.number().int(),
    }),
  ),
  rows: z.number().int(),
  sha256: z.string(),
});
export type EmbeddingIndex = z.infer<typeof EmbeddingIndexSchema>;
