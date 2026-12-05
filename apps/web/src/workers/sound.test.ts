import { describe, expect, it } from 'vitest';
import { SoundDetector } from './sound';

/** RMS が dBFS の値になる正弦波の1窓（512サンプル） */
function tone(dbfs: number, freq = 220): Float32Array {
  const amp = Math.sqrt(2) * 10 ** (dbfs / 20);
  return Float32Array.from({ length: 512 }, (_, i) => amp * Math.sin((2 * Math.PI * freq * i) / 16000));
}
const silence = () => new Float32Array(512);

function run(d: SoundDetector, frames: [Float32Array, number][]): string[] {
  return frames.flatMap(([f, p]) => d.push(f, p));
}

describe('SoundDetector', () => {
  it('無音のあとのふつうの話し声では、物音も悲鳴も出さない', () => {
    const d = new SoundDetector();
    const frames: [Float32Array, number][] = [];
    for (let k = 0; k < 6; k++) {
      for (let i = 0; i < 30; i++) frames.push([silence(), 0.02]);
      // 話し始めは発話区間検出が遅れる（確率が低い）
      frames.push([tone(-16), 0.1], [tone(-15), 0.2]);
      for (let i = 0; i < 60; i++) frames.push([tone(-15 + (i % 5)), 0.95]);
    }
    expect(run(d, frames)).toEqual([]);
  });

  it('短く大きな物音（話し声でない）は loud・door', () => {
    const d = new SoundDetector();
    const frames: [Float32Array, number][] = [];
    for (let i = 0; i < 40; i++) frames.push([tone(-55), 0.02]);
    frames.push([tone(-2), 0.05], [tone(-8), 0.05], [tone(-30), 0.05], [tone(-55), 0.02]);
    expect(run(d, frames)).toEqual(['loud', 'door']);
  });

  it('ふだんの話し声よりずっと大きな声が続くと scream', () => {
    const d = new SoundDetector();
    const frames: [Float32Array, number][] = [];
    for (let i = 0; i < 80; i++) frames.push([tone(-28), 0.9]);
    for (let i = 0; i < 12; i++) frames.push([tone(-8), 0.95]);
    expect(run(d, frames)).toContain('scream');
  });

  it('話し声の大きさを覚える前でも、ごく大きな声が続けば scream', () => {
    const d = new SoundDetector();
    const frames: [Float32Array, number][] = [];
    for (let i = 0; i < 12; i++) frames.push([tone(-6), 0.95]);
    expect(run(d, frames)).toContain('scream');
  });
});
