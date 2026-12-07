import type { SelectionRec } from '../db/types';

/**
 * 使った声かけの版を、表示した記録から探す（P14-04）。
 * カードの先頭だけでなく「ほかの候補」（alts）から選んだ文も探す。見つからなければ undefined
 */
export function usedVersion(shown: SelectionRec['shown'], templateId: string): number | undefined {
  for (const s of shown) {
    if (s.templateId === templateId) return s.version;
    const alt = s.alts?.find((a) => a.templateId === templateId);
    if (alt?.version !== undefined) return alt.version;
  }
  return undefined;
}
