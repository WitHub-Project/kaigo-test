import type { SoundEvent } from '@yorisoi/engine';

/** 話者の状態（P5-04）：ボタンなし＝患者、「話す」＝介護者、「アシスト」＝復唱、「相談」＝介護者の相談 */
export type CaptureMode = 'patient' | 'caregiver' | 'assist' | 'consult';

export interface ModelFile {
  id: string;
  path: string;
  size: number;
  sha256: string;
  license?: string;
}

export type ModelGroup = 'embed' | 'speech';

export const MODEL_GROUPS: Record<ModelGroup, string[]> = {
  embed: ['embed-model', 'embed-tokenizer', 'embed-tokenizer-config'],
  speech: ['vad', 'asr-encoder', 'asr-decoder', 'asr-joiner', 'asr-tokens'],
};

export interface DownloadProgress {
  group: ModelGroup;
  loaded: number;
  total: number;
  file?: string;
}

export type SpeechEvent =
  | { type: 'level'; rms: number; speaking: boolean }
  | { type: 'speech-start'; mode: CaptureMode }
  | { type: 'transcript'; mode: CaptureMode; text: string; confidence: number; durationMs: number; elapsedMs: number; sounds: SoundEvent[] }
  | { type: 'caregiver-speech'; durationMs: number }
  | { type: 'sound'; sounds: SoundEvent[] }
  | { type: 'error'; message: string };
