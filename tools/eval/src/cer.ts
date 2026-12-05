/**
 * 日本語の文字誤り率（CER）。表記の揺れを減らしてから比べる（P1-08）
 */

/** 比べる前の正規化：NFKC、句読点・記号・空白の除去、カタカナ→ひらがな */
export function normalizeForCer(s: string): string {
  return s
    .normalize('NFKC')
    .replace(/[\s、。，．,.！!？?「」『』（）()…・〜~ー－-]/gu, (c) => (c === 'ー' ? c : ''))
    .replace(/[\u30a1-\u30f6]/gu, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
}

export function editDistance(a: string, b: string): number {
  const x = [...a];
  const y = [...b];
  let prev = Array.from({ length: y.length + 1 }, (_, j) => j);
  for (let i = 1; i <= x.length; i++) {
    const cur = [i];
    for (let j = 1; j <= y.length; j++) {
      cur[j] = Math.min(prev[j]! + 1, cur[j - 1]! + 1, prev[j - 1]! + (x[i - 1] === y[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[y.length]!;
}

/** 1件の CER（参照の文字数で割る） */
export function cer(reference: string, hypothesis: string): number {
  const r = normalizeForCer(reference);
  const h = normalizeForCer(hypothesis);
  if (r.length === 0) return h.length === 0 ? 0 : 1;
  return editDistance(r, h) / [...r].length;
}

/** 全体の CER（誤りの合計 ÷ 参照の文字数の合計） */
export function corpusCer(pairs: { reference: string; hypothesis: string }[]): number {
  let err = 0;
  let total = 0;
  for (const p of pairs) {
    const r = normalizeForCer(p.reference);
    err += editDistance(r, normalizeForCer(p.hypothesis));
    total += [...r].length;
  }
  return total ? err / total : 0;
}
