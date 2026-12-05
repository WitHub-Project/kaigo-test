/**
 * 復唱（F-15）の前処理（P4-19）：言い回しを取り除き、気持ちの言葉を感情の手がかりにする
 */
import type { Rephrase } from '@yorisoi/content-schema';
import { fold, normalizeText } from './text';

/** 丁寧に言い換えた語を、本人の言い方に近い形へ戻す */
const POLITE: [RegExp, string][] = [
  [/^お家/u, '家'],
  [/^おうち/u, '家'],
  [/^お財布/u, '財布'],
  [/^お部屋/u, '部屋'],
  [/^お仕事/u, '仕事'],
  [/^お食事/u, '食事'],
  [/^お薬/u, '薬'],
];

export interface RephraseResult {
  /** 判断に使う本人の言葉 */
  text: string;
  emotionIds: string[];
  removed: string[];
}

export function stripRephrase(input: string, r: Rephrase): RephraseResult {
  let t = normalizeText(input).replace(/[。．.!！]+$/u, '');
  const removed: string[] = [];
  // 文頭：「〇〇さんは」「つまり」など
  for (let i = 0; i < 3; i++) {
    const m = removed.length === 0 ? t.match(/^[^、。\s]{1,8}さん(?:(?:は|が|も)[、\s]*|[、\s]+)/u) : null;
    if (m) {
      removed.push(m[0]);
      t = t.slice(m[0].length);
      continue;
    }
    const p = [...r.prefixes].sort((a, b) => b.length - a.length).find((x) => t.startsWith(x));
    if (!p) break;
    removed.push(p);
    t = t.slice(p.length).replace(/^[、,\s]+/u, '');
  }
  // 文末：長いものから
  for (const s of [...r.suffixes].sort((a, b) => b.length - a.length)) {
    if (t.endsWith(s) && t.length > s.length) {
      removed.push(s);
      t = t.slice(0, -s.length);
      break;
    }
  }
  for (const [re, to] of POLITE) t = t.replace(re, to);
  const f = fold(input);
  const emotionIds = [...new Set(r.emotionWords.filter((w) => f.includes(fold(w.word))).map((w) => w.emotionId))];
  return { text: t.trim(), emotionIds, removed };
}
