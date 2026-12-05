/**
 * 鍵の階層（ADR-0002）
 *   DEK：データ鍵（AES-GCM-256）。端末に1つ
 *   UKEK：利用者鍵（AES-KW-256）＝ HKDF(Argon2id(PIN))
 *   DWK：端末ラップ鍵（AES-GCM-256、取り出し不可）。CryptoKey のまま IndexedDB に置く
 *   保存の形：seal(DWK, wrapKey(DEK, UKEK))
 */
import { open, seal } from './aead';
import { fromBase64, randomBytes, toBase64 } from './bytes';
import { DEFAULT_ARGON2, deriveSecret, hkdfKey, type KdfParams } from './kdf';

export interface WrappedKey {
  /** KDF のパラメータ（ソルトは base64） */
  kdf: KdfParams;
  /** seal(DWK, wrapKey(DEK, UKEK)) の base64 */
  wrapped: string;
}

const AAD = (userId: string) => `yorisoi:dek:${userId}`;

export async function generateDeviceWrapKey(): Promise<CryptoKey> {
  return crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

export function newKdfParams(alg: 'argon2id' | 'pbkdf2' = 'argon2id'): KdfParams {
  const salt = toBase64(randomBytes(16));
  return alg === 'argon2id' ? { alg, ...DEFAULT_ARGON2, salt } : { alg, iterations: 600_000, salt };
}

async function userKek(pin: string, kdf: KdfParams): Promise<CryptoKey> {
  const material = await deriveSecret(pin, kdf, fromBase64(kdf.salt));
  return hkdfKey(material, 'yorisoi:ukek:v1', 'AES-KW', ['wrapKey', 'unwrapKey']);
}

/** 新しい DEK を作る（ラップのため一時的に取り出し可能） */
export async function generateDek(): Promise<CryptoKey> {
  return crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
}

/** DEK を利用者の PIN と端末ラップ鍵で包む */
export async function wrapDek(
  dek: CryptoKey,
  pin: string,
  dwk: CryptoKey,
  userId: string,
  kdf: KdfParams = newKdfParams(),
): Promise<WrappedKey> {
  const kek = await userKek(pin, kdf);
  const inner = new Uint8Array(await crypto.subtle.wrapKey('raw', dek, kek, 'AES-KW'));
  const outer = await seal(dwk, inner, AAD(userId));
  return { kdf, wrapped: toBase64(outer) };
}

/**
 * PIN で DEK を取り出す。PIN が違えば DecryptError か OperationError になる。
 * extractable=true は PIN の変更・利用者の追加でラップし直すときだけ使う
 */
export async function unwrapDek(
  w: WrappedKey,
  pin: string,
  dwk: CryptoKey,
  userId: string,
  extractable = false,
): Promise<CryptoKey> {
  const inner = await open(dwk, fromBase64(w.wrapped), AAD(userId));
  const kek = await userKek(pin, w.kdf);
  return crypto.subtle.unwrapKey('raw', inner, kek, 'AES-KW', { name: 'AES-GCM', length: 256 }, extractable, [
    'encrypt',
    'decrypt',
  ]);
}
