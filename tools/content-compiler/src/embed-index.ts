/**
 * 埋め込みの事前計算（P2-13）：端末と同じ ONNX モデル・同じトークナイザー・同じ正規化で作る
 */
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import * as ort from 'onnxruntime-web';
import type { ContentBundle, EmbeddingIndex } from '@yorisoi/content-schema';
import { RuriEmbedder } from '@yorisoi/ml';
import { encodeRows } from '@yorisoi/shared';

export const EMBED_MODEL_ID = 'ruri-v3-30m-int8';

type Kind = EmbeddingIndex['entries'][number]['kind'];

/** 埋め込む文の一覧を、種類・ID ごとに作る */
export function embeddingTexts(b: ContentBundle): { kind: Kind; id: string; texts: string[] }[] {
  const out: { kind: Kind; id: string; texts: string[] }[] = [];
  const uniq = (xs: string[]) => [...new Set(xs.map((x) => x.trim()).filter(Boolean))];
  for (const c of b.categories) out.push({ kind: 'category', id: c.id, texts: uniq(c.examples.length ? c.examples : [c.displayName]) });
  for (const t of b.templates) out.push({ kind: 'template', id: t.id, texts: uniq(t.expectedUtterances) });
  for (const a of b.advices) out.push({ kind: 'advice', id: a.id, texts: uniq([a.title, ...a.situationExamples]) });
  for (const s of b.scenes) out.push({ kind: 'scene', id: s.id, texts: uniq([`${s.name}。${s.description}`]) });
  for (const h of b.behaviors) out.push({ kind: 'behavior', id: h.id, texts: uniq([h.name, h.factExample]) });
  return out.filter((e) => e.texts.length > 0);
}

export function modelsAvailable(modelsDir: string): boolean {
  return existsSync(resolve(modelsDir, 'embed/model_quantized.onnx'));
}

export async function loadEmbedder(modelsDir: string): Promise<RuriEmbedder> {
  ort.env.wasm.numThreads = 1;
  return RuriEmbedder.create(ort, {
    model: readFileSync(resolve(modelsDir, 'embed/model_quantized.onnx')),
    tokenizerJson: JSON.parse(readFileSync(resolve(modelsDir, 'embed/tokenizer.json'), 'utf8')),
    tokenizerConfig: JSON.parse(readFileSync(resolve(modelsDir, 'embed/tokenizer_config.json'), 'utf8')),
  });
}

export async function buildEmbeddingIndex(
  b: ContentBundle,
  embedder: RuriEmbedder,
): Promise<{ index: Omit<EmbeddingIndex, 'sha256'>; bytes: Uint8Array }> {
  const groups = embeddingTexts(b);
  const vectors: Float32Array[] = [];
  const texts: string[] = [];
  const cache = new Map<string, Float32Array>();
  const entries: EmbeddingIndex['entries'] = [];
  for (const g of groups) {
    entries.push({ kind: g.kind, id: g.id, offset: vectors.length, count: g.texts.length });
    for (const t of g.texts) {
      let v = cache.get(t);
      if (!v) {
        v = await embedder.embed(t);
        cache.set(t, v);
      }
      vectors.push(v);
      texts.push(t);
    }
  }
  const dim = vectors[0]?.length ?? 256;
  return {
    index: {
      contentVersion: b.contentVersion,
      model: EMBED_MODEL_ID,
      dim,
      format: 'int8-rowscale',
      entries,
      rows: vectors.length,
      texts,
    },
    bytes: encodeRows(vectors, dim),
  };
}
