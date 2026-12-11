import { useEffect } from 'react';
import { Link, useLocation } from 'react-router';
import { analyticsConfig, trackPageView, useAnalyticsConsent } from '../lib/analytics/client';
import { analyticsText as M } from '../messages/screens/analytics';
import { Banner, Button, Card, Toggle } from '../ui/kit';

/** 画面を開くたびに計測する（設定があり、同意しているときだけ。P19-02） */
export function usePageViewTracking(): void {
  const loc = useLocation();
  const consent = useAnalyticsConsent((s) => s.consent);
  useEffect(() => {
    if (consent === 'granted') trackPageView(loc.pathname);
  }, [loc.pathname, consent]);
}

/** まだ選んでいないときだけ出す同意の確認。設定がないときは出さない */
export function AnalyticsConsentBanner() {
  const { consent, setConsent } = useAnalyticsConsent();
  const loc = useLocation();
  // 聞き取りの画面では、下の操作をふさがないよう出さない（下のメニューと同じ）
  if (!analyticsConfig || consent !== null || loc.pathname === '/support' || loc.pathname === '/quick') return null;
  return (
    <div className="no-print fixed inset-x-0 bottom-20 z-40 px-3" role="region" aria-label={M.bannerTitle}>
      <Banner tone="info" className="mx-auto max-w-3xl space-y-2 shadow-lg">
        <p className="font-bold">{M.bannerTitle}</p>
        <p className="text-sm">
          {M.banner}{' '}
          <Link to="/privacy" className="underline">
            {M.privacyLink}
          </Link>
        </p>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="primary" onClick={() => setConsent('granted')}>
            {M.agree}
          </Button>
          <Button size="sm" onClick={() => setConsent('denied')}>
            {M.decline}
          </Button>
        </div>
      </Banner>
    </div>
  );
}

/** 設定の画面の項目。設定がないときは出さない */
export function AnalyticsSettingsCard() {
  const { consent, setConsent } = useAnalyticsConsent();
  if (!analyticsConfig) return null;
  return (
    <Card className="space-y-2">
      <h2 className="text-lg font-bold">{M.settingsTitle}</h2>
      <Toggle label={M.settingsToggle} checked={consent === 'granted'} onChange={(v) => setConsent(v ? 'granted' : 'denied')} />
      <p className="text-sm text-ink/75 dark:text-white/75">{M.settingsNote}</p>
    </Card>
  );
}
