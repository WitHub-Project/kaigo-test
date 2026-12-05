/**
 * モデルの取得と保管（P7-03）：manifest の SHA-256 を確かめてから Cache Storage に置く。
 * Service Worker は /models/ をこのキャッシュから返すだけで、自分では保存しない。
 * 照合に使うハッシュは、署名を確かめたコンテンツの manifest（models）から受け取る
 */
import { sha256Stream } from '@yorisoi/crypto';
import { MODEL_GROUPS, type DownloadProgress, type ModelFile, type ModelGroup } from '../ai/types';

export const MODEL_CACHE = 'yorisoi-models-v1';

export class ModelStore {
  private manifest: ModelFile[] | null = null;
  constructor(private readonly base: string) {}

  /** 署名を確かめた一覧を使う（P7-03） */
  setVerified(files: ModelFile[]): void {
    this.manifest = files;
  }

  url(path: string): string {
    return `${this.base}models/${path}`;
  }

  async files(): Promise<ModelFile[]> {
    if (!this.manifest || this.manifest.length === 0) throw new Error('モデルの一覧（署名付き）がまだ読み込まれていません');
    return this.manifest;
  }

  async group(g: ModelGroup): Promise<ModelFile[]> {
    const all = await this.files();
    return MODEL_GROUPS[g].map((id) => {
      const f = all.find((x) => x.id === id);
      if (!f) throw new Error(`モデル ${id} が一覧にありません`);
      return f;
    });
  }

  async isCached(g: ModelGroup): Promise<boolean> {
    const cache = await caches.open(MODEL_CACHE);
    for (const f of await this.group(g)) {
      const hit = await cache.match(this.url(f.path));
      if (!hit || hit.headers.get('x-yorisoi-sha256') !== f.sha256) return false;
    }
    return true;
  }

  async download(g: ModelGroup, onProgress: (p: DownloadProgress) => void): Promise<void> {
    const cache = await caches.open(MODEL_CACHE);
    const files = await this.group(g);
    const total = files.reduce((n, f) => n + f.size, 0);
    let loaded = 0;
    for (const f of files) {
      const url = this.url(f.path);
      const hit = await cache.match(url);
      if (hit && hit.headers.get('x-yorisoi-sha256') === f.sha256) {
        loaded += f.size;
        onProgress({ group: g, loaded, total, file: f.id });
        continue;
      }
      const res = await fetch(url, { cache: 'no-store' });
      if (!res.ok || !res.body) throw new Error(`モデル ${f.id} を取得できませんでした（${res.status}）`);
      const [toCache, toHash] = res.body.tee();
      const headers = new Headers({
        'Content-Type': f.path.endsWith('.json') ? 'application/json' : f.path.endsWith('.txt') ? 'text/plain' : 'application/octet-stream',
        'Content-Length': String(f.size),
        'x-yorisoi-sha256': f.sha256,
      });
      const put = cache.put(url, new Response(toCache, { headers }));
      const hash = await sha256Stream(toHash, (chunk) => {
        loaded += chunk.length;
        onProgress({ group: g, loaded, total, file: f.id });
      });
      await put;
      if (hash !== f.sha256) {
        await cache.delete(url);
        throw new Error(`モデル ${f.id} のハッシュが一致しません。取得し直してください`);
      }
    }
  }

  async bytes(f: ModelFile): Promise<Uint8Array> {
    const cache = await caches.open(MODEL_CACHE);
    const r = await cache.match(this.url(f.path));
    if (!r) throw new Error(`モデル ${f.id} がまだ取得されていません`);
    return new Uint8Array(await r.arrayBuffer());
  }

  async text(f: ModelFile): Promise<string> {
    return new TextDecoder().decode(await this.bytes(f));
  }

  async remove(): Promise<void> {
    await caches.delete(MODEL_CACHE);
  }
}
