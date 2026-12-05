/**
 * AIモデルの取得（ビルド時に Pages へ同梱する：ADR-0006）
 * - models.lock.json の URL（revision 固定）から .cache/models に取得し、SHA-256 を照合する
 * - apps/web/public/models にコピーし、アプリが照合に使う models-manifest.json を書く
 * 使い方: pnpm models:fetch [--update-lock]
 */
import { createHash } from 'node:crypto';
import { createReadStream, existsSync, mkdirSync, readFileSync, writeFileSync, copyFileSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { Readable } from 'node:stream';
import { finished } from 'node:stream/promises';
import { createWriteStream } from 'node:fs';
import type { ReadableStream as WebReadableStream } from 'node:stream/web';

const ROOT = resolve(import.meta.dirname, '../../..');
const LOCK = resolve(import.meta.dirname, '../models.lock.json');
const CACHE = resolve(ROOT, '.cache/models');
const PUBLIC = resolve(ROOT, 'apps/web/public/models');

interface LockFile {
  id: string;
  name: string;
  license: string;
  url: string;
  dest: string;
  sha256: string;
}

async function sha256(file: string): Promise<string> {
  const h = createHash('sha256');
  await finished(createReadStream(file).on('data', (d) => h.update(d)));
  return h.digest('hex');
}

async function download(url: string, dest: string): Promise<void> {
  mkdirSync(dirname(dest), { recursive: true });
  const res = await fetch(url, { redirect: 'follow' });
  if (!res.ok || !res.body) throw new Error(`取得に失敗しました: ${url} (${res.status})`);
  const tmp = dest + '.part';
  await finished(Readable.fromWeb(res.body as WebReadableStream).pipe(createWriteStream(tmp)));
  const { renameSync } = await import('node:fs');
  renameSync(tmp, dest);
}

async function main(): Promise<void> {
  const updateLock = process.argv.includes('--update-lock');
  const lock = JSON.parse(readFileSync(LOCK, 'utf8')) as { files: LockFile[] };
  const manifest: { files: Array<{ id: string; path: string; size: number; sha256: string; license: string }> } = {
    files: [],
  };
  let lockChanged = false;
  for (const f of lock.files) {
    const cached = resolve(CACHE, f.dest);
    let digest = existsSync(cached) ? await sha256(cached) : '';
    if (!digest || (f.sha256 && digest !== f.sha256)) {
      console.log(`取得: ${f.name}`);
      await download(f.url, cached);
      digest = await sha256(cached);
    }
    if (!f.sha256) {
      if (!updateLock) throw new Error(`${f.id} の sha256 が lock にありません（--update-lock で記録）`);
      f.sha256 = digest;
      lockChanged = true;
    } else if (digest !== f.sha256) {
      throw new Error(`ハッシュが一致しません: ${f.id}\n  期待: ${f.sha256}\n  実際: ${digest}`);
    }
    const out = resolve(PUBLIC, f.dest);
    mkdirSync(dirname(out), { recursive: true });
    copyFileSync(cached, out);
    manifest.files.push({ id: f.id, path: f.dest, size: statSync(cached).size, sha256: digest, license: f.license });
    console.log(`OK ${f.id} ${(statSync(cached).size / 1e6).toFixed(1)}MB`);
  }
  writeFileSync(resolve(PUBLIC, 'models-manifest.json'), JSON.stringify(manifest, null, 2));
  if (lockChanged) writeFileSync(LOCK, JSON.stringify(lock, null, 2) + '\n');
  const total = manifest.files.reduce((s, f) => s + f.size, 0);
  console.log(`合計 ${(total / 1e6).toFixed(1)}MB`);
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
