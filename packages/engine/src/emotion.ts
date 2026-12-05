/**
 * 感情の推定（P4-06）：カテゴリの主な感情を前提に、言葉のサイン・非言語サイン・声の強さ・繰り返しで決める
 */
import type { Intensity } from '@yorisoi/shared';
import type { ContentIndex } from './content-index';
import { byScoreThenId, fold } from './text';
import type { EmotionGuess } from './types';

const STRONG_WORDS = /早く|すぐ|今すぐ|いや|嫌|やめ|触るな|帰せ|出せ|うるさい|[!！]{1,}/u;

export function estimateEmotion(
  index: ContentIndex,
  text: string,
  categoryId: string | null,
  opts: { nonverbal?: string[]; voice?: 'calm' | 'strong'; emotionHints?: string[]; repeatCount: number },
): EmotionGuess {
  const score = new Map<string, number>();
  const add = (id: string, v: number) => score.set(id, (score.get(id) ?? 0) + v);
  const cat = categoryId ? index.content.categories.find((c) => c.id === categoryId) : undefined;
  cat?.emotionIds.forEach((e, i) => add(e, i === 0 ? 0.6 : 0.3));
  const f = fold(text);
  for (const w of index.emotionWords) if (f.includes(w.folded)) add(w.emotionId, 1);
  for (const h of opts.emotionHints ?? []) add(h, 1.2);
  let intensity = 1;
  for (const s of index.content.nonverbal) {
    if (!opts.nonverbal?.includes(s.id)) continue;
    add(s.emotionId, 1.5);
    intensity = Math.max(intensity, s.intensity);
  }
  if (STRONG_WORDS.test(text)) intensity += 1;
  if (opts.voice === 'strong') {
    intensity += 1;
    add('E03', 0.4);
  }
  if (opts.voice === 'calm') intensity = Math.min(intensity, 2);
  if (opts.repeatCount >= 3) intensity += 1;
  const ranked = [...score.entries()].map(([id, s]) => ({ id, score: s })).sort(byScoreThenId);
  const id = ranked[0]?.id ?? 'E01';
  // 穏やか・快は強さを上げない
  if (id === 'E11' || id === 'E12') intensity = 1;
  return { id, intensity: Math.max(1, Math.min(3, intensity)) as Intensity };
}
