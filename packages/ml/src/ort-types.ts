import type * as OrtNs from 'onnxruntime-web';

/** onnxruntime-web のモジュール（ブラウザでは 'onnxruntime-web/wasm'、Node では 'onnxruntime-web' を渡す） */
export type Ort = typeof OrtNs;
export type InferenceSession = OrtNs.InferenceSession;
export type Tensor = OrtNs.Tensor;
export type ModelSource = Uint8Array | ArrayBuffer;

export function toBytes(src: ModelSource): Uint8Array {
  return src instanceof Uint8Array ? src : new Uint8Array(src);
}
