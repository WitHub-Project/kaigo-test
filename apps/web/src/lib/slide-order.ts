/**
 * 声かけのスライドの並び（P15-02、ADR-0009）。
 * 候補を送る操作は輪の回転なので、新しい輪（[先頭, ...ほかの候補]）が今の並びを回したものなら、並びはそのまま使う。
 * そうでないとき（新しい訴え・判断し直しで順が変わった）は、新しい輪の順で作り直す
 */
export function slideOrder(prev: readonly string[], ring: readonly string[]): readonly string[] {
  if (prev.length !== ring.length || ring.length === 0) return ring;
  const start = prev.indexOf(ring[0]!);
  if (start < 0) return ring;
  for (let i = 0; i < ring.length; i++) if (prev[(start + i) % prev.length] !== ring[i]) return ring;
  return prev;
}
