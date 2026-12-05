/** AI の Worker への入口（Comlink） */
import * as Comlink from 'comlink';
import type { AiApi } from '../workers/ai.worker';

let worker: Worker | null = null;
let remote: Comlink.Remote<AiApi> | null = null;

export function ai(): Comlink.Remote<AiApi> {
  if (!remote) {
    worker = new Worker(new URL('../workers/ai.worker.ts', import.meta.url), { type: 'module', name: 'yorisoi-ai' });
    remote = Comlink.wrap<AiApi>(worker);
  }
  return remote;
}

export { Comlink };
