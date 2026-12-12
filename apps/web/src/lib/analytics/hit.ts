/**
 * アクセス解析の送信内容（P19-02・ADR-0013）。画面と Service Worker の両方から使う、DOM に依存しない純粋な関数だけを置く。
 *
 * 送るのは「どの画面を開いたか（ルートの型）」「オンラインかオフラインか」「開いた時刻」と、
 * 端末ごとのランダムな識別子だけ。患者の情報・画面のタイトル・URL の中の ID・入力した文は送らない。
 */

/** 送り方。gtag：GA4 のタグと同じ /g/collect に直接送る（秘密の値なし）。relay：Measurement Protocol の中継サーバーへ送る */
export type AnalyticsMode = 'gtag' | 'relay';

export interface AnalyticsConfig {
  /** GA4 の測定 ID（G-XXXXXXX） */
  measurementId: string;
  mode: AnalyticsMode;
  /** gtag：収集の URL（既定は https://www.google-analytics.com/g/collect）。relay：中継サーバーの URL */
  endpoint: string;
  /** 解析の画面で見せるサイトの URL（例：https://withub-project.github.io/kaigo-test/） */
  siteUrl: string;
}

/** 1回のページの表示 */
export interface PageViewEvent {
  /** ルートの型（例：/patients/:id）。sanitizeRoute を通したもの */
  route: string;
  /** 開いた時刻（エポックミリ秒） */
  occurredAt: number;
  /** 端末ごとのランダムな識別子（同意したときに作る） */
  clientId: string;
  /** 1回の利用（タブ）ごとの番号 */
  sessionId: string;
  /** 二重に数えないための一意の ID */
  eventId: string;
}

export type NetworkStatus = 'online' | 'offline';

/** Service Worker へ送るメッセージ */
export const MSG_HIT = 'ANALYTICS_HIT';
export const MSG_CLEAR = 'ANALYTICS_CLEAR';

/** キューに残す上限（48時間。これを過ぎた計測は送らずに捨てる） */
export const MAX_RETENTION_MINUTES = 48 * 60;

export const DEFAULT_GTAG_ENDPOINT = 'https://www.google-analytics.com/g/collect';

/** アプリのルートの型（App.tsx の Route と同じ）。ここにないものは /other として送る */
export const ROUTE_PATTERNS: readonly string[] = [
  '/',
  '/patients',
  '/patients/:id',
  '/support',
  '/quick',
  '/consult',
  '/cases',
  '/cases/:id',
  '/history',
  '/history/:id',
  '/dashboard',
  '/print',
  '/backup',
  '/settings',
  '/help',
  '/navi',
  '/navi/:id',
  '/about',
  '/privacy',
  '/terms',
  '/contact',
  '/external',
  '/bench',
];

/** パスをルートの型に置きかえる。ID・検索の文字・ハッシュは落とす（URL に患者の ID が入るため） */
export function sanitizeRoute(pathname: string): string {
  const path = (pathname.split(/[?#]/u)[0] ?? '').replace(/\/+$/u, '') || '/';
  const segs = path.split('/').filter(Boolean);
  for (const pattern of ROUTE_PATTERNS) {
    const ps = pattern.split('/').filter(Boolean);
    if (ps.length !== segs.length) continue;
    if (ps.every((p, i) => p.startsWith(':') || p === segs[i])) return pattern;
  }
  return '/other';
}

const MEASUREMENT_ID = /^G-[A-Z0-9]{4,20}$/u;

/** 設定を確かめる。使えないときは null（何も送らない） */
export function parseConfig(raw: {
  measurementId?: string | undefined;
  mode?: string | undefined;
  endpoint?: string | undefined;
  siteUrl?: string | undefined;
}): AnalyticsConfig | null {
  const measurementId = (raw.measurementId ?? '').trim();
  if (!MEASUREMENT_ID.test(measurementId)) return null;
  const mode: AnalyticsMode = raw.mode === 'relay' ? 'relay' : 'gtag';
  const endpoint = (raw.endpoint ?? '').trim() || (mode === 'gtag' ? DEFAULT_GTAG_ENDPOINT : '');
  const siteUrl = (raw.siteUrl ?? '').trim();
  if (!isHttps(endpoint) || !isWebUrl(siteUrl)) return null;
  return { measurementId, mode, endpoint, siteUrl };
}

/** サイトの URL は表示用なので、手元の確認（http://localhost）も認める */
function isWebUrl(u: string): boolean {
  try {
    return ['https:', 'http:'].includes(new URL(u).protocol);
  } catch {
    return false;
  }
}

function isHttps(u: string): boolean {
  try {
    return new URL(u).protocol === 'https:';
  } catch {
    return false;
  }
}

/** 収集先のオリジン（CSP の connect-src に足す） */
export function endpointOrigin(config: AnalyticsConfig): string {
  return new URL(config.endpoint).origin;
}

export interface HitRequest {
  url: string;
  body: string;
}

/**
 * 解析の画面に出すページの URL。アプリはハッシュで画面を切り替えるが、GA4 は # 以降を捨てるので、
 * ルートの型をパスとして付けた仮の URL にする（例：…/kaigo-test/patients/:id。ID は入らない）
 */
export function pageLocation(config: AnalyticsConfig, route: string): string {
  const base = config.siteUrl.replace(/[?#].*$/u, '').replace(/\/?$/u, '/');
  return base + route.replace(/^\//u, '');
}

/**
 * 送るリクエストを作る。network が offline のときは、オフラインの間にためて後から送ったことを示し、
 * 開いた時刻（relay：timestamp_micros）か待った時間（gtag：qt と queue_time_sec）を付ける
 */
export function buildHit(config: AnalyticsConfig, ev: PageViewEvent, network: NetworkStatus, sentAt: number): HitRequest {
  const route = sanitizeRoute(ev.route);
  const waitedMs = Math.max(0, sentAt - ev.occurredAt);
  if (config.mode === 'relay') {
    const url = new URL(config.endpoint);
    url.searchParams.set('measurement_id', config.measurementId);
    const body = {
      client_id: ev.clientId,
      timestamp_micros: ev.occurredAt * 1000,
      non_personalized_ads: true,
      events: [
        {
          name: 'page_view',
          params: {
            page_location: pageLocation(config, route),
            page_path: route,
            network_status: network,
            event_id: ev.eventId,
            session_id: ev.sessionId,
            engagement_time_msec: 1,
          },
        },
      ],
    };
    return { url: url.href, body: JSON.stringify(body) };
  }
  const q = new URLSearchParams({
    v: '2',
    tid: config.measurementId,
    cid: ev.clientId,
    sid: ev.sessionId,
    sct: '1',
    seg: '0',
    _p: ev.eventId,
    en: 'page_view',
    dl: pageLocation(config, route),
    'ep.page_path': route,
    'ep.network_status': network,
    'ep.event_id': ev.eventId,
    npa: '1',
  });
  if (network === 'offline') {
    q.set('qt', String(waitedMs));
    q.set('epn.queue_time_sec', String(Math.round(waitedMs / 1000)));
  }
  return { url: `${config.endpoint}?${q.toString()}`, body: '' };
}

/** 48時間を過ぎた計測か */
export function isExpired(ev: PageViewEvent, now: number): boolean {
  return now - ev.occurredAt > MAX_RETENTION_MINUTES * 60 * 1000;
}

/** Service Worker が受け取ったメッセージを確かめる（形の合わないものは捨てる） */
export function parseHitMessage(data: unknown): { config: AnalyticsConfig; event: PageViewEvent } | null {
  if (!data || typeof data !== 'object') return null;
  const d = data as { type?: unknown; config?: Record<string, unknown>; event?: Record<string, unknown> };
  if (d.type !== MSG_HIT || !d.config || !d.event) return null;
  const config = parseConfig({
    measurementId: str(d.config.measurementId),
    mode: str(d.config.mode),
    endpoint: str(d.config.endpoint),
    siteUrl: str(d.config.siteUrl),
  });
  const e = d.event;
  if (!config || typeof e.occurredAt !== 'number' || !str(e.clientId) || !str(e.sessionId) || !str(e.eventId)) return null;
  return {
    config,
    event: {
      route: sanitizeRoute(str(e.route) ?? '/'),
      occurredAt: e.occurredAt,
      clientId: str(e.clientId)!,
      sessionId: str(e.sessionId)!,
      eventId: str(e.eventId)!,
    },
  };
}

function str(v: unknown): string | undefined {
  return typeof v === 'string' && v.length <= 200 ? v : undefined;
}
