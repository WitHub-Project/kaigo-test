/**
 * カテゴリ分類（P4-05）：カテゴリの例文と、各定型文の想定発話との近さ（埋め込み、なければ文字の近さ）に、
 * 言いかえ辞書の一致を加点する。確信度は点数の softmax（決定的）
 */
import type { ContentIndex } from './content-index';
import { byScoreThenId, fold, lexicalSimilarity, round4 } from './text';
import { unifySpelling } from './spelling';
import type { CategoryGuess } from './types';

export interface DictHit {
  input: string;
  normalized: string;
  categoryId: string;
}

const HIRAGANA_START = /^[ぁ-ゟ]/u;
const KANJI = /[㐀-鿿々]/u;

/**
 * 辞書の語が文に含まれるか。ひらがなで始まる語は、漢字のすぐ後ろでは当てない
 * （「会いたい」の「いたい」のように、別の語の送りがなを拾わないため：P11-08）
 */
export function dictWordIn(folded: string, word: string): boolean {
  if (!word) return false;
  const guard = HIRAGANA_START.test(word);
  for (let i = folded.indexOf(word); i >= 0; i = folded.indexOf(word, i + 1)) {
    if (!guard || i === 0 || !KANJI.test(folded[i - 1] ?? '')) return true;
  }
  return false;
}

/** 言いかえ辞書を当てる。埋め込みに使う文（辞書の語をそろえた文）も返す */
export function applyUtteranceDict(index: ContentIndex, text: string): { canonical: string; hits: DictHit[] } {
  const f = fold(text);
  const hits: DictHit[] = [];
  let canonical = text;
  const used: string[] = [];
  for (const d of index.utteranceDict) {
    if (!dictWordIn(f, d.folded)) continue;
    // 長い語に含まれる短い語は重ねて数えない
    if (used.some((u) => u.includes(d.folded))) continue;
    used.push(d.folded);
    hits.push({ input: d.input, normalized: d.normalized, categoryId: d.categoryId });
    if (canonical.includes(d.input)) canonical = canonical.replace(d.input, d.normalized);
  }
  return { canonical, hits };
}

/**
 * 判定と埋め込みに使う文（P13-04）：表記をそろえてから言いかえ辞書を当てる。
 * Worker の埋め込みと Engine の判定で同じ文を使うため、ここにまとめる
 */
export function canonicalText(index: ContentIndex, normalized: string): { canonical: string; hits: DictHit[] } {
  return applyUtteranceDict(index, unifySpelling(normalized));
}

export interface ClassifyResult {
  top: CategoryGuess[];
  confidence: number;
}

const DICT_BONUS = 0.12;
const EXAMPLE_BONUS = 0.08;

export function classify(
  index: ContentIndex,
  canonical: string,
  hits: DictHit[],
  q: Float32Array | undefined,
): ClassifyResult {
  const useVec = Boolean(q && index.vectors);
  const scores: CategoryGuess[] = [];
  for (const c of index.content.categories) {
    if (c.emergency) continue; // 緊急は安全チェックで扱う
    let sim: number;
    const lexEx = Math.max(0, ...c.examples.map((e) => lexicalSimilarity(canonical, e)));
    let lexT = 0;
    for (const t of index.templatesByCategory.get(c.id) ?? []) {
      if (t.role !== 'normal') continue;
      lexT = Math.max(lexT, ...t.expectedUtterances.map((e) => lexicalSimilarity(canonical, e)));
    }
    const lex = Math.max(lexEx, lexT);
    if (useVec) {
      let v = index.vectorSim('category', c.id, q) ?? 0;
      for (const t of index.templatesByCategory.get(c.id) ?? []) {
        if (t.role !== 'normal') continue;
        v = Math.max(v, index.vectorSim('template', t.id, q) ?? 0);
      }
      sim = 0.85 * v + 0.15 * lex;
    } else {
      sim = lex;
    }
    const f = fold(canonical);
    const exampleHit = c.examples.some((e) => fold(e).length >= 2 && f.includes(fold(e)));
    const dictHit = hits.some((h) => h.categoryId === c.id);
    const score = sim + (dictHit ? DICT_BONUS : 0) + (exampleHit ? EXAMPLE_BONUS : 0);
    scores.push({ id: c.id, score: round4(score) });
  }
  scores.sort(byScoreThenId);
  // 埋め込みの近さは差が小さいため、温度を低くする
  const temp = useVec ? 0.03 : 0.06;
  const max = scores[0]?.score ?? 0;
  const z = scores.reduce((s, x) => s + Math.exp((x.score - max) / temp), 0);
  // 上位でも近さが低いときは確信度を下げる（どれにも似ていない発話）
  const plausibility = useVec ? clamp01((max - 0.7) / 0.12) : clamp01((max - 0.25) / 0.25);
  const confidence = z > 0 ? round4((1 / z) * plausibility) : 0;
  return { top: scores.slice(0, 5), confidence };
}

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
