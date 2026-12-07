/**
 * 認識の前に区間の音を整える（P13-02、試したが採用していない。bench:pipeline の比較にだけ使う）：低い雑音（空調・机の振動など）を落とし、声の大きさをそろえる。
 * 遠くの小さい声でも、近くの大きな声でも、音声認識に同じくらいの大きさで渡す。
 * 決定的な計算だけで作る（乱数・時刻を使わない）
 */

export interface PrepareOptions {
  /** この周波数より下を弱める（Hz） */
  highPassHz: number;
  /** 声の部分の大きさの目標（dBFS） */
  targetDb: number;
  /** 上げる量の上限（dB）。雑音だけを大きくし過ぎない */
  maxGainDb: number;
  /** 下げる量の上限（dB） */
  maxCutDb: number;
  /** 振幅の上限 */
  peakLimit: number;
}

export const DEFAULT_PREPARE: PrepareOptions = {
  highPassHz: 80,
  targetDb: -20,
  maxGainDb: 30,
  maxCutDb: 10,
  peakLimit: 0.95,
};

const FRAME = 512;

/** 2次の高域通過（バターワース）。サンプリング周波数は16kHz */
function highPass(x: Float32Array, hz: number): Float32Array {
  const w = (2 * Math.PI * hz) / 16000;
  const cos = Math.cos(w);
  const alpha = Math.sin(w) / Math.SQRT2;
  const a0 = 1 + alpha;
  const b0 = (1 + cos) / 2 / a0;
  const b1 = -(1 + cos) / a0;
  const b2 = b0;
  const a1 = (-2 * cos) / a0;
  const a2 = (1 - alpha) / a0;
  const y = new Float32Array(x.length);
  let x1 = 0;
  let x2 = 0;
  let y1 = 0;
  let y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const v = x[i]!;
    const o = b0 * v + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1;
    x1 = v;
    y2 = y1;
    y1 = o;
    y[i] = o;
  }
  return y;
}

/** 声の部分の大きさ（dBFS）：32ms ごとの大きさのうち、大きい方から2割の位置の値（間の無音で薄まらないように） */
export function voiceLevelDb(x: Float32Array): number {
  const levels: number[] = [];
  for (let i = 0; i + FRAME <= x.length; i += FRAME) {
    let s = 0;
    for (let j = i; j < i + FRAME; j++) s += x[j]! * x[j]!;
    levels.push(Math.sqrt(s / FRAME));
  }
  if (!levels.length) return -120;
  levels.sort((a, b) => b - a);
  const v = levels[Math.floor(levels.length * 0.2)]!;
  return 20 * Math.log10(Math.max(v, 1e-6));
}

/** 区間の音（16kHz・[-1,1]）を、認識に渡す形に整える。元の配列は変えない */
export function prepareForAsr(samples: Float32Array, opts: Partial<PrepareOptions> = {}): Float32Array {
  const o = { ...DEFAULT_PREPARE, ...opts };
  const y = highPass(samples, o.highPassHz);
  const g = Math.min(o.maxGainDb, Math.max(-o.maxCutDb, o.targetDb - voiceLevelDb(y)));
  let k = 10 ** (g / 20);
  let peak = 0;
  for (let i = 0; i < y.length; i++) peak = Math.max(peak, Math.abs(y[i]!));
  if (peak * k > o.peakLimit) k = o.peakLimit / Math.max(peak, 1e-9);
  for (let i = 0; i < y.length; i++) y[i] = y[i]! * k;
  return y;
}
