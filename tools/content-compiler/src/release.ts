/**
 * 配信パッケージの manifest と署名（P2-14）
 * GitHub Pages ではアプリとコンテンツを同時に配るため、ビルドごとに作る鍵で署名し、
 * 公開鍵をアプリに埋め込む（ADR-0006）。改ざんされたコンテンツや、別のビルドのコンテンツを受け付けない
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { generateSigningKeyPair, signJson } from '@yorisoi/crypto';

export interface ReleaseFile {
  path: string;
  size: number;
  sha256: string;
}

export interface ReleaseManifest {
  version: 1;
  contentVersion: string;
  channel: 'demo' | 'production';
  safetyUpdate: boolean;
  generatedAt: string;
  files: ReleaseFile[];
  models: (ReleaseFile & { id: string })[];
}

export function fileEntry(path: string, bytes: Uint8Array | string): ReleaseFile {
  const b = typeof bytes === 'string' ? Buffer.from(bytes) : bytes;
  return { path, size: b.byteLength, sha256: createHash('sha256').update(b).digest('hex') };
}

export function readModelsManifest(path: string): ReleaseManifest['models'] {
  if (!existsSync(path)) return [];
  const m = JSON.parse(readFileSync(path, 'utf8')) as { files: { id: string; path: string; size: number; sha256: string }[] };
  return m.files.map((f) => ({ id: f.id, path: f.path, size: f.size, sha256: f.sha256 }));
}

export async function signRelease(manifest: ReleaseManifest): Promise<{ signature: string; publicKey: JsonWebKey }> {
  const { privateKey, publicKey } = await generateSigningKeyPair();
  const signature = await signJson(privateKey, manifest);
  const jwk = await crypto.subtle.exportKey('jwk', publicKey);
  return { signature, publicKey: { kty: jwk.kty, crv: jwk.crv, x: jwk.x, y: jwk.y } };
}
