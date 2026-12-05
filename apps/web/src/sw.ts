/// <reference lib="webworker" />
/**
 * Service Worker（P7-02）
 * - アプリ本体を事前キャッシュし、通信なしで起動できるようにする
 * - 更新は裏で取得し、次に起動したときに切り替える（聞き取り中には切り替えない）
 * - GitHub Pages はヘッダーを設定できないため、同じオリジンの応答に COOP/COEP を付け、
 *   WASM のマルチスレッドに必要なクロスオリジン分離を得る（ADR-0006）
 */
import { precacheAndRoute, cleanupOutdatedCaches, addPlugins } from 'workbox-precaching';
import { registerRoute, setDefaultHandler } from 'workbox-routing';
import { NetworkFirst, NetworkOnly } from 'workbox-strategies';
import type { WorkboxPlugin } from 'workbox-core';

declare const self: ServiceWorkerGlobalScope;

export const MODEL_CACHE = 'yorisoi-models-v1';
export const CONTENT_CACHE = 'yorisoi-content-v1';

function withIsolation(response: Response): Response {
  if (response.type === 'opaque' || response.status === 0) return response;
  const headers = new Headers(response.headers);
  headers.set('Cross-Origin-Opener-Policy', 'same-origin');
  headers.set('Cross-Origin-Embedder-Policy', 'require-corp');
  headers.set('Cross-Origin-Resource-Policy', 'same-origin');
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('Referrer-Policy', 'no-referrer');
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

const isolationHeaders: WorkboxPlugin = {
  handlerWillRespond: async ({ response }) => (response ? withIsolation(response) : response),
};

addPlugins([isolationHeaders]);
precacheAndRoute(self.__WB_MANIFEST);
cleanupOutdatedCaches();

// AIモデル：アプリがハッシュを照合してから MODEL_CACHE に入れる。SW は読むだけで、自分では保存しない
registerRoute(
  ({ url }) =>
    url.origin === self.location.origin && url.pathname.includes('/models/') && !url.pathname.endsWith('models-manifest.json'),
  async ({ request }) => {
    const cache = await caches.open(MODEL_CACHE);
    const hit = await cache.match(request, { ignoreSearch: true, ignoreVary: true });
    return withIsolation(hit ?? (await fetch(request)));
  },
);

// コンテンツ（定型文・アドバイス）：版付き。通信できれば新しいものを取る
registerRoute(
  ({ url }) => url.origin === self.location.origin && url.pathname.includes('/content/'),
  new NetworkFirst({ cacheName: CONTENT_CACHE, plugins: [isolationHeaders] }),
);

setDefaultHandler(new NetworkOnly({ plugins: [isolationHeaders] }));

self.addEventListener('message', (event) => {
  // 安全に関わる更新など、利用者が「今すぐ更新」を選んだときだけ切り替える
  if (event.data?.type === 'SKIP_WAITING') void self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});
