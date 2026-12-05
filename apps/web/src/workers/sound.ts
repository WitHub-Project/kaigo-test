/**
 * 音の出来事の検知（P5-09）：大きな物音（ドアの開閉などの手がかりを含む）、悲鳴らしい声、声量の急な上昇が続く（激しい興奮）。
 * 見逃しを防ぐ側に寄せつつ、ふつうの話し声では鳴らないようにする：
 * - 物音：背景より大きく、急に立ち上がり、短く（約250ms以内）減衰する、話し声でない音
 * - 悲鳴：その場のふだんの話し声より 12dB 以上大きい声が 300ms 以上続く
 */
import type { SoundEvent } from '@yorisoi/engine';

const dB = (rms: number) => 20 * Math.log10(Math.max(rms, 1e-6));
/** 室内のマイクの雑音の下限（デジタルの無音で基準が下がり過ぎないように） */
const NOISE_FLOOR = -60;
/** 話し声の大きさが分かるまでの仮の値 */
const DEFAULT_SPEECH = -22;
/** 話し声の大きさを覚えるのに必要な窓の数（約1.6秒） */
const CALIBRATE_FRAMES = 50;

interface Impact {
  frames: number;
  peakLevel: number;
  peak: number;
  maxProb: number;
}

export class SoundDetector {
  private baseline = -50;
  private prev = -120;
  private impact: Impact | null = null;
  private speechLevel = DEFAULT_SPEECH;
  private speechFrames = 0;
  private screamRun = 0;
  private speechLevels: number[] = [];
  private agitationRun = 0;

  /** 1窓（32ms）ごと */
  push(frame: Float32Array, speechProb: number): SoundEvent[] {
    let s = 0;
    let peak = 0;
    for (let i = 0; i < frame.length; i++) {
      s += frame[i]! * frame[i]!;
      peak = Math.max(peak, Math.abs(frame[i]!));
    }
    const level = dB(Math.sqrt(s / frame.length));
    const events: SoundEvent[] = [];

    // 物音：立ち上がりを見つけたら、短く減衰するかを数窓だけ見届ける
    if (this.impact) {
      const im = this.impact;
      im.frames++;
      im.maxProb = Math.max(im.maxProb, speechProb);
      if (level > im.peakLevel) {
        im.peakLevel = level;
        im.peak = Math.max(im.peak, peak);
      }
      if (level < im.peakLevel - 12) {
        if (im.maxProb < 0.5) {
          events.push('loud');
          if (im.peak > 0.5) events.push('door');
        }
        this.impact = null;
      } else if (im.frames > 8) {
        this.impact = null; // 長く続く音は、話し声や環境の音とみなす
      }
    } else if (level - Math.max(this.baseline, NOISE_FLOOR) > 25 && level > -25 && level - this.prev > 15) {
      this.impact = { frames: 0, peakLevel: level, peak, maxProb: speechProb };
    }

    // 悲鳴：ふだんの話し声より大きく高い声が続く
    if (speechProb > 0.5) {
      const typical = this.speechFrames >= CALIBRATE_FRAMES ? this.speechLevel : DEFAULT_SPEECH;
      if (level > Math.max(typical + 12, -16)) this.screamRun++;
      else this.screamRun = 0;
      if (this.screamRun === 10) events.push('scream');
      if (this.screamRun === 0) {
        this.speechLevel = this.speechFrames === 0 ? level : this.speechLevel * 0.98 + level * 0.02;
        this.speechFrames++;
      }
    } else {
      this.screamRun = 0;
    }

    // 背景の音の大きさは、話し声のないときだけゆっくり追う
    if (speechProb < 0.3) this.baseline = Math.max(NOISE_FLOOR, this.baseline * 0.98 + level * 0.02);
    this.prev = level;
    return events;
  }

  /** 発話区間ごとの声の大きさで、声量の急な上昇が続くかを見る */
  pushSegment(samples: Float32Array): SoundEvent[] {
    let s = 0;
    for (let i = 0; i < samples.length; i++) s += samples[i]! * samples[i]!;
    const level = dB(Math.sqrt(s / Math.max(1, samples.length)));
    const typical = this.speechLevels.length
      ? [...this.speechLevels].sort((a, b) => a - b)[Math.floor(this.speechLevels.length / 2)]!
      : level;
    this.speechLevels.push(level);
    if (this.speechLevels.length > 20) this.speechLevels.shift();
    if (this.speechLevels.length >= 3 && level - typical > 10) this.agitationRun++;
    else this.agitationRun = 0;
    return this.agitationRun >= 2 ? ['agitation'] : [];
  }

  reset(): void {
    this.impact = null;
    this.screamRun = 0;
    this.agitationRun = 0;
  }
}

export function rmsOf(frame: Float32Array): number {
  let s = 0;
  for (let i = 0; i < frame.length; i++) s += frame[i]! * frame[i]!;
  return Math.sqrt(s / frame.length);
}
