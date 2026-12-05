/** 配信物の署名（ECDSA P-256・SHA-256、IEEE P1363 形式） */
import { canonicalJson, fromBase64, toBase64, utf8 } from './bytes';

const ALG = { name: 'ECDSA', namedCurve: 'P-256' } as const;
const SIG = { name: 'ECDSA', hash: 'SHA-256' } as const;

export async function generateSigningKeyPair(): Promise<CryptoKeyPair> {
  return crypto.subtle.generateKey(ALG, true, ['sign', 'verify']);
}

export async function signJson(privateKey: CryptoKey, value: unknown): Promise<string> {
  return toBase64(new Uint8Array(await crypto.subtle.sign(SIG, privateKey, utf8(canonicalJson(value)))));
}

export async function importVerifyKey(jwk: JsonWebKey): Promise<CryptoKey> {
  return crypto.subtle.importKey('jwk', jwk, ALG, false, ['verify']);
}

export async function verifyJson(publicKey: CryptoKey, value: unknown, signature: string): Promise<boolean> {
  try {
    return await crypto.subtle.verify(SIG, publicKey, fromBase64(signature), utf8(canonicalJson(value)));
  } catch {
    return false;
  }
}
