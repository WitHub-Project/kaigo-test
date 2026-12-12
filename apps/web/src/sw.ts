/// <reference lib="webworker" />
/**
 * Service Worker（P7-02）
 * - アプリ本体を事前キャッシュし、通信なしで起動できるようにする
 * - 更新は裏で取得し、次に起動したときに切り替える（聞き取り中には切り替えない）
 * - GitHub Pages はヘッダーを設定できないため、同じオリジンの応答に COOP/COEP を付け、
 *   WASM のマルチスレッドに必要なクロスオリジン分離を得る（ADR-0006）
 * - アクセス解析（設定で止めていないときだけ。ADR-0014）：画面から受け取った計測を送り、オフラインなら IndexedDB のキューにためて
 *   通信が戻ったら送る（Background Sync。対応していないブラウザでは SW の起動のたび）。48時間を過ぎたら捨てる（ADR-0013）
 */
import { precacheAndRoute, cleanupOutdatedCaches, addPlugins } from 'workbox-precaching';
import { registerRoute, setDefaultHandler } from 'workbox-routing';
import { NetworkFirst, NetworkOnly } from 'workbox-strategies';
import { Queue } from 'workbox-background-sync';
import type { WorkboxPlugin } from 'workbox-core';
import { buildHit, isExpired, MAX_RETENTION_MINUTES, MSG_CLEAR, parseHitMessage, type AnalyticsConfig, type PageViewEvent } from './lib/analytics/hit';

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

// ---- アクセス解析（P19-02・ADR-0013） ----

/** キューに入れる形。送り先へは出さない、この SW の中だけの URL にする（送るときに作り直す） */
const QUEUE_URL = new URL('__analytics-queue', self.registration.scope).href;

async function send(config: AnalyticsConfig, ev: PageViewEvent, network: 'online' | 'offline'): Promise<void> {
  const hit = buildHit(config, ev, network, Date.now());
  // 応答は読まない（no-cors）。通信できないときだけ失敗になる
  await fetch(hit.url, {
    method: 'POST',
    mode: 'no-cors',
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    keepalive: true,
    headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
    body: hit.body,
  });
}

async function replay({ queue }: { queue: Queue }): Promise<void> {
  let entry;
  while ((entry = await queue.shiftRequest())) {
    const parsed = parseHitMessage(await entry.request.clone().json().catch(() => null));
    if (!parsed || isExpired(parsed.event, Date.now())) continue; // 壊れたもの・48時間を過ぎたものは捨てる
    try {
      await send(parsed.config, parsed.event, 'offline');
    } catch (e) {
      await queue.unshiftRequest(entry);
      throw e; // Background Sync に、あとでもう一度と伝える
    }
  }
}

const analyticsQueue = new Queue('yorisoi-analytics', { maxRetentionTime: MAX_RETENTION_MINUTES, onSync: replay });

async function track(data: unknown): Promise<void> {
  const parsed = parseHitMessage(data);
  if (!parsed) return;
  try {
    await send(parsed.config, parsed.event, 'online');
  } catch {
    await analyticsQueue.pushRequest({
      request: new Request(QUEUE_URL, { method: 'POST', body: JSON.stringify(data) }),
      timestamp: parsed.event.occurredAt,
    });
    return;
  }
  // 送れた＝通信が戻っている。たまっている分も送る（Background Sync のないブラウザのため）
  if ((await analyticsQueue.size()) > 0) await replay({ queue: analyticsQueue }).catch(() => undefined);
}

async function clearQueue(): Promise<void> {
  while (await analyticsQueue.shiftRequest()) {
    // 同意をやめたので、まだ送っていない計測を捨てる
  }
}

self.addEventListener('message', (event) => {
  // 安全に関わる更新など、利用者が「今すぐ更新」を選んだときだけ切り替える
  if (event.data?.type === 'SKIP_WAITING') void self.skipWaiting();
  if (event.data?.type === MSG_CLEAR) event.waitUntil(clearQueue());
  else if (parseHitMessage(event.data)) event.waitUntil(track(event.data));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});
