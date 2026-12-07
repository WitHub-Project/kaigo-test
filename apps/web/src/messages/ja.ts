/**
 * 画面の文言（P6-21）。本人を尊重する語と、やさしい日本語にする。
 * 「物盗られ妄想」などのラベル語は使わず、カテゴリ・感情はコンテンツの表示用の言い方（displayName）を使う
 */
import type { ReasonCode } from '@yorisoi/engine';
import type { RiskKind } from '@yorisoi/shared';

export const APP_NAME = '寄り添いノート';
/** アプリ名に添えるサブタイトル（P11-05） */
export const APP_SUBTITLE = 'バリデーション・メソッド';
/** ヘッダーの画像の代替テキスト（P11-09） */
export const BRAND_NAME = 'Wit Welfare';

export const demoBanner =
  'デモ版です。声かけの文とアドバイスは、専門家の監修を受ける前の原案です。実際のケアでは、施設の方針と専門職の判断を優先してください。';

export const reasonText: Record<ReasonCode, string> = {
  angerEmpathyFirst: '怒りが強いため共感を優先',
  agitationNoQuestion: '気持ちが高ぶっているため問いかけを控える',
  repeatRedirect: '{count}回目のため話題を変える',
  wanderingRedirect: 'お出かけの気持ちを別の話題へ',
  calmedBefore: '前回この声かけで落ち着いた',
  calmRecordHigh: 'この方で落ち着いたことが多い（{count}回）',
  carePoint: '心のツボに触れる',
  ownTemplate: 'この方のための声かけ',
  timeOfDay: '{tod}に合う声かけ',
  emotionFit: '{emotion}に寄り添う',
  patientWords: '本人の言葉を受ける',
  closeToUtterance: '話された内容に近い',
  flowContinues: '前の流れを生かす',
  firstAppeal: '最初の訴えをまず受け止める',
  listenWhenCalm: '落ち着いているので話を聴く',
  emergency: 'まず人を呼び、そばにいる',
  fallbackCategory: 'どの場面でも使える受け止め',
  fallbackAsr: '聞き取れなかったため聞き直す',
};

export const adviceNoteText = {
  frequentTime: 'この訴えは{tod}に多い（直近{days}日で{count}回）',
  calmedWith: '前回は「{text}」で落ち着いた',
  helpfulBefore: '前に「役に立った」と記録したアドバイス',
} as const;

export const consultFlagText = {
  sameAppealToday: '今日{count}回目の同じ訴えです。看護師・ケアマネジャーへの相談を検討してください。',
  consecutiveWorse: '「悪化した」が{count}回続いています。看護師・ケアマネジャー・主治医への相談を検討してください。',
  newAppeal: 'これまでになかった訴えです。いつもと違う様子が急に現れたときは、看護師に相談してください。',
} as const;

export function fill(template: string, params: Record<string, string | number> = {}): string {
  return template.replace(/\{(\w+)\}/gu, (_, k: string) => String(params[k] ?? ''));
}

export const t = {
  common: {
    save: '保存する',
    cancel: 'やめる',
    close: '閉じる',
    back: '戻る',
    next: '次へ',
    delete: '削除する',
    edit: '直す',
    add: '追加する',
    ok: 'OK',
    loading: '読み込んでいます…',
    required: '必須',
    approve: '承認する',
    reject: '見送る',
    pending: '承認待ち',
  },
  nav: {
    home: 'ホーム',
    patients: '患者',
    cases: 'ケース集',
    consult: 'こんな時どうする？',
    history: '履歴',
    dashboard: '振り返り',
    print: '印刷',
    settings: '設定',
    lock: 'ロック',
  },
  setup: {
    title: 'はじめに',
    lead: 'この端末で使う準備をします。記録はこの端末の中だけに暗号化して保存し、外へは送りません。',
    envTitle: '動作環境の確認',
    adminTitle: '管理者の登録',
    adminName: 'お名前（表示用）',
    pin: 'PIN（6桁以上の数字）',
    pinAgain: 'PIN（もう一度）',
    pinMismatch: 'PINが一致しません',
    pinNote: 'PINを忘れると、ほかの管理者がいない限り記録を開けません。紙に控えて安全な場所に保管してください。',
    agree: 'デモ版であることを理解しました',
    start: '始める',
  },
  lock: {
    title: 'ロックされています',
    choose: '利用者を選んでください',
    enterPin: 'PINを入力',
    unlock: '開く',
    forgot: 'PINを忘れたときは、管理者に再設定を頼んでください。',
  },
  home: {
    start: '聞き取り開始',
    noPatient: '患者を選んでください',
    choosePatient: '患者を選ぶ',
    quick: 'クイック入力',
    quickSub: '声が使えないとき',
    consult: 'こんな時どうする？',
    cases: 'ケース集',
    backupDue: '前回のバックアップから1週間以上たちました。書き出しをおすすめします。',
  },
  support: {
    talking: '介護者が話しています',
    assisting: '復唱を聞いています',
    listening: '聞いています',
    consulting: '相談を聞いています',
    talk: '話す（介護者）',
    assist: 'アシスト（復唱）',
    consult: '相談',
    end: '終了',
    textInput: '文字で入力',
    send: '選ぶ',
    next: '次の候補',
    used: '使った',
    useThis: 'この声かけを使う',
    caregiverFix: '介護者の発言だった',
    categoryFix: '場面を直す',
    patientWords: '本人の言葉',
    micWeak: '声が届きにくいようです',
    micCloser: 'マイクを近づける',
    toAssist: '音声アシスト',
    toQuick: 'クイック入力',
    stopped: '聞き取りが止まりました。画面を点けたまま、もう一度「聞き取り開始」を押してください。',
    rateTitle: '対話のあと、ご様子はどうでしたか？',
    adviceTitle: '対応のポイント',
    hint: '心のツボ',
    lowConfidence: '場面がはっきりしません。近いものを選んでください',
    modelsMissing: '音声認識のモデルがまだありません。設定から取得するか、文字入力・クイック入力を使ってください。',
    loadingSpeech: '音声認識を準備しています…',
    voiceStrength: '声の強さ',
    calm: '穏やか',
    strong: '強い',
  },
  emergency: {
    title: '確認してください',
    handle: '対応する',
    dismiss: '問題なし',
    call: '施設の緊急連絡の手順に従ってください。命に関わるときは119番へ。',
    stay: 'そばを離れず、ほかの職員を呼んでください。',
  },
  outcome: {
    calm: '落ち着いた',
    unchanged: '変化なし',
    worse: '悪化した',
  },
} as const;

/** 緊急検知（12.1）のときの最初の行動。判断は職員・専門職が行い、アプリは知らせるだけ */
export const riskGuide: Record<Exclude<RiskKind, 'none'>, string[]> = {
  pain: ['痛む場所と程度を確かめてください', '看護師に連絡してください', '急な強い痛み・息苦しさ・意識の変化があれば、施設の緊急手順に従ってください'],
  fall: ['無理に起こさず、けががないか確かめてください', '看護師を呼んでください', '頭を打った・動けないときは、施設の緊急手順に従ってください'],
  selfharm: ['一人にしないでください', '危ない物をそっと遠ざけてください', 'すぐに看護師・責任者に知らせてください'],
  abuse: ['本人の安全を確かめてください', '施設の手順に従って責任者に報告してください', 'この記録は削除できない形で残します'],
  wandering: ['そっと付き添い、一緒に歩いてください', '出入口と所在を確かめてください', '見失ったときは施設の手順に従ってください'],
  agitation: ['少し距離をとり、問いかけを控えてください', 'ほかの職員を呼んでください', 'まわりの危ない物を遠ざけてください'],
};

export const typeStyle = {
  empathy: { icon: '♥', ring: 'ring-empathy', bg: 'bg-empathy-soft dark:bg-empathy/20', fg: 'text-empathy dark:text-[#f2b69a]' },
  listening: { icon: '👂', ring: 'ring-listening', bg: 'bg-listening-soft dark:bg-listening/20', fg: 'text-listening dark:text-[#a9c9ef]' },
  redirect: { icon: '↪', ring: 'ring-redirect', bg: 'bg-redirect-soft dark:bg-redirect/20', fg: 'text-redirect dark:text-[#bfe0a0]' },
} as const;

/** 文言の {0}・{1} … に値を差し込む */
export function fmt(template: string, ...args: unknown[]): string {
  return template.replace(/\{(\d+)\}/gu, (_, i: string) => String(args[Number(i)] ?? ''));
}
