/**
 * kaldi 互換の log-mel フィルタバンク（音声認識の特徴量）
 * icefall / sherpa-onnx の既定に合わせる：
 *   16kHz、窓25ms・シフト10ms、povey窓、プリエンファシス0.97、DC除去、snip_edges=false、
 *   FFT 512点、メル80本（20Hz〜7600Hz）、ディザなし、入力は [-1, 1] の浮動小数
 */

export interface FbankOptions {
  sampleRate: number;
  numBins: number;
  frameLengthMs: number;
  frameShiftMs: number;
  lowFreq: number;
  /** 負の値はナイキスト周波数からの差 */
  highFreq: number;
  preemph: number;
}

export const DEFAULT_FBANK: FbankOptions = {
  sampleRate: 16000,
  numBins: 80,
  frameLengthMs: 25,
  frameShiftMs: 10,
  lowFreq: 20,
  highFreq: -400,
  preemph: 0.97,
};

const melScale = (f: number) => 1127 * Math.log(1 + f / 700);

function nextPow2(n: number): number {
  let p = 1;
  while (p < n) p <<= 1;
  return p;
}

/** 実数入力の FFT（長さは2のべき）。パワースペクトル（0..n/2）を返す */
class PowerSpectrum {
  private readonly n: number;
  private readonly cos: Float64Array;
  private readonly sin: Float64Array;
  private readonly rev: Uint32Array;
  private readonly re: Float64Array;
  private readonly im: Float64Array;

  constructor(n: number) {
    this.n = n;
    this.cos = new Float64Array(n / 2);
    this.sin = new Float64Array(n / 2);
    for (let i = 0; i < n / 2; i++) {
      this.cos[i] = Math.cos((-2 * Math.PI * i) / n);
      this.sin[i] = Math.sin((-2 * Math.PI * i) / n);
    }
    this.rev = new Uint32Array(n);
    const bits = Math.log2(n);
    for (let i = 0; i < n; i++) {
      let r = 0;
      for (let b = 0; b < bits; b++) r |= ((i >> b) & 1) << (bits - 1 - b);
      this.rev[i] = r;
    }
    this.re = new Float64Array(n);
    this.im = new Float64Array(n);
  }

  compute(input: Float64Array, out: Float64Array): void {
    const { n, re, im, rev } = this;
    for (let i = 0; i < n; i++) {
      re[rev[i]!] = input[i]!;
      im[rev[i]!] = 0;
    }
    for (let size = 2; size <= n; size <<= 1) {
      const half = size >> 1;
      const step = n / size;
      for (let start = 0; start < n; start += size) {
        for (let k = 0; k < half; k++) {
          const wr = this.cos[k * step]!;
          const wi = this.sin[k * step]!;
          const a = start + k;
          const b = a + half;
          const tr = re[b]! * wr - im[b]! * wi;
          const ti = re[b]! * wi + im[b]! * wr;
          re[b] = re[a]! - tr;
          im[b] = im[a]! - ti;
          re[a] = re[a]! + tr;
          im[a] = im[a]! + ti;
        }
      }
    }
    for (let i = 0; i <= n / 2; i++) out[i] = re[i]! * re[i]! + im[i]! * im[i]!;
  }
}

export class Fbank {
  readonly opts: FbankOptions;
  readonly frameLength: number;
  readonly frameShift: number;
  private readonly fftSize: number;
  private readonly window: Float64Array;
  /** [bin][fftBin] の重み（疎にせずそのまま持つ：80×256） */
  private readonly melWeights: Float64Array[];
  private readonly power: PowerSpectrum;

  constructor(opts: Partial<FbankOptions> = {}) {
    this.opts = { ...DEFAULT_FBANK, ...opts };
    const { sampleRate, numBins, lowFreq } = this.opts;
    this.frameLength = Math.round((sampleRate * this.opts.frameLengthMs) / 1000);
    this.frameShift = Math.round((sampleRate * this.opts.frameShiftMs) / 1000);
    this.fftSize = nextPow2(this.frameLength);
    this.window = new Float64Array(this.frameLength);
    for (let i = 0; i < this.frameLength; i++) {
      this.window[i] = Math.pow(0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (this.frameLength - 1)), 0.85);
    }
    const nyquist = sampleRate / 2;
    const highFreq = this.opts.highFreq <= 0 ? nyquist + this.opts.highFreq : this.opts.highFreq;
    const numFftBins = this.fftSize / 2;
    const binWidth = sampleRate / this.fftSize;
    const melLow = melScale(lowFreq);
    const melHigh = melScale(highFreq);
    const delta = (melHigh - melLow) / (numBins + 1);
    this.melWeights = [];
    for (let b = 0; b < numBins; b++) {
      const left = melLow + b * delta;
      const center = melLow + (b + 1) * delta;
      const right = melLow + (b + 2) * delta;
      const w = new Float64Array(numFftBins);
      for (let i = 0; i < numFftBins; i++) {
        const mel = melScale(binWidth * i);
        if (mel > left && mel < right) {
          w[i] = mel <= center ? (mel - left) / (center - left) : (right - mel) / (right - center);
        }
      }
      this.melWeights.push(w);
    }
    this.power = new PowerSpectrum(this.fftSize);
  }

  /** snip_edges=false のときのフレーム数 */
  numFrames(numSamples: number): number {
    return Math.floor((numSamples + this.frameShift / 2) / this.frameShift);
  }

  /** 音声（[-1,1]、16kHz）→ [frames × numBins] の特徴量 */
  compute(samples: Float32Array): { data: Float32Array; frames: number } {
    const { frameLength, frameShift, fftSize } = this;
    const numBins = this.opts.numBins;
    const frames = this.numFrames(samples.length);
    const data = new Float32Array(frames * numBins);
    const buf = new Float64Array(fftSize);
    const spec = new Float64Array(fftSize / 2 + 1);
    const n = samples.length;
    const eps = 1.1920928955078125e-7;
    for (let f = 0; f < frames; f++) {
      // snip_edges=false：フレームの中心をシフトの中央に置き、端は反射で埋める
      const start = f * frameShift + Math.floor(frameShift / 2) - Math.floor(frameLength / 2);
      let mean = 0;
      for (let i = 0; i < frameLength; i++) {
        let idx = start + i;
        while (idx < 0 || idx >= n) {
          if (idx < 0) idx = -idx - 1;
          else idx = 2 * n - 1 - idx;
        }
        buf[i] = samples[idx]!;
        mean += buf[i]!;
      }
      mean /= frameLength;
      for (let i = 0; i < frameLength; i++) buf[i] = buf[i]! - mean;
      for (let i = frameLength - 1; i > 0; i--) buf[i] = buf[i]! - this.opts.preemph * buf[i - 1]!;
      buf[0] = buf[0]! - this.opts.preemph * buf[0]!;
      for (let i = 0; i < frameLength; i++) buf[i] = buf[i]! * this.window[i]!;
      for (let i = frameLength; i < fftSize; i++) buf[i] = 0;
      this.power.compute(buf, spec);
      for (let b = 0; b < numBins; b++) {
        const w = this.melWeights[b]!;
        let e = 0;
        for (let i = 0; i < w.length; i++) {
          const wi = w[i]!;
          if (wi !== 0) e += wi * spec[i]!;
        }
        data[f * numBins + b] = Math.log(Math.max(e, eps));
      }
    }
    return { data, frames };
  }
}
