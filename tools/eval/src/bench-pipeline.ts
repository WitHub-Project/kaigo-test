/**
 * 聞き取りの流れ全体の計測（P13-01）：音声 → 512サンプルの窓 → VAD → 区間の切り出し → 音声認識。
 * 実際の場面に近づけるため、同じ音声を「小さい声」「雑音」「44.1kHz のマイク（取り込みの間引き）」などに変えて比べる。
 * 雑音は決まった順の数列で作るので、毎回同じ結果になる。
 * 使い方: pnpm --filter @yorisoi/eval bench:pipeline（音声は .cache/audio・.cache/audio-short）
 */
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import vm from 'node:vm';
import * as ort from 'onnxruntime-web';
import { DEFAULT_SEGMENTER, Segmenter, SileroVad, TransducerAsr, VAD_WINDOW, decodeWav, prepareForAsr, type SegmenterOptions } from '@yorisoi/ml';
import { cer, corpusCer } from './cer';

const ROOT = resolve(import.meta.dirname, '../../..');
const M = (p: string) => resolve(ROOT, '.cache/models', p);
ort.env.wasm.numThreads = 1;

// ---- 音の加工（決まった順の雑音） ----
function lcg(seed: number) {
  let x = seed >>> 0;
  return () => {
    x = (Math.imul(x, 1664525) + 1013904223) >>> 0;
    return (x / 4294967296) * 2 - 1;
  };
}
const rms = (a: Float32Array) => Math.sqrt(a.reduce((s, v) => s + v * v, 0) / Math.max(1, a.length));
const gain = (a: Float32Array, db: number) => a.map((v) => v * 10 ** (db / 20));
/** 低い音に寄った雑音（エアコン・換気扇のような室内の音に近い） */
function roomNoise(n: number, seed: number): Float32Array {
  const r = lcg(seed);
  const out = new Float32Array(n);
  let y = 0;
  for (let i = 0; i < n; i++) {
    y = 0.95 * y + 0.05 * r();
    out[i] = y * 4 + r() * 0.15;
  }
  return out;
}
function addNoise(a: Float32Array, noise: Float32Array, snrDb: number, speechRms: number): Float32Array {
  const k = speechRms / 10 ** (snrDb / 20) / Math.max(1e-9, rms(noise));
  return a.map((v, i) => v + noise[i]! * k);
}
/** 前後に無音を足す（区間の切り出しを通すため） */
function surround(a: Float32Array, beforeSec: number, afterSec: number): Float32Array {
  const out = new Float32Array(a.length + Math.round((beforeSec + afterSec) * 16000));
  out.set(a, Math.round(beforeSec * 16000));
  return out;
}
/** 16kHz → rate（線形補間）。マイクの高い音の雑音も少し足す */
function upsample(a: Float32Array, rate: number, seed: number): Float32Array {
  const n = Math.floor((a.length * rate) / 16000);
  const out = new Float32Array(n);
  const r = lcg(seed);
  for (let i = 0; i < n; i++) {
    const x = (i * 16000) / rate;
    const j = Math.floor(x);
    const f = x - j;
    out[i] = (a[j] ?? 0) * (1 - f) + (a[j + 1] ?? 0) * f + r() * 0.004;
  }
  return out;
}

// ---- 取り込みの Worklet（apps/web/public/worklets/capture.js）をそのまま動かす ----
function captureThroughWorklet(input: Float32Array, rate: number): Float32Array {
  const code = readFileSync(resolve(ROOT, 'apps/web/public/worklets/capture.js'), 'utf8');
  let Cls: (new () => { process(i: Float32Array[][]): boolean; port: { onmessage: (e: { data: unknown }) => void } }) | null = null;
  const frames: Float32Array[] = [];
  class AudioWorkletProcessor {
    port = { onmessage: (_e: { data: unknown }) => undefined, postMessage: (f: Float32Array) => frames.push(f) };
  }
  vm.runInNewContext(code, {
    AudioWorkletProcessor,
    sampleRate: rate,
    Float32Array,
    Math,
    registerProcessor: (_n: string, c: typeof Cls) => (Cls = c),
  });
  const p = new Cls!();
  for (let i = 0; i < input.length; i += 128) p.process([[input.subarray(i, i + 128)]]);
  const out = new Float32Array(frames.length * VAD_WINDOW);
  frames.forEach((f, i) => out.set(f, i * VAD_WINDOW));
  return out;
}

// ---- 聞き取りの流れ ----
interface Variant {
  name: string;
  seg: Partial<SegmenterOptions>;
  /** 区間の音を認識の前に整える */
  prepare: boolean;
}

async function pipeline(vad: SileroVad, asr: TransducerAsr, audio: Float32Array, v: Variant) {
  vad.reset();
  const seg = new Segmenter(v.seg);
  const texts: string[] = [];
  let segments = 0;
  let asrMs = 0;
  const run = async (samples: Float32Array) => {
    segments++;
    const t0 = performance.now();
    const r = await asr.transcribe(v.prepare ? prepareForAsr(samples) : samples);
    asrMs += performance.now() - t0;
    if (r.text) texts.push(r.text);
  };
  for (let i = 0; i + VAD_WINDOW <= audio.length; i += VAD_WINDOW) {
    const w = audio.slice(i, i + VAD_WINDOW);
    const p = await vad.process(w);
    for (const ev of seg.push(w, p)) if (ev.type === 'end') await run(ev.samples);
  }
  for (const ev of seg.flush()) if (ev.type === 'end') await run(ev.samples);
  return { text: texts.join(''), segments, asrMs };
}

// ---- 実行 ----
function loadSet(dir: string): { id: string; ref: string; samples: Float32Array }[] {
  const d = resolve(ROOT, dir);
  if (!existsSync(d)) return [];
  const refs = Object.fromEntries(
    readFileSync(resolve(d, 'transcripts.tsv'), 'utf8')
      .replace(/^\uFEFF/u, '')
      .trim()
      .split(/\r?\n/u)
      .map((l) => l.split('\t') as [string, string]),
  );
  return readdirSync(d)
    .filter((f) => f.endsWith('.wav'))
    .sort()
    .map((f) => ({ id: f.replace('.wav', ''), ref: refs[f.replace('.wav', '')] ?? '', samples: decodeWav(readFileSync(resolve(d, f))).samples }));
}

const clips = [...loadSet('.cache/audio'), ...loadSet('.cache/audio-short')];
const conditions: { name: string; make: (s: Float32Array, seed: number) => Float32Array }[] = [
  { name: '通常', make: (s) => surround(s, 1, 1.2) },
  { name: '小さい声（-20dB）', make: (s, k) => addNoise(surround(gain(s, -20), 1, 1.2), roomNoise(s.length + 35200, k), 30, rms(gain(s, -20))) },
  { name: 'とても小さい声（-30dB）', make: (s, k) => addNoise(surround(gain(s, -30), 1, 1.2), roomNoise(s.length + 35200, k), 25, rms(gain(s, -30))) },
  { name: 'ごく小さい声（-40dB）', make: (s, k) => addNoise(surround(gain(s, -40), 1, 1.2), roomNoise(s.length + 35200, k), 20, rms(gain(s, -40))) },
  { name: '室内の雑音（SN比5dB）', make: (s, k) => addNoise(surround(s, 1, 1.2), roomNoise(s.length + 35200, k), 5, rms(s)) },
  { name: '室内の雑音（SN比10dB）', make: (s, k) => addNoise(surround(s, 1, 1.2), roomNoise(s.length + 35200, k), 10, rms(s)) },
  { name: '44.1kHz のマイク', make: (s, k) => captureThroughWorklet(upsample(surround(gain(s, -10), 1, 1.2), 44100, k), 44100) },
];
const VARIANT_DEFS: Record<string, Variant> = {
  base: { name: '今の設定', seg: { ...DEFAULT_SEGMENTER }, prepare: false },
  prep: { name: '区間を整える', seg: {}, prepare: true },
  pre5: { name: '整える＋前500ms', seg: { preRollMs: 500 }, prepare: true },
  thr4: { name: '整える＋開始0.4', seg: { startThreshold: 0.4, endThreshold: 0.25 }, prepare: true },
  min150: { name: '整える＋最短150ms', seg: { minSpeechMs: 150 }, prepare: true },
};
const variants: Variant[] = (process.env.VARIANTS ?? 'base,prep').split(',').map((n) => {
  const v = VARIANT_DEFS[n];
  if (!v) throw new Error(`不明な比較：${n}`);
  return v;
});

const asr = await TransducerAsr.create(ort, {
  encoder: readFileSync(M('asr/encoder.int8.onnx')),
  decoder: readFileSync(M('asr/decoder.int8.onnx')),
  joiner: readFileSync(M('asr/joiner.int8.onnx')),
  tokens: readFileSync(M('asr/tokens.txt'), 'utf8'),
});
const vad = await SileroVad.create(ort, readFileSync(M('vad/silero_vad_16k.onnx')));

const lines: string[] = [`- 音声：${clips.length}件（Windows の音声合成。実際の声・実機ではない）`, ''];
const header = `| 条件 | ${variants.map((v) => v.name).join(' | ')} |`;
lines.push('CER（%）。下の行は、雑音だけの10秒で誤って切り出した区間の数', '', header, `| --- | ${variants.map(() => '---').join(' | ')} |`);
const details: string[] = [];
for (const [ci, c] of conditions.entries()) {
  const cells: string[] = [];
  for (const v of variants) {
    const pairs: { reference: string; hypothesis: string }[] = [];
    let ms = 0;
    for (const [k, clip] of clips.entries()) {
      const r = await pipeline(vad, asr, c.make(clip.samples, 1000 * ci + k + 1), v);
      pairs.push({ reference: clip.ref, hypothesis: r.text });
      ms += r.asrMs;
      const e = cer(clip.ref, r.text);
      if (e > 0) details.push(`| ${c.name} | ${v.name} | ${clip.id} | ${clip.ref} | ${r.text} | ${(e * 100).toFixed(0)} |`);
    }
    cells.push(`${(corpusCer(pairs) * 100).toFixed(1)}（認識 ${(ms / 1000).toFixed(1)}s）`);
  }
  lines.push(`| ${c.name} | ${cells.join(' | ')} |`);
}
// 雑音だけ（話し声なし）の10秒で、誤って区間を切り出さないか
const falseRow: string[] = [];
for (const v of variants) {
  const n: number[] = [];
  for (const [i, db] of [-50, -40, -30].entries()) {
    const z = roomNoise(16000 * 10, 500 + i);
    const k = 10 ** (db / 20) / rms(z);
    n.push((await pipeline(vad, asr, z.map((x) => x * k), v)).segments);
  }
  falseRow.push(n.join('・'));
}
lines.push(`| 雑音だけ（-50・-40・-30dB）で誤って切り出した数 | ${falseRow.join(' | ')} |`);
lines.push('', '誤りのあった例', '', '| 条件 | 比較 | ID | 正解 | 認識結果 | CER% |', '| --- | --- | --- | --- | --- | --- |', ...details);
const out = lines.join('\n');
console.log(out);
writeFileSync(resolve(ROOT, '.cache/bench-pipeline.md'), out);
