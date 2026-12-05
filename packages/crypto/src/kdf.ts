/**
 * PIN・パスフレーズからの鍵の導出：Argon2id（hash-wasm）→ HKDF。
 * Argon2id が使えない環境（WASM 不可）では PBKDF2-SHA256 を使う。
 */
import { argon2id } from 'hash-wasm';
import { utf8 } from './bytes';

export type KdfParams =
  | { alg: 'argon2id'; memoryKiB: number; iterations: number; parallelism: number; salt: string }
  | { alg: 'pbkdf2'; iterations: number; salt: string };

/** ADR-0002：m=64MiB・t=3・p=1 から始める */
export const DEFAULT_ARGON2 = { memoryKiB: 65536, iterations: 3, parallelism: 1 } as const;
export const DEFAULT_PBKDF2_ITERATIONS = 600_000;

/** 鍵の材料（32バイト）を導出する */
export async function deriveSecret(secret: string, params: KdfParams, saltBytes: Uint8Array): Promise<Uint8Array<ArrayBuffer>> {
  const password = secret.normalize('NFKC');
  if (params.alg === 'argon2id') {
    const out = await argon2id({
      password,
      salt: saltBytes,
      parallelism: params.parallelism,
      iterations: params.iterations,
      memorySize: params.memoryKiB,
      hashLength: 32,
      outputType: 'binary',
    });
    return new Uint8Array(out);
  }
  const base = await crypto.subtle.importKey('raw', utf8(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: saltBytes as Uint8Array<ArrayBuffer>, iterations: params.iterations },
    base,
    256,
  );
  return new Uint8Array(bits);
}

/** HKDF で用途ごとの鍵にする（info で用途を分ける） */
export async function hkdfKey(
  material: Uint8Array,
  info: string,
  algorithm: 'AES-KW' | 'AES-GCM',
  usages: KeyUsage[],
): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey('raw', material as Uint8Array<ArrayBuffer>, 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(32), info: utf8(info) },
    base,
    { name: algorithm, length: 256 },
    false,
    usages,
  );
}
