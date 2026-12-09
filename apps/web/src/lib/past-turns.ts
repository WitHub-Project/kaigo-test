/** 振り返られる前の対応の数（P16-03） */
export const PAST_TURNS = 5;

/** 前の対応に足す（新しい順・最大 max 件。同じ対応は二重に入れない） */
export function pushPast<T extends { selectionId: string }>(past: T[], turn: T | null, max = PAST_TURNS): T[] {
  if (!turn || past.some((p) => p.selectionId === turn.selectionId)) return past;
  return [turn, ...past].slice(0, max);
}
