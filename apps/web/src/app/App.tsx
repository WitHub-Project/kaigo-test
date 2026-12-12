import { useEffect, useLayoutEffect, useRef } from 'react';
import { HashRouter, Link, Navigate, NavLink, Route, Routes, useLocation } from 'react-router';
import { Backup } from '../features/Backup';
import { CaseDetail, Cases } from '../features/Cases';
import { Consult } from '../features/consult/Consult';
import { Dashboard } from '../features/Dashboard';
import { Bench } from '../features/Bench';
import { Help } from '../features/Help';
import { History, SessionDetail } from '../features/History';
import { Home } from '../features/Home';
import { Navi, NaviArticle } from '../features/Navi';
import { SiteInfo } from '../features/SiteInfo';
import { usePageViewTracking } from '../features/Analytics';
import { Lock } from '../features/Lock';
import { Patients } from '../features/Patients';
import { Print } from '../features/Print';
import { Profile } from '../features/Profile';
import { Settings } from '../features/Settings';
import { Setup } from '../features/Setup';
import { Support } from '../features/support/Support';
import { can } from '../lib/permissions';
import { applyUpdateNow, useSwState } from '../lib/sw-register';
import { APP_NAME, t } from '../messages/ja';
import { Banner, Button, DemoBanner } from '../ui/kit';
import { AppTitle, BrandLogo } from '../ui/AppTitle';
import { store } from './services';
import { useApp } from './state';
import { appText as M } from '../messages/screens/app';

/** 配色（8.1）：端末に合わせる・明るい・暗い */
function useTheme() {
  const theme = useApp((s) => s.settings.theme);
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => document.documentElement.classList.toggle('dark', theme === 'dark' || (theme === 'system' && mq.matches));
    apply();
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, [theme]);
}

/** 自動ロック（P3-04）：操作がない時間が続いたらロックする。聞き取り中は止める */
function useAutoLock() {
  const { autoLockMinutes } = useApp((s) => s.settings);
  const last = useRef(0);
  useEffect(() => {
    last.current = Date.now();
    const touch = () => {
      last.current = Date.now();
    };
    const events = ['pointerdown', 'keydown', 'wheel', 'touchstart'] as const;
    for (const e of events) window.addEventListener(e, touch, { passive: true });
    const check = () => {
      const st = useApp.getState();
      if (st.phase !== 'ready') return;
      if (st.busy) return touch();
      if (Date.now() - last.current > autoLockMinutes * 60_000) st.lock();
    };
    const id = window.setInterval(check, 10_000);
    document.addEventListener('visibilitychange', check);
    return () => {
      for (const e of events) window.removeEventListener(e, touch);
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', check);
    };
  }, [autoLockMinutes]);
}

function UpdateBanner() {
  const waiting = useSwState((s) => s.updateWaiting);
  const busy = useApp((s) => s.busy);
  const safety = useApp((s) => s.content?.manifest.safetyUpdate ?? false);
  if (!waiting || busy) return null;
  return (
    <Banner tone={safety ? 'alert' : 'info'} className="no-print m-2">
      {safety ? M.t01 /* 安全に関わる更新があります。 */ : M.t02 /* 新しい版があります。次に開いたときに切り替わりま… */}{' '}
      <button type="button" className="font-bold underline" onClick={applyUpdateNow}>
        {M.t03 /* 今すぐ更新 */}</button>
    </Banner>
  );
}

const NAV = [
  { to: '/', label: t.nav.home, icon: '🏠', end: true },
  { to: '/patients', label: t.nav.patients, icon: '👥' },
  { to: '/consult', label: M.t04 /* 相談 */, icon: '💬' },
  { to: '/history', label: t.nav.history, icon: '🗂️' },
  { to: '/settings', label: t.nav.settings, icon: '⚙️' },
];

function BottomNav() {
  const loc = useLocation();
  const { user, lock } = useApp();
  if (loc.pathname === '/support' || loc.pathname === '/quick') return null;
  return (
    <nav
      className="no-print fixed inset-x-0 bottom-0 z-10 flex border-t border-black/10 bg-paper/95 pb-[env(safe-area-inset-bottom)] backdrop-blur dark:border-white/10 dark:bg-[#121816]/95"
      aria-label={M.t05 /* メニュー */}
    >
      {NAV.map((n) => (
        <NavLink
          key={n.to}
          to={n.to}
          end={n.end}
          className={({ isActive }) =>
            `flex min-h-16 flex-1 flex-col items-center justify-center text-xs ${isActive ? 'font-bold text-brand dark:text-[#9fd1bf]' : 'text-ink/70 dark:text-white/70'}`
          }
        >
          <span aria-hidden className="text-xl">
            {n.icon}
          </span>
          {n.label}
        </NavLink>
      ))}
      {can(user, 'dashboard') && (
        <NavLink
          to="/dashboard"
          className={({ isActive }) =>
            `hidden min-h-16 flex-1 flex-col items-center justify-center text-xs sm:flex ${isActive ? 'font-bold text-brand dark:text-[#9fd1bf]' : 'text-ink/70 dark:text-white/70'}`
          }
        >
          <span aria-hidden className="text-xl">
            📊
          </span>
          {t.nav.dashboard}
        </NavLink>
      )}
      <button type="button" onClick={lock} className="flex min-h-16 flex-1 flex-col items-center justify-center text-xs text-ink/70 dark:text-white/70">
        <span aria-hidden className="text-xl">
          🔒
        </span>
        {t.nav.lock}
      </button>
    </nav>
  );
}

/**
 * 上部のタイトル（アプリ名・ロゴ・利用者）。ロック・初回の登録の画面を除く、すべての画面で上に固定する（P17-03）。
 * 高さを CSS 変数 --top-bar-h に入れ、各画面の見出し（PageHeader・聞き取りの上部・緊急の知らせ）をその下に止める
 */
function TopBar() {
  const loc = useLocation();
  const user = useApp((s) => s.user);
  const ref = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const root = document.documentElement;
    const apply = () => root.style.setProperty('--top-bar-h', `${el.offsetHeight}px`);
    apply();
    const ro = new ResizeObserver(apply);
    ro.observe(el);
    return () => {
      ro.disconnect();
      root.style.removeProperty('--top-bar-h');
    };
  }, []);
  const home = loc.pathname === '/';
  return (
    <header
      ref={ref}
      data-top-bar
      className="no-print sticky top-0 z-30 border-b border-black/10 bg-paper/95 backdrop-blur dark:border-white/10 dark:bg-[#121816]/95"
    >
      <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-4 py-2">
        {/* ホーム以外では画面の見出し（h1）がほかにあるので、アプリ名は見出しにしない */}
        <AppTitle heading={home} />
        <div className="flex flex-col items-end gap-1">
          {/* ロゴを押すとホームへ（P16-01）。ロック・初回の画面はルーターの外なので、ここだけでリンクにする */}
          <Link to="/" aria-label={M.t12 /* ホームへ */} className="rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand">
            <BrandLogo className="h-6 sm:h-8" />
          </Link>
          <span className="text-sm text-ink/70 dark:text-white/70">{user?.displayName}{M.t06 /* さん */}</span>
        </div>
      </div>
    </header>
  );
}

/** 画面を開いたことの計測（同意したときだけ。P19-02）。ルーターの中に置く */
function AnalyticsTracker() {
  usePageViewTracking();
  return null;
}

function Shell() {
  const { user, settings } = useApp();
  useAutoLock();
  // 保存期間を過ぎた記録を、ロック解除のたびに整理する（P3-07）
  useEffect(() => {
    if (user?.role === 'admin' || user?.role === 'staff') {
      void store.applyRetention(settings.retentionDays, Date.now()).catch(() => undefined);
    }
  }, [user, settings.retentionDays]);
  return (
    <HashRouter>
      <DemoBanner />
      <UpdateBanner />
      <TopBar />
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/patients" element={<Patients />} />
        <Route path="/patients/:id" element={<Profile />} />
        <Route path="/support" element={<Support />} />
        <Route path="/quick" element={<Support quick />} />
        <Route path="/consult" element={<Consult />} />
        <Route path="/cases" element={<Cases />} />
        <Route path="/cases/:id" element={<CaseDetail />} />
        <Route path="/history" element={<History />} />
        <Route path="/history/:id" element={<SessionDetail />} />
        <Route path="/dashboard" element={<Dashboard />} />
        <Route path="/print" element={<Print />} />
        <Route path="/backup" element={<Backup />} />
        <Route path="/settings" element={<Settings />} />
        <Route path="/help" element={<Help />} />
        <Route path="/navi" element={<Navi />} />
        <Route path="/navi/:id" element={<NaviArticle />} />
        {/* このサイトについて・プライバシーポリシー・サイト利用規約・お問い合わせ（P18-03）・外部送信について（P20-02） */}
        <Route path="/about" element={<SiteInfo path="/about" />} />
        <Route path="/privacy" element={<SiteInfo path="/privacy" />} />
        <Route path="/terms" element={<SiteInfo path="/terms" />} />
        <Route path="/contact" element={<SiteInfo path="/contact" />} />
        <Route path="/external" element={<SiteInfo path="/external" />} />
        <Route path="/bench" element={<Bench />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      <BottomNav />
      <AnalyticsTracker />
    </HashRouter>
  );
}

export function App() {
  const { phase, error, ignorePrivate } = useApp();
  useTheme();
  useEffect(() => {
    void useApp.getState().boot();
  }, []);
  switch (phase) {
    case 'loading':
      return (
        <main className="grid min-h-dvh place-items-center p-6">
          <p className="text-xl text-brand dark:text-[#9fd1bf]" role="status">
            {APP_NAME}{M.t07 /* を準備しています… */}</p>
        </main>
      );
    case 'error':
      return (
        <main className="mx-auto max-w-xl space-y-4 p-6">
          <AppTitle size="lg" logo />
          <Banner tone="alert">{M.t08 /* 起動できませんでした： */}{error}</Banner>
          <Button variant="primary" onClick={() => window.location.reload()}>
            {M.t09 /* 読み直す */}</Button>
        </main>
      );
    case 'private':
      return (
        <main className="mx-auto max-w-xl space-y-4 p-6">
          <AppTitle size="lg" logo />
          <Banner tone="warn">
            {M.t10 /* プライベートブラウズ（シークレットモード）のよう… */}</Banner>
          <Button onClick={ignorePrivate}>{M.t11 /* このまま試す（記録は残りません） */}</Button>
        </main>
      );
    case 'setup':
      return (
        <>
          <DemoBanner />
          <Setup />
        </>
      );
    case 'locked':
      return (
        <>
          <DemoBanner />
          <Lock />
        </>
      );
    case 'ready':
      return <Shell />;
  }
}
