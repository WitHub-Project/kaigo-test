/**
 * AES-GCM-256 の封筒（IV 96ビット、AAD 付き）
 * 形式：[版 1バイト][IV 12バイト][暗号文＋タグ]
 */
import { concat, randomBytes, utf8 } from './bytes';

export const ENVELOPE_VERSION = 1;
const IV_LEN = 12;

export async function generateDataKey(extractable = false): Promise<CryptoKey> {
  return crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, extractable, ['encrypt', 'decrypt']);
}

export async function seal(key: CryptoKey, plaintext: Uint8Array, aad: string | Uint8Array): Promise<Uint8Array<ArrayBuffer>> {
  const iv = randomBytes(IV_LEN);
  const ct = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: typeof aad === 'string' ? utf8(aad) : aad as Uint8Array<ArrayBuffer> },
    key,
    plaintext as Uint8Array<ArrayBuffer>,
  );
  return concat(Uint8Array.of(ENVELOPE_VERSION), iv, new Uint8Array(ct));
}

export class DecryptError extends Error {
  constructor(message = '復号できませんでした（鍵が違うか、データが壊れています）') {
    super(message);
    this.name = 'DecryptError';
  }
}

export async function open(key: CryptoKey, envelope: Uint8Array, aad: string | Uint8Array): Promise<Uint8Array<ArrayBuffer>> {
  if (envelope.length < 1 + IV_LEN + 16 || envelope[0] !== ENVELOPE_VERSION) throw new DecryptError('形式が違います');
  try {
    const pt = await crypto.subtle.decrypt(
      {
        name: 'AES-GCM',
        iv: envelope.subarray(1, 1 + IV_LEN) as Uint8Array<ArrayBuffer>,
        additionalData: typeof aad === 'string' ? utf8(aad) : aad as Uint8Array<ArrayBuffer>,
      },
      key,
      envelope.subarray(1 + IV_LEN) as Uint8Array<ArrayBuffer>,
    );
    return new Uint8Array(pt);
  } catch {
    throw new DecryptError();
  }
}

/** JSON にできる値を封筒にする */
export async function sealJson(key: CryptoKey, value: unknown, aad: string): Promise<Uint8Array<ArrayBuffer>> {
  return seal(key, utf8(JSON.stringify(value)), aad);
}

export async function openJson<T>(key: CryptoKey, envelope: Uint8Array, aad: string): Promise<T> {
  return JSON.parse(new TextDecoder().decode(await open(key, envelope, aad))) as T;
}
