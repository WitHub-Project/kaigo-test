/**
 * 配信コンテンツの読み込み（P7-04）：署名付きの manifest を確かめ、ファイルごとの SHA-256 を照合してから使う
 */
import { importVerifyKey, sha256Hex, verifyJson } from '@yorisoi/crypto';
import { ContentBundleSchema, EmbeddingIndexSchema, type ContentBundle, type EmbeddingIndex } from '@yorisoi/content-schema';
import { contentText as M } from '../messages/screens/content';
import { fmt } from '../messages/ja';

export interface ReleaseManifest {
  version: 1;
  contentVersion: string;
  channel: 'demo' | 'production';
  safetyUpdate: boolean;
  generatedAt: string;
  files: { path: string; size: number; sha256: string }[];
  models: { id: string; path: string; size: number; sha256: string }[];
}

export interface LoadedContent {
  bundle: ContentBundle;
  embeddings: { index: EmbeddingIndex; bytes: Uint8Array } | null;
  manifest: ReleaseManifest;
  verified: boolean;
}

export class ContentIntegrityError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ContentIntegrityError';
  }
}

const base = () => import.meta.env.BASE_URL;

async function fetchVerified(path: string, manifest: ReleaseManifest): Promise<Uint8Array> {
  const entry = manifest.files.find((f) => f.path === path);
  if (!entry) throw new ContentIntegrityError(fmt(M.t01 /* {0} が manifest にありません */, path));
  const r = await fetch(`${base()}content/${path}`);
  if (!r.ok) throw new ContentIntegrityError(fmt(M.t02 /* {0} を読み込めませんでした（{1}） */, path, r.status));
  const bytes = new Uint8Array(await r.arrayBuffer());
  if ((await sha256Hex(bytes)) !== entry.sha256) throw new ContentIntegrityError(fmt(M.t03 /* {0} のハッシュが一致しません */, path));
  return bytes;
}

export async function loadContent(): Promise<LoadedContent> {
  const r = await fetch(`${base()}content/content-manifest.json`);
  if (!r.ok) throw new ContentIntegrityError(M.t04 /* コンテンツの一覧を読み込めませんでした */);
  const { manifest, signature } = (await r.json()) as { manifest: ReleaseManifest; signature: string };
  let verified = false;
  if (__CONTENT_PUBLIC_KEY__) {
    const key = await importVerifyKey(__CONTENT_PUBLIC_KEY__);
    if (!(await verifyJson(key, manifest, signature))) throw new ContentIntegrityError(M.t05 /* コンテンツの署名を確かめられませんでした */);
    verified = true;
  } else if (!import.meta.env.DEV) {
    throw new ContentIntegrityError(M.t06 /* 署名を確かめる鍵がありません */);
  }
  const json = new TextDecoder().decode(await fetchVerified('content.json', manifest));
  const bundle = ContentBundleSchema.parse(JSON.parse(json));
  if (bundle.contentVersion !== manifest.contentVersion) throw new ContentIntegrityError(M.t07 /* コンテンツの版が一致しません */);
  let embeddings: LoadedContent['embeddings'] = null;
  if (manifest.files.some((f) => f.path === 'embeddings.bin')) {
    const idx = EmbeddingIndexSchema.parse(JSON.parse(new TextDecoder().decode(await fetchVerified('embeddings.json', manifest))));
    const bytes = await fetchVerified('embeddings.bin', manifest);
    if (idx.contentVersion === bundle.contentVersion) embeddings = { index: idx, bytes };
  }
  return { bundle, embeddings, manifest, verified };
}
