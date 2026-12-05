/**
 * 端末内AIの計測（Node の WASM・1スレッド）。使い方: pnpm --filter @yorisoi/eval bench
 * 音声は .cache/audio/*.wav と transcripts.tsv（Windows の音声合成で作った仮の評価セット）
 */
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import * as ort from 'onnxruntime-web';
import { RuriEmbedder, SileroVad, TransducerAsr, VAD_WINDOW, decodeWav } from '@yorisoi/ml';
import { corpusCer, cer } from './cer';

const ROOT = resolve(import.meta.dirname, '../../..');
const M = (p: string) => resolve(ROOT, '.cache/models', p);
const AUDIO = resolve(ROOT, '.cache/audio');
ort.env.wasm.numThreads = Number(process.env.THREADS ?? 1);

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)] ?? 0;
};

const t0 = performance.now();
const asr = await TransducerAsr.create(ort, {
  encoder: readFileSync(M('asr/encoder.int8.onnx')),
  decoder: readFileSync(M('asr/decoder.int8.onnx')),
  joiner: readFileSync(M('asr/joiner.int8.onnx')),
  tokens: readFileSync(M('asr/tokens.txt'), 'utf8'),
});
const asrLoad = performance.now() - t0;
const t1 = performance.now();
const vad = await SileroVad.create(ort, readFileSync(M('vad/silero_vad_16k.onnx')));
const vadLoad = performance.now() - t1;
const t2 = performance.now();
const emb = await RuriEmbedder.create(ort, {
  model: readFileSync(M('embed/model_quantized.onnx')),
  tokenizerJson: JSON.parse(readFileSync(M('embed/tokenizer.json'), 'utf8')),
  tokenizerConfig: JSON.parse(readFileSync(M('embed/tokenizer_config.json'), 'utf8')),
});
const embLoad = performance.now() - t2;

const refs = Object.fromEntries(
  readFileSync(resolve(AUDIO, 'transcripts.tsv'), 'utf8')
    .replace(/^\uFEFF/u, '')
    .trim()
    .split(/\r?\n/u)
    .map((l) => l.split('\t') as [string, string]),
);
const rows: string[] = [];
const pairs: { reference: string; hypothesis: string }[] = [];
const rtf: number[] = [];
const vadMs: number[] = [];
const embMs: number[] = [];
for (const f of readdirSync(AUDIO).filter((x) => x.endsWith('.wav')).sort()) {
  const id = f.replace('.wav', '');
  const { samples } = decodeWav(readFileSync(resolve(AUDIO, f)));
  vad.reset();
  const tv = performance.now();
  let windows = 0;
  for (let i = 0; i + VAD_WINDOW <= samples.length; i += VAD_WINDOW, windows++) {
    await vad.process(samples.subarray(i, i + VAD_WINDOW));
  }
  vadMs.push((performance.now() - tv) / windows);
  const r = await asr.transcribe(samples);
  const te = performance.now();
  await emb.embed(r.text);
  embMs.push(performance.now() - te);
  rtf.push(r.elapsedMs / 1000 / r.durationSec);
  const ref = refs[id] ?? '';
  pairs.push({ reference: ref, hypothesis: r.text });
  rows.push(
    `| ${id} | ${r.durationSec.toFixed(2)} | ${r.elapsedMs.toFixed(0)} | ${r.confidence.toFixed(2)} | ${ref} | ${r.text} | ${(cer(ref, r.text) * 100).toFixed(1)} |`,
  );
}
const report = [
  `- 実行環境：Node ${process.version}、onnxruntime-web（WASM、${ort.env.wasm.numThreads}スレッド）`,
  `- 読み込み：音声認識 ${asrLoad.toFixed(0)}ms、VAD ${vadLoad.toFixed(0)}ms、埋め込み ${embLoad.toFixed(0)}ms`,
  `- 音声認識の実時間比（中央値）：${median(rtf).toFixed(3)}`,
  `- VAD 1窓（32ms）の処理：中央値 ${median(vadMs).toFixed(2)}ms`,
  `- 埋め込み 1文：中央値 ${median(embMs).toFixed(1)}ms`,
  `- CER（全体）：${(corpusCer(pairs) * 100).toFixed(1)}%（${pairs.length}文）`,
  '',
  '| ID | 秒 | 認識ms | 信頼度 | 正解 | 認識結果 | CER% |',
  '| --- | --- | --- | --- | --- | --- | --- |',
  ...rows,
  '',
].join('\n');
console.log(report);
if (process.argv.includes('--write')) writeFileSync(resolve(ROOT, 'docs/poc/bench-node.md'), `# 計測結果（自動生成）\n\n${report}`);
