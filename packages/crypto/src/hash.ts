import { createSHA256 } from 'hash-wasm';
import { toHex } from './bytes';

export async function sha256Hex(data: Uint8Array): Promise<string> {
  return toHex(new Uint8Array(await crypto.subtle.digest('SHA-256', data as Uint8Array<ArrayBuffer>)));
}

/** ストリームを読みながら SHA-256 を計算する（大きなモデルの確認用） */
export async function sha256Stream(
  stream: ReadableStream<Uint8Array>,
  onChunk?: (chunk: Uint8Array) => void | Promise<void>,
): Promise<string> {
  const h = await createSHA256();
  h.init();
  const reader = stream.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    h.update(value);
    await onChunk?.(value);
  }
  return h.digest('hex');
}
