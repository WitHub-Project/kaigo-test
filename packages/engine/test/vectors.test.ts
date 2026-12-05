/**
 * 実際の埋め込みでの分類（pnpm models:fetch と pnpm content:build の後だけ動く）
 */
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import * as ort from 'onnxruntime-web';
import { describe, expect, it } from 'vitest';
import { RuriEmbedder } from '@yorisoi/ml';
import { Engine, applyUtteranceDict, emptyMemo, normalizeText } from '../src';
import { at, content, patient, realVectors } from './helpers';
import { fixedClock } from '@yorisoi/shared';

const MODELS = resolve(import.meta.dirname, '../../../.cache/models');
const vec = realVectors();
const ready = Boolean(vec) && existsSync(resolve(MODELS, 'embed/model_quantized.onnx'));

describe.skipIf(!ready)('埋め込みを使った分類', () => {
  it('言い換えた発話でも、正しいカテゴリが上位に来る', async () => {
    ort.env.wasm.numThreads = 1;
    const emb = await RuriEmbedder.create(ort, {
      model: readFileSync(resolve(MODELS, 'embed/model_quantized.onnx')),
      tokenizerJson: JSON.parse(readFileSync(resolve(MODELS, 'embed/tokenizer.json'), 'utf8')),
      tokenizerConfig: JSON.parse(readFileSync(resolve(MODELS, 'embed/tokenizer_config.json'), 'utf8')),
    });
    const e = new Engine(await content(), vec!.vectors, fixedClock(at(15)));
    const cases: [string, string][] = [
      ['おうちに帰りたいの', 'U01'],
      ['会社に行かなきゃいけないんだよ', 'U02'],
      ['ここどこ？', 'U03'],
      ['おなかすいた、ご飯まだ？', 'U04'],
      ['今何時だっけ', 'U05'],
      ['財布がないの、誰かが持っていった', 'U07'],
      ['お母さんはどこ？', 'U09'],
      ['トイレに行きたい', 'U13'],
      ['お風呂は入らない', 'U15'],
      ['誰もいなくて寂しいよ', 'U22'],
      ['眠れないの', 'U31'],
    ];
    let top1 = 0;
    let top3 = 0;
    const misses: string[] = [];
    for (const [text, want] of cases) {
      const { canonical } = applyUtteranceDict(e.index, normalizeText(text));
      const q = await emb.embed(canonical);
      const { output } = e.analyze({ text, method: 'direct', asrConfidence: 0.9, queryVector: q }, patient(), emptyMemo());
      const ids = output.topCategories.map((c) => c.id);
      if (ids[0] === want) top1++;
      else misses.push(`${text}: ${want} → ${ids.join(',')}`);
      if (ids.slice(0, 3).includes(want)) top3++;
    }
    console.info(`top1 ${top1}/${cases.length}, top3 ${top3}/${cases.length}`, misses);
    expect(top3 / cases.length).toBeGreaterThanOrEqual(0.9);
    expect(top1 / cases.length).toBeGreaterThanOrEqual(0.7);
  }, 60000);
});
