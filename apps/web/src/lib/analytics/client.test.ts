// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MSG_CLEAR, MSG_HIT } from './hit';

const posted: unknown[] = [];

beforeEach(() => {
  posted.length = 0;
  localStorage.clear();
  sessionStorage.clear();
  vi.resetModules();
  Object.defineProperty(navigator, 'serviceWorker', {
    configurable: true,
    value: { ready: Promise.resolve({ active: { postMessage: (m: unknown) => posted.push(m) } }) },
  });
});

afterEach(() => {
  vi.unstubAllEnvs();
});

async function load(id = 'G-TEST1234') {
  vi.stubEnv('VITE_ANALYTICS_ID', id);
  vi.stubEnv('VITE_ANALYTICS_SITE_URL', 'https://withub-project.github.io/kaigo-test/');
  return import('./client');
}

const flush = () => new Promise((r) => setTimeout(r, 0));

describe('アクセス解析の送信の可否（P19-02。初回の同意をやめた：P20-01）', () => {
  it('測定 ID がなければ設定は null で、何も送らない', async () => {
    const c = await load('');
    expect(c.analyticsConfig).toBeNull();
    c.useAnalyticsConsent.getState().setConsent('granted');
    c.trackPageView('/');
    await flush();
    expect(posted).toEqual([]);
  });

  it('何も選んでいなくても送る（初回の同意の確認はない）。ルートの型だけを渡す', async () => {
    const c = await load();
    expect(c.useAnalyticsConsent.getState().consent).toBeNull();
    expect(c.isAnalyticsEnabled(null)).toBe(true);
    c.trackPageView('/patients/abc', 1_000_000);
    await flush();
    expect(posted).toHaveLength(1);
    const m = posted[0] as { type: string; event: Record<string, unknown> };
    expect(m.type).toBe(MSG_HIT);
    expect(m.event.route).toBe('/patients/:id');
    expect(JSON.stringify(posted)).not.toContain('abc');
    expect(localStorage.getItem('yorisoi:analytics-client')).not.toBeNull();
  });

  it('設定で止めた端末（denied）からは計測を作らない。次に開いたときも止めたまま', async () => {
    localStorage.setItem('yorisoi:analytics-consent', 'denied');
    const c = await load();
    expect(c.useAnalyticsConsent.getState().consent).toBe('denied');
    expect(c.isAnalyticsEnabled('denied')).toBe(false);
    c.trackPageView('/help');
    await flush();
    expect(posted).toEqual([]);
    expect(localStorage.getItem('yorisoi:analytics-client')).toBeNull();
  });

  it('同意したら、ルートの型だけを Service Worker に渡す。同じ画面は続けて数えない', async () => {
    const c = await load();
    c.useAnalyticsConsent.getState().setConsent('granted');
    c.trackPageView('/patients/abc', 1_000_000);
    c.trackPageView('/patients/def', 1_000_500);
    c.trackPageView('/', 1_001_000);
    await flush();
    expect(posted).toHaveLength(2);
    const m = posted[0] as { type: string; event: Record<string, unknown> };
    expect(m.type).toBe(MSG_HIT);
    expect(m.event.route).toBe('/patients/:id');
    expect(m.event.occurredAt).toBe(1_000_000);
    expect(JSON.stringify(posted)).not.toContain('abc');
  });

  it('同意をやめたら、端末の番号を消し、キューを消すよう伝える', async () => {
    const c = await load();
    c.useAnalyticsConsent.getState().setConsent('granted');
    c.trackPageView('/help');
    await flush();
    expect(localStorage.getItem('yorisoi:analytics-client')).not.toBeNull();
    c.useAnalyticsConsent.getState().setConsent('denied');
    c.trackPageView('/settings');
    await flush();
    expect(localStorage.getItem('yorisoi:analytics-client')).toBeNull();
    expect(posted.at(-1)).toEqual({ type: MSG_CLEAR });
    expect(posted.filter((m) => (m as { type: string }).type === MSG_HIT)).toHaveLength(1);
  });

  it('選んだ同意は次に開いたときも残る', async () => {
    let c = await load();
    c.useAnalyticsConsent.getState().setConsent('denied');
    vi.resetModules();
    c = await load();
    expect(c.useAnalyticsConsent.getState().consent).toBe('denied');
  });
});
