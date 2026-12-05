/**
 * AI の Worker（P5-02・P5-03・P5-06・P5-07）：発話区間検出・音声認識・文の埋め込み・判断型AIを1つの Worker で動かす
 * （onnxruntime-web の WASM を1つにまとめ、メモリを抑える）。音声は保存しない
 */
import * as Comlink from 'comlink';
import * as ort from 'onnxruntime-web/wasm';
import type { ContentBundle, EmbeddingIndex } from '@yorisoi/content-schema';
import {
  Engine,
  applyUtteranceDict,
  checkSafety,
  normalizeText,
  loadVectors,
  type AnalyzeInput,
  type ConsultInput,
  type ConversationMemo,
  type PatientContext,
  type SoundEvent,
} from '@yorisoi/engine';
import { RuriEmbedder, Segmenter, SileroVad, TransducerAsr, VAD_WINDOW } from '@yorisoi/ml';
import { systemClock } from '@yorisoi/shared';
import type { CaptureMode, DownloadProgress, ModelFile, ModelGroup, SpeechEvent } from '../ai/types';
import { ModelStore } from './models';
import { SoundDetector, rmsOf } from './sound';

const BASE = new URL(import.meta.env.BASE_URL, self.location.origin).href;
// WASM は onnxruntime-web の同梱版が import.meta.url から読む（Vite が assets に出力し、事前キャッシュする）
ort.env.wasm.numThreads = 1;
ort.env.logLevel = 'error';

const models = new ModelStore(BASE);
let engine: Engine | null = null;
let embedder: RuriEmbedder | null = null;
let vad: SileroVad | null = null;
let asr: TransducerAsr | null = null;
let segmenter = new Segmenter();
const sound = new SoundDetector();
let mode: CaptureMode = 'patient';
let segmentMode: CaptureMode = 'patient';
let emit: ((e: SpeechEvent) => void) | null = null;
let audioPort: MessagePort | null = null;
let queue: Promise<void> = Promise.resolve();
let pendingSounds: SoundEvent[] = [];
let levelAcc = 0;
let levelN = 0;

async function embed(text: string): Promise<Float32Array | undefined> {
  if (!embedder || !text.trim()) return undefined;
  return embedder.embed(text);
}

function send(e: SpeechEvent) {
  emit?.(e);
}

async function onFrame(frame: Float32Array) {
  if (!vad) return;
  const prob = await vad.process(frame);
  levelAcc += rmsOf(frame);
  levelN++;
  if (levelN >= 16) {
    send({ type: 'level', rms: levelAcc / levelN, speaking: segmenter.speaking });
    levelAcc = 0;
    levelN = 0;
  }
  const s = sound.push(frame, prob);
  if (s.length) {
    pendingSounds.push(...s);
    send({ type: 'sound', sounds: s });
  }
  for (const ev of segmenter.push(frame, prob)) {
    if (ev.type === 'start') {
      segmentMode = mode;
      send({ type: 'speech-start', mode });
    } else if (ev.type === 'end') {
      await finishSegment(ev.samples, ev.durationMs, segmentMode);
    }
  }
}

async function finishSegment(samples: Float32Array, durationMs: number, m: CaptureMode) {
  const sounds = [...new Set([...pendingSounds, ...sound.pushSegment(samples)])];
  pendingSounds = [];
  if (m === 'caregiver') {
    // 介護者の発話は判断に使わないため、文字にしない
    send({ type: 'caregiver-speech', durationMs });
    return;
  }
  if (!asr) return;
  const r = await asr.transcribe(samples);
  send({ type: 'transcript', mode: m, text: r.text, confidence: r.confidence, durationMs, elapsedMs: r.elapsedMs, sounds });
}

const api = {
  /** 判断型AIの準備（モデルがなくても、語の一致で動く） */
  async init(content: ContentBundle, embeddings: { index: EmbeddingIndex; bytes: Uint8Array } | null, modelFiles: ModelFile[]): Promise<void> {
    models.setVerified(modelFiles);
    const vectors = embeddings ? loadVectors(embeddings.index, embeddings.bytes) : null;
    engine = new Engine(content, vectors, systemClock);
  },

  async modelsCached(group: ModelGroup): Promise<boolean> {
    try {
      return await models.isCached(group);
    } catch {
      return false;
    }
  },

  async modelSize(group: ModelGroup): Promise<number> {
    return (await models.group(group)).reduce((n, f) => n + f.size, 0);
  },

  async downloadModels(group: ModelGroup, onProgress: (p: DownloadProgress) => void): Promise<void> {
    await models.download(group, onProgress);
  },

  async loadEmbedder(): Promise<boolean> {
    if (embedder) return true;
    if (!(await models.isCached('embed'))) return false;
    const [m, tj, tc] = await models.group('embed');
    embedder = await RuriEmbedder.create(ort, {
      model: await models.bytes(m!),
      tokenizerJson: JSON.parse(await models.text(tj!)),
      tokenizerConfig: JSON.parse(await models.text(tc!)),
    });
    await embedder.embed('こんにちは'); // 準備運転
    return true;
  },

  async loadSpeech(): Promise<boolean> {
    if (vad && asr) return true;
    if (!(await models.isCached('speech'))) return false;
    const [v, enc, dec, join, tokens] = await models.group('speech');
    vad = await SileroVad.create(ort, await models.bytes(v!));
    asr = await TransducerAsr.create(ort, {
      encoder: await models.bytes(enc!),
      decoder: await models.bytes(dec!),
      joiner: await models.bytes(join!),
      tokens: await models.text(tokens!),
    });
    await asr.transcribe(new Float32Array(16000)); // 準備運転
    return true;
  },

  /** 性能の計測（P9-05）：渡した音声（16kHz）を区間検出と文字起こしに通し、時間を測る。結果は端末の外へ出さない */
  async benchSpeech(samples: Float32Array): Promise<{ text: string; vadMs: number; asrMs: number }> {
    if (!vad || !asr) throw new Error('音声認識の準備ができていません');
    vad.reset();
    let t0 = performance.now();
    for (let i = 0; i + VAD_WINDOW <= samples.length; i += VAD_WINDOW) await vad.process(samples.subarray(i, i + VAD_WINDOW));
    const vadMs = performance.now() - t0;
    vad.reset();
    t0 = performance.now();
    const r = await asr.transcribe(samples);
    return { text: r.text, vadMs, asrMs: performance.now() - t0 };
  },

  status() {
    return { engine: Boolean(engine), embedder: Boolean(embedder), speech: Boolean(vad && asr) };
  },

  /** 安全チェックだけを先に行う（選択より先に知らせる） */
  safety(text: string, opts: { soundEvents?: SoundEvent[]; nonverbal?: string[] }) {
    if (!engine) throw new Error('判断型AIの準備ができていません');
    return checkSafety(engine.index, text, opts);
  },

  async analyze(input: AnalyzeInput, ctx: PatientContext | null, memo: ConversationMemo) {
    if (!engine) throw new Error('判断型AIの準備ができていません');
    const t0 = performance.now();
    // 埋め込みは、言いかえ辞書でそろえた文で計算する（事前計算と同じ条件）
    const canonical = input.text ? applyUtteranceDict(engine.index, normalizeText(input.text)).canonical : '';
    const queryVector = canonical ? await embed(canonical) : undefined;
    const r = engine.analyze({ ...input, queryVector }, ctx, memo);
    return { ...r, elapsedMs: performance.now() - t0 };
  },

  async consult(input: ConsultInput) {
    if (!engine) throw new Error('判断型AIの準備ができていません');
    return engine.consult({ ...input, queryVector: await embed(input.text) });
  },

  rephrase(text: string) {
    if (!engine) throw new Error('判断型AIの準備ができていません');
    return engine.rephrase(text);
  },

  // ---- 音声 ----
  onEvents(cb: (e: SpeechEvent) => void) {
    emit = cb;
  },

  attachAudio(port: MessagePort, opts: { endSilenceMs: number }) {
    audioPort?.close();
    audioPort = port;
    segmenter = new Segmenter({ endSilenceMs: opts.endSilenceMs });
    sound.reset();
    vad?.reset();
    pendingSounds = [];
    port.onmessage = (e: MessageEvent<Float32Array>) => {
      const frame = e.data;
      if (!(frame instanceof Float32Array) || frame.length !== VAD_WINDOW) return;
      queue = queue.then(() => onFrame(frame)).catch((err: unknown) => send({ type: 'error', message: String(err) }));
    };
  },

  /** ボタンの押下・解除。区間の途中で状態が変わったら、そこで区切る */
  setMode(next: CaptureMode) {
    queue = queue.then(async () => {
      if (next !== mode && segmenter.speaking) {
        for (const ev of segmenter.flush()) if (ev.type === 'end') await finishSegment(ev.samples, ev.durationMs, segmentMode);
      }
      mode = next;
    });
    return queue;
  },

  /** ボタンを離したとき：今の区間をすぐに締める */
  flush() {
    queue = queue.then(async () => {
      for (const ev of segmenter.flush()) if (ev.type === 'end') await finishSegment(ev.samples, ev.durationMs, segmentMode);
    });
    return queue;
  },

  detachAudio() {
    audioPort?.close();
    audioPort = null;
    segmenter.reset();
  },
};

export type AiApi = typeof api;
Comlink.expose(api);
