import { useEffect } from 'react';
import { Link, useLocation } from 'react-router';
import { analyticsConfig, isAnalyticsEnabled, trackPageView, useAnalyticsConsent } from '../lib/analytics/client';
import { analyticsText as M } from '../messages/screens/analytics';
import { Card, Toggle } from '../ui/kit';

/**
 * 画面を開くたびに計測する（設定があり、設定の「アクセス解析」で止めていないときだけ）。
 * 初回の同意の確認は出さない（Issue #9・ADR-0014。送るものは「外部送信について」のページで知らせる）
 */
export function usePageViewTracking(): void {
  const loc = useLocation();
  const consent = useAnalyticsConsent((s) => s.consent);
  useEffect(() => {
    if (isAnalyticsEnabled(consent)) trackPageView(loc.pathname);
  }, [loc.pathname, consent]);
}

/** 設定の画面の項目。設定がないときは出さない */
export function AnalyticsSettingsCard() {
  const { consent, setConsent } = useAnalyticsConsent();
  if (!analyticsConfig) return null;
  return (
    <Card className="space-y-2">
      <h2 className="text-lg font-bold">{M.settingsTitle}</h2>
      <Toggle label={M.settingsToggle} checked={isAnalyticsEnabled(consent)} onChange={(v) => setConsent(v ? 'granted' : 'denied')} />
      <p className="text-sm text-ink/75 dark:text-white/75">{M.settingsNote}</p>
      <p className="text-sm">
        <Link to="/external" className="underline">
          {M.externalLink}
        </Link>
      </p>
    </Card>
  );
}
