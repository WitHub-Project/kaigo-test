/**
 * 応対ルール（仕様第2章）の機械検査（P2-04）
 * 定型文の監修基準の補助、患者専用の定型文の自動確認（5.3）、差し込み後の確認（6章-8）で共用する。
 * 機械で見つけられるのは表現の一部だけで、専門職の監修の代わりにはならない。
 */

export type Severity = 'error' | 'warn';

export interface Finding {
  rule: RuleId;
  severity: Severity;
  message: string;
  /** 見つかった語句 */
  match?: string;
}

export type RuleId =
  | 'length'
  | 'sentences'
  | 'no-why'
  | 'no-denial'
  | 'no-command'
  | 'no-childish'
  | 'no-impersonation'
  | 'no-unsafe-promise'
  | 'no-jargon'
  | 'katakana'
  | 'unknown-slot'
  | 'empty';

/** 差し込み欄の長さの見積もり（最大の長さで数える） */
export const SLOT_MAX_LENGTH: Record<string, number> = {
  本人の言葉: 12,
  呼び名: 6,
  故郷: 6,
  好きな話題: 8,
  職員名: 6,
  食事の時刻: 4,
  あいさつ: 9,
  曜日: 3,
  令和の年: 2,
};

/** よく使い、言い換えにくいカタカナ語 */
const KATAKANA_ALLOW = new Set([
  'トイレ',
  'テレビ',
  'タオル',
  'カーテン',
  'テーブル',
  'ジャケット',
  'メモ',
  'タッチ',
  'ベッド',
  'スプーン',
  'コップ',
  'ボタン',
  'ズボン',
  'パジャマ',
  'イヤ',
  'ナースコール',
]);

interface PatternRule {
  rule: RuleId;
  severity: Severity;
  pattern: RegExp;
  message: string;
}

const PATTERNS: PatternRule[] = [
  {
    rule: 'no-why',
    severity: 'error',
    pattern: /なぜ|どうして|なんで(?!す|も|しょう)/u,
    message: '「なぜ」で問い詰めない。「どんな」「いつ」「誰と」など答えやすい問いにする（2.1-4）',
  },
  {
    rule: 'no-denial',
    severity: 'error',
    pattern:
      /違います|ちがいます|違いますよ|もう亡くなって|亡くなりました|亡くなっています|そんなことはありません|気のせい|勘違い|帰れません|ここが(お)?家です|ここがおうちです|しっかりして|忘れたんですか|さっきも言いました|何度も言/u,
    message: '本人の認識を正す・否定する表現を使わない（2.1-1）',
  },
  {
    rule: 'no-command',
    severity: 'error',
    pattern: /しなさい|(?<!やすみ|休み|ごめん)なさい[。！!]?$|しろ[。！!]?$|するな|やめろ|待ってなさい|だめです|ダメです|いけません/u,
    message: '命令口調を使わない（2.1-7）',
  },
  {
    rule: 'no-childish',
    severity: 'error',
    // 「赤ちゃん」「ワンちゃん」など、本人を呼ぶのではない語は除く
    pattern: /(?<!赤|ワン|ニャン|ネコ|猫)ちゃん(?!と)|えらいね|いい子|おりこう|でちゅ|でちゅね|よしよし/u,
    message: '子ども扱いする表現を使わない（2.1-7）',
  },
  {
    rule: 'no-impersonation',
    severity: 'error',
    pattern:
      /(?<!丈|工|祖|叔|伯)(お母さん|おかあさん|母|お父さん|おとうさん|父|奥さん|旦那|夫|妻|主人|息子|娘)(です|ですよ|だよ|が来ましたよ)/u,
    message: '実在の人物（家族など）を装う声かけを用意しない（2.1-5）',
  },
  {
    rule: 'no-unsafe-promise',
    severity: 'error',
    pattern:
      /送ります|送っていきます|送っていきますね|連れて(行|い)きます|家に帰れますよ|帰れますよ|お家に帰りましょう|家に帰りましょう|出かけましょう|迎えが来ますよ|もうすぐ迎え|すぐ帰れ/u,
    message: '実行できない約束や、外出を促す表現を使わない（2.1-6）',
  },
  {
    rule: 'no-jargon',
    severity: 'error',
    pattern: /認知症|せん妄|徘徊|妄想|失禁|BPSD|帰宅願望|不穏|問題行動|異食|弄便/u,
    message: '専門用語やラベル語を声かけに使わない（2.1-3、8.1）',
  },
];

function splitSentences(text: string): string[] {
  return text
    .split(/(?<=[。？！?!])\s*/u)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

/** 差し込み欄を最大長の仮の文字列に置き換えた長さで数える */
function measured(text: string): number {
  return text.replace(/\{([^}]+)\}/gu, (_, name: string) => 'あ'.repeat(SLOT_MAX_LENGTH[name] ?? 8))
    .length;
}

export interface LintOptions {
  /** 1文の文字数の目安（2.1-3：最大30文字程度） */
  maxChars?: number;
  /** 1回の応対の文の数（2.1-3：2文以内） */
  maxSentences?: number;
}

/** 声かけの文を検査する */
export function lintUtteranceText(text: string, opts: LintOptions = {}): Finding[] {
  const maxChars = opts.maxChars ?? 30;
  const maxSentences = opts.maxSentences ?? 2;
  const findings: Finding[] = [];
  const t = text.trim();
  if (!t) return [{ rule: 'empty', severity: 'error', message: '文が空です' }];

  for (const m of t.matchAll(/\{([^}]+)\}/gu)) {
    const name = m[1] ?? '';
    if (!(name in SLOT_MAX_LENGTH)) {
      findings.push({
        rule: 'unknown-slot',
        severity: 'error',
        message: `未定義の差し込み欄です：{${name}}`,
        match: m[0],
      });
    }
  }

  const sentences = splitSentences(t);
  if (sentences.length > maxSentences) {
    findings.push({
      rule: 'sentences',
      severity: 'error',
      message: `1回の応対は${maxSentences}文以内にする（いま${sentences.length}文）`,
    });
  }
  for (const s of sentences) {
    const len = measured(s);
    if (len > maxChars) {
      findings.push({
        rule: 'length',
        severity: len > maxChars + 10 ? 'error' : 'warn',
        message: `1文は${maxChars}文字程度にする（いま約${len}文字）`,
        match: s,
      });
    }
  }

  const plain = t.replace(/\{[^}]+\}/gu, '');
  for (const p of PATTERNS) {
    const m = plain.match(p.pattern);
    if (m) findings.push({ rule: p.rule, severity: p.severity, message: p.message, match: m[0] });
  }

  for (const m of plain.matchAll(/[ァ-ヶー]{3,}/gu)) {
    if (!KATAKANA_ALLOW.has(m[0])) {
      findings.push({
        rule: 'katakana',
        severity: 'warn',
        message: 'カタカナ語は、なじみのある言葉に言い換えられないか確かめる（2.1-3）',
        match: m[0],
      });
    }
  }
  return findings;
}

export function hasErrors(findings: Finding[]): boolean {
  return findings.some((f) => f.severity === 'error');
}
