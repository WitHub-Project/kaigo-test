import { describe, expect, it } from 'vitest';
import { Segmenter, VAD_WINDOW, type SegmentEvent } from '../src/vad';

const win = () => new Float32Array(VAD_WINDOW);
function run(seg: Segmenter, probs: number[]): SegmentEvent[] {
  return probs.flatMap((p) => seg.push(win(), p));
}

describe('Segmenter', () => {
  it('話し声の後に800msの無音で区間を締める', () => {
    const seg = new Segmenter({ endSilenceMs: 800, preRollMs: 96 });
    const ev = run(seg, [0.1, 0.1, 0.1, 0.1, ...Array(30).fill(0.9), ...Array(25).fill(0.05)]);
    expect(ev.map((e) => e.type)).toEqual(['start', 'end']);
    const end = ev[1] as Extract<SegmentEvent, { type: 'end' }>;
    // 前置き3窓＋話し声30窓＋無音25窓
    expect(end.samples.length).toBe((3 + 30 + 25) * VAD_WINDOW);
  });
  it('短すぎる音は捨てる', () => {
    const seg = new Segmenter({ minSpeechMs: 250 });
    const ev = run(seg, [0.9, 0.9, ...Array(30).fill(0)]);
    expect(ev.map((e) => e.type)).toEqual(['start', 'discard']);
  });
  it('途中の短い無音では切らない', () => {
    const seg = new Segmenter({ endSilenceMs: 800 });
    const ev = run(seg, [...Array(10).fill(0.9), ...Array(10).fill(0.1), ...Array(10).fill(0.9)]);
    expect(ev.map((e) => e.type)).toEqual(['start']);
    expect(seg.flush().map((e) => e.type)).toEqual(['end']);
  });
  it('最大の長さで区切る', () => {
    const seg = new Segmenter({ maxSpeechMs: 1000 });
    const ev = run(seg, Array(40).fill(0.9));
    expect(ev.filter((e) => e.type === 'end').length).toBe(1);
  });
});
