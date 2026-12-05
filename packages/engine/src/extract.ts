/**
 * 「本人の言葉」の取り出し（P4-08、仕様5.2）：名詞のまとまり（例：「田舎の家」）を規則で取り出す。
 * 12文字以内で、否定語・避ける話題・安全の語を含まないものだけ
 */
import { fold } from './text';

const PARTICLES = new Set(['が', 'を', 'に', 'は', 'へ', 'で', 'と', 'も', 'から', 'まで', 'より', 'や', 'か', 'ね', 'よ', 'な', 'の', 'って', 'て', 'さ']);
const PRONOUNS = new Set(['誰', '誰か', '何', '何か', 'どこ', 'ここ', 'そこ', 'あそこ', 'これ', 'それ', 'あれ', '私', 'わたし', 'あなた', '自分', 'みんな', '今', '今日', 'いつ', 'もう', 'まだ', 'ちょっと', '本当', 'ほんと', '早く', '一緒']);
/** ひらがなだけでも名詞として扱う語 */
const KANA_NOUNS = new Set(['うち', 'おうち', 'ごはん', 'おかあさん', 'おとうさん', 'おかね', 'おふろ', 'といれ', 'ふとん', 'おちゃ', 'おやつ', 'はたけ', 'たんぼ', 'みせ', 'くるま', 'かばん', 'さいふ']);
const NEGATIVE = /ない|ません|だめ|ダメ|いや|嫌|違う|死|殺|痛|苦し/u;

const hasKanjiOrKatakana = (s: string) => /[\p{Script=Han}\p{Script=Katakana}ー]/u.test(s);
const isHiragana = (s: string) => /^[\p{Script=Hiragana}ー]+$/u.test(s);

let segmenter: Intl.Segmenter | null = null;
function segment(text: string): string[] {
  segmenter ??= new Intl.Segmenter('ja', { granularity: 'word' });
  return [...segmenter.segment(text)].map((s) => s.segment);
}

function isContent(seg: string, next: string | undefined): boolean {
  if (PRONOUNS.has(seg)) return false;
  if (KANA_NOUNS.has(fold(seg))) return true;
  if (!hasKanjiOrKatakana(seg)) return false;
  // 漢字の後に、助詞でないひらがなが続くもの（「帰|ら」「持|って」）は動詞・形容詞の語幹
  if (/[\p{Script=Han}]$/u.test(seg) && next && isHiragana(next) && !PARTICLES.has(next)) return false;
  // 送りがなの付いた語（「行き」「帰り」）も除く
  if (/[\p{Script=Han}][\p{Script=Hiragana}]+$/u.test(seg) && !/さん$|ちゃん$/u.test(seg)) return false;
  return true;
}

export interface ExtractOptions {
  avoidTopics?: string[];
  maxLength?: number;
}

/** 候補を、まとまりの大きい順・出てきた順に返す */
export function extractPatientWords(text: string, opts: ExtractOptions = {}): string[] {
  const max = opts.maxLength ?? 12;
  const segs = segment(text.normalize('NFKC'));
  const phrases: { text: string; size: number; at: number }[] = [];
  let i = 0;
  while (i < segs.length) {
    if (!isContent(segs[i]!, segs[i + 1])) {
      i++;
      continue;
    }
    const start = i;
    let phrase = segs[i]!;
    let size = 1;
    i++;
    // 「AのB」「AB」をつなげる
    while (i < segs.length) {
      if (segs[i] === 'の' && i + 1 < segs.length && isContent(segs[i + 1]!, segs[i + 2])) {
        phrase += 'の' + segs[i + 1];
        size++;
        i += 2;
      } else if (isContent(segs[i]!, segs[i + 1])) {
        phrase += segs[i];
        size++;
        i++;
      } else break;
    }
    phrases.push({ text: phrase, size, at: start });
  }
  const avoid = (opts.avoidTopics ?? []).map(fold).filter(Boolean);
  return phrases
    .filter((p) => [...p.text].length <= max && [...p.text].length >= 1)
    .filter((p) => !NEGATIVE.test(p.text))
    .filter((p) => !avoid.some((a) => fold(p.text).includes(a) || a.includes(fold(p.text))))
    .sort((a, b) => b.size - a.size || a.at - b.at)
    .map((p) => p.text)
    .filter((t, k, arr) => arr.indexOf(t) === k);
}
