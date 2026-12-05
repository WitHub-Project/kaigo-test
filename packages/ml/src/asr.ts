/**
 * 端末内の音声認識（ADR-0003）：ReazonSpeech k2 v2（Zipformer transducer）を onnxruntime-web で動かす。
 * 特徴量は kaldi 互換の fbank、探索は greedy（1フレーム最大1記号）。
 */
import { Fbank } from './fbank';
import { toBytes, type InferenceSession, type ModelSource, type Ort } from './ort-types';

export interface AsrResult {
  text: string;
  /** 0〜1。出力した文字の事後確率の平均（文字がないときは 0） */
  confidence: number;
  /** 処理時間（ms） */
  elapsedMs: number;
  /** 音声の長さ（秒） */
  durationSec: number;
}

export interface TransducerModels {
  encoder: ModelSource;
  decoder: ModelSource;
  joiner: ModelSource;
  tokens: string;
}

export class TransducerAsr {
  private encoder!: InferenceSession;
  private decoder!: InferenceSession;
  private joiner!: InferenceSession;
  private vocab: string[] = [];
  private readonly blankId = 0;
  private readonly contextSize = 2;
  private readonly fbank = new Fbank();
  /** 前後に足す無音（秒） */
  padSec = 0.3;
  private constructor(private readonly ort: Ort) {}

  static async create(ort: Ort, models: TransducerModels): Promise<TransducerAsr> {
    const asr = new TransducerAsr(ort);
    const opts = { executionProviders: ['wasm'], graphOptimizationLevel: 'all' as const };
    asr.encoder = await ort.InferenceSession.create(toBytes(models.encoder), opts);
    asr.decoder = await ort.InferenceSession.create(toBytes(models.decoder), opts);
    asr.joiner = await ort.InferenceSession.create(toBytes(models.joiner), opts);
    for (const line of models.tokens.split(/\r?\n/)) {
      const m = line.match(/^(.*)\s(\d+)$/u);
      if (m) asr.vocab[Number(m[2])] = m[1] ?? '';
    }
    return asr;
  }

  private async runDecoder(context: number[]): Promise<Float32Array> {
    const y = new this.ort.Tensor('int64', BigInt64Array.from(context.map(BigInt)), [1, this.contextSize]);
    const out = await this.decoder.run({ y });
    return out.decoder_out!.data as Float32Array;
  }

  /** 音声（[-1,1]、16kHz、モノラル）を文字にする */
  async transcribe(samples: Float32Array): Promise<AsrResult> {
    const t0 = performance.now();
    const durationSec = samples.length / 16000;
    // 前後に無音を足し、最初と最後の文字を取りこぼしにくくする
    const pad = Math.round(16000 * this.padSec);
    const padded = new Float32Array(samples.length + pad * 2);
    padded.set(samples, pad);
    const { data, frames } = this.fbank.compute(padded);
    if (frames < 20) return { text: '', confidence: 0, elapsedMs: performance.now() - t0, durationSec };

    const x = new this.ort.Tensor('float32', data, [1, frames, 80]);
    const xLens = new this.ort.Tensor('int64', BigInt64Array.from([BigInt(frames)]), [1]);
    const enc = await this.encoder.run({ x, x_lens: xLens });
    const encOut = enc.encoder_out!;
    const T = Number((enc.encoder_out_lens!.data as BigInt64Array)[0]);
    const D = encOut.dims[2] ?? 512;
    const encData = encOut.data as Float32Array;

    const hyp: number[] = new Array<number>(this.contextSize).fill(this.blankId);
    let decOut = await this.runDecoder(hyp.slice(-this.contextSize));
    const probs: number[] = [];
    for (let t = 0; t < T; t++) {
      const frame = new this.ort.Tensor('float32', encData.subarray(t * D, (t + 1) * D), [1, D]);
      const dec = new this.ort.Tensor('float32', decOut, [1, D]);
      const j = await this.joiner.run({ encoder_out: frame, decoder_out: dec });
      const logits = j.logit!.data as Float32Array;
      let best = 0;
      let bestV = -Infinity;
      for (let k = 0; k < logits.length; k++) {
        if (logits[k]! > bestV) {
          bestV = logits[k]!;
          best = k;
        }
      }
      if (best !== this.blankId && this.vocab[best] !== '<unk>') {
        let sum = 0;
        for (let k = 0; k < logits.length; k++) sum += Math.exp(logits[k]! - bestV);
        probs.push(1 / sum);
        hyp.push(best);
        decOut = await this.runDecoder(hyp.slice(-this.contextSize));
      }
    }
    const text = hyp
      .slice(this.contextSize)
      .map((id) => this.vocab[id] ?? '')
      .join('')
      .replace(/▁/g, '')
      .trim();
    const confidence = probs.length ? probs.reduce((a, b) => a + b, 0) / probs.length : 0;
    return { text, confidence, elapsedMs: performance.now() - t0, durationSec };
  }

  release(): void {
    void this.encoder?.release();
    void this.decoder?.release();
    void this.joiner?.release();
  }
}
