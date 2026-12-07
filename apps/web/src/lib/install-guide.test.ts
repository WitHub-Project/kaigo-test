import { describe, expect, it } from 'vitest';
import { installGuideKey } from './install-guide';

const ua = (userAgent: string, platform = '', maxTouchPoints = 0) => ({ userAgent, platform, maxTouchPoints });

describe('installGuideKey（P11-04）', () => {
  it('iPhone・iPad のブラウザを見分ける', () => {
    expect(installGuideKey(ua('Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1'))).toBe('iosSafari');
    expect(installGuideKey(ua('Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/122.0 Mobile/15E148 Safari/604.1'))).toBe('iosChrome');
    expect(installGuideKey(ua('Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) FxiOS/124.0 Mobile/15E148 Safari/605.1.15'))).toBe('iosFirefox');
    expect(installGuideKey(ua('Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Safari Line/14.3.0'))).toBe('iosOther');
    // iPadOS は Mac と名乗る
    expect(installGuideKey(ua('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15', 'MacIntel', 5))).toBe('iosSafari');
  });

  it('Android のブラウザを見分ける', () => {
    expect(installGuideKey(ua('Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0 Mobile Safari/537.36'))).toBe('androidChrome');
    expect(installGuideKey(ua('Mozilla/5.0 (Linux; Android 14; SM-S911B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/24.0 Chrome/117.0 Mobile Safari/537.36'))).toBe('androidSamsung');
    expect(installGuideKey(ua('Mozilla/5.0 (Android 14; Mobile; rv:124.0) Gecko/124.0 Firefox/124.0'))).toBe('androidFirefox');
    expect(installGuideKey(ua('Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0 Mobile Safari/537.36 EdgA/122.0'))).toBe('androidOther');
  });

  it('パソコンのブラウザを見分ける', () => {
    expect(installGuideKey(ua('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0 Safari/537.36'))).toBe('desktopChrome');
    expect(installGuideKey(ua('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0 Safari/537.36 Edg/122.0'))).toBe('desktopEdge');
    expect(installGuideKey(ua('Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:124.0) Gecko/20100101 Firefox/124.0'))).toBe('desktopFirefox');
    expect(installGuideKey(ua('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15', 'MacIntel', 0))).toBe('macSafari');
    expect(installGuideKey(ua('SomethingElse/1.0'))).toBe('other');
  });
});
