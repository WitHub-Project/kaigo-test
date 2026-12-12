/**
 * アクセス解析の画面の側（P19-02・ADR-0013）
 * - 設定（測定 ID など）はビルドのときの環境変数から読む。ないときは何もしない（同意の確認も出さない）
 * - 初回の同意の確認は出さない（Issue #9・ADR-0014）。設定の「アクセス解析」で止めた端末（localStorage に denied）からは、
 *   計測を作らず、キューにも入れない。止めていなければ送る（何も選んでいない null も送る）
 * - 送るのは Service Worker。画面は計測を渡すだけなので、表示を遅らせない
 */
import { create } from 'zustand';
import { MSG_CLEAR, MSG_HIT, parseConfig, sanitizeRoute, type AnalyticsConfig, type PageViewEvent } from './hit';

export const analyticsConfig: AnalyticsConfig | null = parseConfig({
  measurementId: import.meta.env.VITE_ANALYTICS_ID,
  mode: import.meta.env.VITE_ANALYTICS_MODE,
  endpoint: import.meta.env.VITE_ANALYTICS_ENDPOINT,
  siteUrl: import.meta.env.VITE_ANALYTICS_SITE_URL || defaultSiteUrl(),
});

function defaultSiteUrl(): string {
  return typeof location === 'undefined' ? '' : new URL(import.meta.env.BASE_URL, location.origin).href;
}

export type Consent = 'granted' | 'denied' | null;

/** 送ってよいか。設定で止めた（denied）ときだけ送らない（Issue #9 で初回の同意をやめた。ADR-0014） */
export function isAnalyticsEnabled(consent: Consent): boolean {
  return consent !== 'denied';
}

const CONSENT_KEY = 'yorisoi:analytics-consent';
const CLIENT_KEY = 'yorisoi:analytics-client';
const SESSION_KEY = 'yorisoi:analytics-session';

function read(storage: Storage | undefined, key: string): string | null {
  try {
    return storage?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

function write(storage: Storage | undefined, key: string, value: string | null): void {
  try {
    if (value === null) storage?.removeItem(key);
    else storage?.setItem(key, value);
  } catch {
    // 保存できない環境（プライベートモードなど）では、その回だけの扱いにする
  }
}

const local = () => (typeof localStorage === 'undefined' ? undefined : localStorage);
const session = () => (typeof sessionStorage === 'undefined' ? undefined : sessionStorage);

function readConsent(): Consent {
  const v = read(local(), CONSENT_KEY);
  return v === 'granted' || v === 'denied' ? v : null;
}

interface ConsentState {
  consent: Consent;
  setConsent: (c: 'granted' | 'denied') => void;
}

export const useAnalyticsConsent = create<ConsentState>((set) => ({
  consent: readConsent(),
  setConsent: (c) => {
    write(local(), CONSENT_KEY, c);
    if (c === 'denied') {
      // 同意をやめたら、端末の識別子と、まだ送っていない計測を消す
      write(local(), CLIENT_KEY, null);
      postToServiceWorker({ type: MSG_CLEAR });
    }
    set({ consent: c });
  },
}));

function newId(): string {
  return crypto.randomUUID();
}

function clientId(): string {
  let id = read(local(), CLIENT_KEY);
  if (!id) {
    id = newId();
    write(local(), CLIENT_KEY, id);
  }
  return id;
}

function sessionId(now: number): string {
  let id = read(session(), SESSION_KEY);
  if (!id) {
    id = String(Math.floor(now / 1000));
    write(session(), SESSION_KEY, id);
  }
  return id;
}

function postToServiceWorker(message: unknown): void {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
  void navigator.serviceWorker.ready.then((reg) => reg.active?.postMessage(message)).catch(() => undefined);
}

let lastRoute: string | null = null;

/** 画面を開いたことを記録する。設定がない・設定で止めたときは何もしない */
export function trackPageView(pathname: string, now: number = Date.now()): void {
  if (!analyticsConfig || !isAnalyticsEnabled(useAnalyticsConsent.getState().consent)) return;
  const route = sanitizeRoute(pathname);
  if (route === lastRoute) return;
  lastRoute = route;
  const event: PageViewEvent = { route, occurredAt: now, clientId: clientId(), sessionId: sessionId(now), eventId: newId() };
  postToServiceWorker({ type: MSG_HIT, config: analyticsConfig, event });
}
