import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { ContentBundle, EmbeddingIndex } from '@yorisoi/content-schema';
import { buildContent } from '@yorisoi/content-compiler';
import { fixedClock } from '@yorisoi/shared';
import { Engine, emptyMemo, loadVectors, type PatientContext, type Vectors } from '../src';

let cached: ContentBundle | null = null;
export async function content(): Promise<ContentBundle> {
  if (!cached) cached = (await buildContent('demo')).bundle;
  return cached;
}

/** 2026-12-05（土）の各時刻（日本時間） */
export const at = (h: number, m = 0) => new Date(2026, 11, 5, h, m).getTime();

export async function engine(hour = 14, vectors: Vectors | null = null): Promise<Engine> {
  return new Engine(await content(), vectors, fixedClock(at(hour)));
}

export function patient(over: Partial<PatientContext['profile']> = {}): PatientContext {
  return {
    profile: { id: 'p1', callName: '花子', hometown: '信州', flags: [], carePoints: [], ...over },
    stats: {},
    ownTemplates: [],
    history: { appeals: [], outcomes: [], adviceFeedback: [] },
    staffName: '佐藤',
  };
}

export { emptyMemo };

/** pnpm content:build で作った埋め込みがあれば読む */
export function realVectors(): { vectors: Vectors; index: EmbeddingIndex } | null {
  const dir = resolve(import.meta.dirname, '../../../apps/web/public/content');
  if (!existsSync(resolve(dir, 'embeddings.bin'))) return null;
  const index = JSON.parse(readFileSync(resolve(dir, 'embeddings.json'), 'utf8')) as EmbeddingIndex;
  return { vectors: loadVectors(index, new Uint8Array(readFileSync(resolve(dir, 'embeddings.bin')))), index };
}
