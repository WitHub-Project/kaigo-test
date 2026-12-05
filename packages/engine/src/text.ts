/** テキストの正規化（P4-02） */

const FILLERS = /^(?:えーと|ええと|えっと|えーっと|あのー|あのう|うーん|んー|えー)[、,\s]*/u;

/** 表示・保存に使う形：NFKC、空白の整理、文頭のつなぎの言葉の除去 */
export function normalizeText(s: string): string {
  let t = s.normalize('NFKC').replace(/\s+/gu, ' ').trim();
  for (let i = 0; i < 3; i++) t = t.replace(FILLERS, '');
  return t;
}

/** 比較用の形：カタカナ→ひらがな、記号・空白の除去、長音の統一 */
export function fold(s: string): string {
  return s
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\u30a1-\u30f6]/gu, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60))
    .replace(/[\s、。，．,.！!？?「」『』（）()…・〜~―-]/gu, '')
    .replace(/ー+/gu, 'ー');
}

function bigrams(s: string): Map<string, number> {
  const m = new Map<string, number>();
  const chars = [...s];
  if (chars.length === 1) m.set(chars[0]!, 1);
  for (let i = 0; i + 1 < chars.length; i++) {
    const g = chars[i]! + chars[i + 1]!;
    m.set(g, (m.get(g) ?? 0) + 1);
  }
  return m;
}

/** 文字の2-gram の Dice 係数（0〜1）。埋め込みがないときの近さ */
export function lexicalSimilarity(a: string, b: string): number {
  const x = bigrams(fold(a));
  const y = bigrams(fold(b));
  let inter = 0;
  let nx = 0;
  let ny = 0;
  for (const v of x.values()) nx += v;
  for (const v of y.values()) ny += v;
  for (const [g, v] of x) inter += Math.min(v, y.get(g) ?? 0);
  return nx + ny === 0 ? 0 : (2 * inter) / (nx + ny);
}

/** 決定的な丸め（4桁） */
export const round4 = (x: number): number => Math.round(x * 10000) / 10000;

/** 点数の降順、同点は ID の昇順 */
export function byScoreThenId<T extends { score: number; id?: string; templateId?: string }>(a: T, b: T): number {
  const d = round4(b.score) - round4(a.score);
  if (d !== 0) return d;
  const ia = a.templateId ?? a.id ?? '';
  const ib = b.templateId ?? b.id ?? '';
  return ia < ib ? -1 : ia > ib ? 1 : 0;
}
