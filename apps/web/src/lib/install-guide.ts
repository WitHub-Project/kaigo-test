/**
 * 「ホーム画面に追加」の案内（P11-04）：端末とブラウザを見分けて、その手順を選ぶ。
 * beforeinstallprompt が出ない端末（iPhone・iPad、Samsung Internet、Firefox、macOS の Safari など）でも案内を出す
 */
export type InstallGuideKey =
  | 'iosSafari'
  | 'iosChrome'
  | 'iosFirefox'
  | 'iosOther'
  | 'androidChrome'
  | 'androidSamsung'
  | 'androidFirefox'
  | 'androidOther'
  | 'desktopChrome'
  | 'desktopEdge'
  | 'macSafari'
  | 'desktopFirefox'
  | 'other';

export interface UaInfo {
  userAgent: string;
  platform?: string;
  maxTouchPoints?: number;
}

export function isIosUa({ userAgent, platform, maxTouchPoints }: UaInfo): boolean {
  // iPadOS 13 以降の Safari は Mac と名乗るため、タッチ点の数で見分ける
  return /iPad|iPhone|iPod/u.test(userAgent) || (platform === 'MacIntel' && (maxTouchPoints ?? 0) > 1);
}

export function installGuideKey(ua: UaInfo): InstallGuideKey {
  const u = ua.userAgent;
  if (isIosUa(ua)) {
    if (/CriOS|EdgiOS/u.test(u)) return 'iosChrome';
    if (/FxiOS/u.test(u)) return 'iosFirefox';
    // LINE などのアプリ内ブラウザ・その他は、Safari で開き直してもらう
    if (/Line\/|FBAN|FBAV|Instagram|GSA\//u.test(u) || !/Safari/u.test(u)) return 'iosOther';
    return 'iosSafari';
  }
  if (/Android/u.test(u)) {
    if (/SamsungBrowser/u.test(u)) return 'androidSamsung';
    if (/Firefox/u.test(u)) return 'androidFirefox';
    if (/Chrome/u.test(u) && !/EdgA|OPR|wv\)/u.test(u)) return 'androidChrome';
    return 'androidOther';
  }
  if (/Edg\//u.test(u)) return 'desktopEdge';
  if (/Firefox/u.test(u)) return 'desktopFirefox';
  if (/Chrome|Chromium/u.test(u)) return 'desktopChrome';
  if (/Macintosh/u.test(u) && /Safari/u.test(u)) return 'macSafari';
  return 'other';
}
