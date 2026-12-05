/**
 * 実際のモデルでの確認（pnpm models:fetch で .cache/models がある場合だけ動く）
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import * as ort from 'onnxruntime-web';
import { describe, expect, it } from 'vitest';
import { RuriEmbedder, SileroVad, TransducerAsr, VAD_WINDOW, decodeWav, dot } from '../src';

const MODELS = resolve(import.meta.dirname, '../../../.cache/models');
const AUDIO = resolve(import.meta.dirname, '../../../.cache/audio');
const has = existsSync(resolve(MODELS, 'asr/encoder.int8.onnx'));
ort.env.wasm.numThreads = 1;

describe.skipIf(!has)('実モデル', () => {
  it('埋め込み：近い意味の文が近い', async () => {
    const e = await RuriEmbedder.create(ort, {
      model: readFileSync(resolve(MODELS, 'embed/model_quantized.onnx')),
      tokenizerJson: JSON.parse(readFileSync(resolve(MODELS, 'embed/tokenizer.json'), 'utf8')),
      tokenizerConfig: JSON.parse(readFileSync(resolve(MODELS, 'embed/tokenizer_config.json'), 'utf8')),
    });
    const q = await e.embed('うちに帰りたい');
    const near = await e.embed('家に帰らなきゃ');
    const far = await e.embed('財布を盗られた');
    expect(dot(q, near)).toBeGreaterThan(dot(q, far));
    // 同じ入力は同じベクトル（決定性）
    const again = await e.embed('うちに帰りたい');
    expect(Array.from(again)).toEqual(Array.from(q));
  }, 60000);

  it.skipIf(!existsSync(AUDIO))('音声認識と発話区間検出', async () => {
    const asr = await TransducerAsr.create(ort, {
      encoder: readFileSync(resolve(MODELS, 'asr/encoder.int8.onnx')),
      decoder: readFileSync(resolve(MODELS, 'asr/decoder.int8.onnx')),
      joiner: readFileSync(resolve(MODELS, 'asr/joiner.int8.onnx')),
      tokens: readFileSync(resolve(MODELS, 'asr/tokens.txt'), 'utf8'),
    });
    const wav = readdirSync(AUDIO).find((f) => f === 'u99.wav');
    if (!wav) return;
    const { samples } = decodeWav(readFileSync(resolve(AUDIO, wav)));
    const r = await asr.transcribe(samples);
    expect(r.text).toContain('苦し');
    const vad = await SileroVad.create(ort, readFileSync(resolve(MODELS, 'vad/silero_vad_16k.onnx')));
    let maxP = 0;
    for (let i = 0; i + VAD_WINDOW <= samples.length; i += VAD_WINDOW) {
      maxP = Math.max(maxP, await vad.process(samples.subarray(i, i + VAD_WINDOW)));
    }
    expect(maxP).toBeGreaterThan(0.8);
  }, 120000);
});
