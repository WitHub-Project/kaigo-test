/**
 * 聞き取り（P5-01・F-12）：マイク → AudioWorklet（16kHz・512サンプル）→ AI の Worker。
 * 「聞き取り開始」を押したときだけ動かし、音声は保存しない。聞き取り中は画面を点けたままにする
 */
import { ai, Comlink } from './client';
import type { CaptureMode, SpeechEvent } from './types';

export interface ListenOptions {
  deviceId?: string;
  /** マイクの音の処理（設定 P13-03）。既定は call */
  processing?: 'call' | 'natural';
  endSilenceMs: number;
  onEvent: (e: SpeechEvent) => void;
  /** 画面が隠れた・マイクが止まったなど、聞き取りが止まったとき */
  onStopped: (reason: 'hidden' | 'ended' | 'error', message?: string) => void;
}

export class Listener {
  private ctx: AudioContext | null = null;
  private stream: MediaStream | null = null;
  private node: AudioWorkletNode | null = null;
  private wakeLock: WakeLockSentinel | null = null;
  private opts: ListenOptions | null = null;
  private readonly onVisibility = () => void this.handleVisibility();

  get active(): boolean {
    return this.ctx !== null;
  }

  async start(opts: ListenOptions): Promise<void> {
    this.opts = opts;
    const api = ai();
    await api.onEvents(Comlink.proxy(opts.onEvent));
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        deviceId: opts.deviceId ? { exact: opts.deviceId } : undefined,
        channelCount: 1,
        // 雑音抑制は通話向けで、離れた小さい声の子音まで削ることがある。natural では切る（自動音量は残す）
        echoCancellation: opts.processing !== 'natural',
        noiseSuppression: opts.processing !== 'natural',
        autoGainControl: true,
      },
    });
    let source: MediaStreamAudioSourceNode;
    try {
      this.ctx = new AudioContext({ sampleRate: 16000, latencyHint: 'interactive' });
      source = this.ctx.createMediaStreamSource(this.stream);
    } catch {
      // Firefox などは、マイクと違う周波数の AudioContext をつなげない。Worklet で変換する
      await this.ctx?.close();
      this.ctx = new AudioContext({ latencyHint: 'interactive' });
      source = this.ctx.createMediaStreamSource(this.stream);
    }
    await this.ctx.audioWorklet.addModule(`${import.meta.env.BASE_URL}worklets/capture.js`);
    this.node = new AudioWorkletNode(this.ctx, 'yorisoi-capture', { numberOfInputs: 1, numberOfOutputs: 1, channelCount: 1 });
    const ch = new MessageChannel();
    this.node.port.postMessage({ port: ch.port1 }, [ch.port1]);
    await api.attachAudio(Comlink.transfer(ch.port2, [ch.port2]), { endSilenceMs: opts.endSilenceMs });
    const mute = this.ctx.createGain();
    mute.gain.value = 0;
    source.connect(this.node).connect(mute).connect(this.ctx.destination);
    await this.ctx.resume();
    for (const t of this.stream.getAudioTracks()) t.addEventListener('ended', () => this.stoppedBy('ended'));
    document.addEventListener('visibilitychange', this.onVisibility);
    await this.acquireWakeLock();
  }

  async setMode(mode: CaptureMode): Promise<void> {
    await ai().setMode(mode);
  }

  async flush(): Promise<void> {
    await ai().flush();
  }

  private async acquireWakeLock() {
    try {
      this.wakeLock = (await navigator.wakeLock?.request('screen')) ?? null;
    } catch {
      this.wakeLock = null;
    }
  }

  private async handleVisibility() {
    if (!this.active) return;
    if (document.visibilityState === 'visible') {
      await this.acquireWakeLock();
      // 画面が隠れている間にマイクが止まったら知らせる（特に iPhone・iPad）
      const live = this.stream?.getAudioTracks().some((t) => t.readyState === 'live' && !t.muted);
      if (!live || this.ctx?.state !== 'running') this.stoppedBy('hidden');
    }
  }

  private stoppedBy(reason: 'hidden' | 'ended' | 'error', message?: string) {
    const cb = this.opts?.onStopped;
    void this.stop();
    cb?.(reason, message);
  }

  async stop(): Promise<void> {
    document.removeEventListener('visibilitychange', this.onVisibility);
    this.node?.port.postMessage('stop');
    this.node?.disconnect();
    for (const t of this.stream?.getTracks() ?? []) t.stop();
    await this.ctx?.close().catch(() => undefined);
    this.ctx = null;
    this.node = null;
    this.stream = null;
    await this.wakeLock?.release().catch(() => undefined);
    this.wakeLock = null;
    await ai().detachAudio();
  }
}

/** 停止を振動と表示で知らせる（F-12） */
export function alertStopped(): void {
  navigator.vibrate?.([200, 100, 200]);
}
