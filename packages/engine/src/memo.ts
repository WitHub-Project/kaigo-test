/** 会話メモ（P4-07、仕様4.1）：直近5往復だけを持つ */
import type { Outcome, ResponseType } from '@yorisoi/shared';
import type { ConversationMemo, EmotionGuess, MemoTurn } from './types';

export const MEMO_TURNS = 5;

export function emptyMemo(): ConversationMemo {
  return { turns: [], categoryCounts: {}, lastReaction: null };
}

/** 前の発話からの感情の変化で、直前に使った文への反応を推定する */
export function inferReaction(prev: MemoTurn | undefined, now: EmotionGuess): Outcome | null {
  if (!prev?.used) return null;
  if (now.id === 'E11' || now.id === 'E12' || now.intensity < prev.emotion.intensity) return 'calm';
  if (now.intensity > prev.emotion.intensity) return 'worse';
  return 'unchanged';
}

export function pushTurn(memo: ConversationMemo, turn: MemoTurn): ConversationMemo {
  const prev = memo.turns[memo.turns.length - 1];
  const counts = { ...memo.categoryCounts };
  if (turn.categoryId) counts[turn.categoryId] = (counts[turn.categoryId] ?? 0) + 1;
  return {
    turns: [...memo.turns, turn].slice(-MEMO_TURNS),
    categoryCounts: counts,
    lastReaction: inferReaction(prev, turn.emotion),
  };
}

/** 介護者が候補を使ったことを記録する */
export function markUsed(memo: ConversationMemo, templateId: string, type: ResponseType): ConversationMemo {
  const turns = memo.turns.slice();
  const last = turns[turns.length - 1];
  if (last) turns[turns.length - 1] = { ...last, used: templateId, usedType: type };
  return { ...memo, turns };
}

/** カテゴリの付け替え（介護者の修正）で、直前の発話の数え方を直す */
export function relabelLast(memo: ConversationMemo, categoryId: string): ConversationMemo {
  const turns = memo.turns.slice();
  const last = turns[turns.length - 1];
  if (!last) return memo;
  const counts = { ...memo.categoryCounts };
  if (last.categoryId) counts[last.categoryId] = Math.max(0, (counts[last.categoryId] ?? 1) - 1);
  counts[categoryId] = (counts[categoryId] ?? 0) + 1;
  turns[turns.length - 1] = { ...last, categoryId };
  return { ...memo, turns, categoryCounts: counts };
}

/** 介護者の発話だった（付け替え）ときは、直前の患者の発話を取り消す */
export function dropLast(memo: ConversationMemo): ConversationMemo {
  const last = memo.turns[memo.turns.length - 1];
  if (!last) return memo;
  const counts = { ...memo.categoryCounts };
  if (last.categoryId) counts[last.categoryId] = Math.max(0, (counts[last.categoryId] ?? 1) - 1);
  return { ...memo, turns: memo.turns.slice(0, -1), categoryCounts: counts };
}
