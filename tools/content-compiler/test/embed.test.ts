import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { VectorMatrix } from '@yorisoi/shared';
import { buildContent } from '../src/build-content';
import { buildEmbeddingIndex, embeddingTexts, loadEmbedder, modelsAvailable } from '../src/embed-index';

const MODELS = resolve(import.meta.dirname, '../../../.cache/models');

describe('埋め込みの事前計算', () => {
  it('種類ごとに文がそろう', async () => {
    const { bundle } = await buildContent('demo');
    const groups = embeddingTexts(bundle);
    expect(groups.filter((g) => g.kind === 'template')).toHaveLength(bundle.templates.length);
    expect(groups.filter((g) => g.kind === 'category')).toHaveLength(bundle.categories.length);
  }, 30000);

  it.skipIf(!modelsAvailable(MODELS))('保存したベクトルが、端末で計算し直したものと一致する（パリティ）', async () => {
    const { bundle } = await buildContent('demo');
    const small = { ...bundle, templates: bundle.templates.slice(0, 5), advices: [], scenes: [], behaviors: [] };
    const e = await loadEmbedder(MODELS);
    const { index, bytes } = await buildEmbeddingIndex(small, e);
    const m = VectorMatrix.decode(bytes, index.rows, index.dim);
    const e2 = await loadEmbedder(MODELS);
    for (let r = 0; r < index.rows; r += 7) {
      const v = await e2.embed(index.texts![r]!);
      expect(m.dot(r, v)).toBeGreaterThan(0.995);
    }
  }, 120000);
});
