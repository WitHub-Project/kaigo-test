import { describe, expect, it } from 'vitest';
import {
  buildHit,
  DEFAULT_GTAG_ENDPOINT,
  endpointOrigin,
  isExpired,
  MSG_HIT,
  parseConfig,
  parseHitMessage,
  sanitizeRoute,
  type AnalyticsConfig,
  type PageViewEvent,
} from './hit';

const SITE = 'https://withub-project.github.io/kaigo-test/';
const gtag: AnalyticsConfig = { measurementId: 'G-TEST1234', mode: 'gtag', endpoint: DEFAULT_GTAG_ENDPOINT, siteUrl: SITE };
const relay: AnalyticsConfig = { measurementId: 'G-TEST1234', mode: 'relay', endpoint: 'https://relay.example.com/collect', siteUrl: SITE };
const T0 = Date.UTC(2026, 11, 11, 3, 0, 0);
const ev: PageViewEvent = { route: '/patients/:id', occurredAt: T0, clientId: 'c-1', sessionId: '1700000000', eventId: 'e-1' };

describe('sanitizeRoute', () => {
  it('ID をルートの型に置きかえる', () => {
    expect(sanitizeRoute('/patients/8f2c-山田')).toBe('/patients/:id');
    expect(sanitizeRoute('/history/abc')).toBe('/history/:id');
    expect(sanitizeRoute('/cases/C01')).toBe('/cases/:id');
  });
  it('検索・ハッシュ・末尾の / を落とす', () => {
    expect(sanitizeRoute('/consult?q=財布')).toBe('/consult');
    expect(sanitizeRoute('/settings/')).toBe('/settings');
    expect(sanitizeRoute('')).toBe('/');
    expect(sanitizeRoute('/#x')).toBe('/');
  });
  it('知らないパスは /other にする（中身を送らない）', () => {
    expect(sanitizeRoute('/patients/1/山田花子')).toBe('/other');
    expect(sanitizeRoute('/何か')).toBe('/other');
  });
});

describe('parseConfig', () => {
  it('測定 ID がない・形が違うときは使わない', () => {
    expect(parseConfig({ siteUrl: SITE })).toBeNull();
    expect(parseConfig({ measurementId: 'UA-1234-1', siteUrl: SITE })).toBeNull();
  });
  it('gtag が既定で、収集先は Google の /g/collect', () => {
    expect(parseConfig({ measurementId: ' G-TEST1234 ', siteUrl: SITE })).toEqual(gtag);
    expect(endpointOrigin(gtag)).toBe('https://www.google-analytics.com');
  });
  it('relay は中継の URL がいる。https でないものは使わない', () => {
    expect(parseConfig({ measurementId: 'G-TEST1234', mode: 'relay', siteUrl: SITE })).toBeNull();
    expect(parseConfig({ measurementId: 'G-TEST1234', mode: 'relay', endpoint: 'http://relay.example.com/', siteUrl: SITE })).toBeNull();
    expect(parseConfig({ measurementId: 'G-TEST1234', mode: 'relay', endpoint: relay.endpoint, siteUrl: SITE })).toEqual(relay);
  });
});

describe('buildHit（gtag）', () => {
  it('オンライン：ルートの型・online・識別子だけを送る', () => {
    const hit = buildHit(gtag, ev, 'online', T0 + 100);
    const u = new URL(hit.url);
    expect(u.origin + u.pathname).toBe(DEFAULT_GTAG_ENDPOINT);
    const p = Object.fromEntries(u.searchParams);
    expect(p).toEqual({
      v: '2',
      tid: 'G-TEST1234',
      cid: 'c-1',
      sid: '1700000000',
      sct: '1',
      seg: '0',
      _p: 'e-1',
      en: 'page_view',
      dl: `${SITE}patients/:id`,
      'ep.page_path': '/patients/:id',
      'ep.network_status': 'online',
      'ep.event_id': 'e-1',
      npa: '1',
    });
    expect(hit.body).toBe('');
  });
  it('オフライン：待った時間（qt）と offline を付ける', () => {
    const p = new URL(buildHit(gtag, ev, 'offline', T0 + 90_500).url).searchParams;
    expect(p.get('ep.network_status')).toBe('offline');
    expect(p.get('qt')).toBe('90500');
    expect(p.get('epn.queue_time_sec')).toBe('91');
  });
  it('ルートにIDが入っていても型にしてから送る', () => {
    const p = new URL(buildHit(gtag, { ...ev, route: '/history/secret-id' }, 'online', T0).url).searchParams;
    expect(p.get('dl')).toBe(`${SITE}history/:id`);
    expect(new URL(buildHit(gtag, { ...ev, route: '/history/secret-id' }, 'online', T0).url).href).not.toContain('secret');
  });
});

describe('buildHit（relay：Measurement Protocol）', () => {
  it('開いた時刻を timestamp_micros に入れ、offline を付ける', () => {
    const hit = buildHit(relay, ev, 'offline', T0 + 3_600_000);
    expect(hit.url).toBe('https://relay.example.com/collect?measurement_id=G-TEST1234');
    expect(JSON.parse(hit.body)).toEqual({
      client_id: 'c-1',
      timestamp_micros: T0 * 1000,
      non_personalized_ads: true,
      events: [
        {
          name: 'page_view',
          params: {
            page_location: `${SITE}patients/:id`,
            page_path: '/patients/:id',
            network_status: 'offline',
            event_id: 'e-1',
            session_id: '1700000000',
            engagement_time_msec: 1,
          },
        },
      ],
    });
    expect(hit.url).not.toContain('api_secret');
  });
});

describe('isExpired', () => {
  it('48時間を過ぎたものだけ', () => {
    expect(isExpired(ev, T0 + 48 * 3_600_000)).toBe(false);
    expect(isExpired(ev, T0 + 48 * 3_600_000 + 1)).toBe(true);
  });
});

describe('parseHitMessage', () => {
  it('形の合うものだけ受け取り、ルートを型にする', () => {
    const m = parseHitMessage({ type: MSG_HIT, config: gtag, event: { ...ev, route: '/patients/xyz', extra: '山田' } });
    expect(m).toEqual({ config: gtag, event: ev });
  });
  it('違う種類・設定のないもの・足りないものは捨てる', () => {
    expect(parseHitMessage(null)).toBeNull();
    expect(parseHitMessage({ type: 'SKIP_WAITING' })).toBeNull();
    expect(parseHitMessage({ type: MSG_HIT, config: { ...gtag, measurementId: '' }, event: ev })).toBeNull();
    expect(parseHitMessage({ type: MSG_HIT, config: gtag, event: { ...ev, occurredAt: 'x' } })).toBeNull();
    expect(parseHitMessage({ type: MSG_HIT, config: { ...gtag, endpoint: 'http://evil.example/' }, event: ev })).toBeNull();
  });
});
