import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useApp } from '../app/state';
import { store } from '../app/services';
import { DAY } from '../db/store';
import { useLoad } from '../lib/hooks';
import { can } from '../lib/permissions';
import { t } from '../messages/ja';
import { Banner, Button, Card, NavTile } from '../ui/kit';
import { FirstSteps } from './Help';
import { InstallCard } from './InstallCard';
import { ModelCard } from './Models';
import { SiteInfoLinks } from './SiteInfo';
import { homeText as M } from '../messages/screens/home';
import { naviText } from '../messages/screens/navi';
import { fmt } from '../messages/ja';

export function Home() {
  const nav = useNavigate();
  const { user, patientId, settings, updateSettings } = useApp();
  const { data: patient } = useLoad(() => (patientId ? store.patients.get(patientId) : Promise.resolve(undefined)), [patientId]);
  const [now] = useState(() => Date.now());
  const backupDue = can(user, 'backup') && (!settings.lastBackupAt || now - settings.lastBackupAt > 7 * DAY);
  const usable = patient && patient.status === 'active' && can(user, 'support', patient.id);

  return (
    <main className="mx-auto max-w-3xl space-y-4 p-4 pb-28">
      {!settings.onboardingDone && <FirstSteps onMore={() => nav('/help')} onClose={() => void updateSettings({ onboardingDone: true })} />}
      <Card className="flex items-center justify-between gap-3">
        <div>
          <p className="text-sm text-ink/75 dark:text-white/75">{M.t01 /* 選択中の方 */}</p>
          <p className="text-2xl font-bold">{patient ? fmt(M.t02 /* {0}さん */, patient.callName) : t.home.noPatient}</p>
          {patient && patient.status !== 'active' && <p className="text-sm text-alert">{M.t03 /* 「有効」ではないため、聞き取りはできません */}</p>}
        </div>
        <Button onClick={() => nav('/patients')}>{t.home.choosePatient}</Button>
      </Card>

      <Button variant="primary" size="xl" className="w-full" disabled={!usable} onClick={() => nav('/support')}>
        🎙️ {t.home.start}
      </Button>

      <div className="grid grid-cols-2 gap-3">
        <NavTile to="/quick" title={t.home.quick} sub={t.home.quickSub} icon="👆" />
        <NavTile to="/consult" title={t.home.consult} sub={M.t04 /* 声やキーワードで相談 */} icon="💬" />
        <NavTile to="/cases" title={t.home.cases} sub={M.t05 /* 場面ごとの対応 */} icon="📖" />
        <NavTile to="/history" title={M.t06 /* 履歴 */} sub={M.t07 /* 対話の記録 */} icon="🗂️" />
        {can(user, 'dashboard') && <NavTile to="/dashboard" title={M.t08 /* 振り返り */} sub={M.t09 /* 訴えの傾向・効いた声かけ */} icon="📊" />}
        <NavTile to="/print" title={M.t10 /* 印刷 */} sub={M.t11 /* 申し送り用の1枚 */} icon="🖨️" />
      </div>
      {/* 知って得する！お役立ちナビ（P14-06）。記事は後日載せる */}
      <NavTile to="/navi" title={naviText.title} sub={naviText.homeSub} icon="💡" />
      <p className="text-center text-sm">
        <Link to="/help" className="underline">
          {M.t12 /* 使い方とよくある質問 */}</Link>
      </p>
      {/* このサイトについて・プライバシーポリシー・サイト利用規約・お問い合わせ（P18-03。番号なし：P19-01） */}
      <SiteInfoLinks />

      {backupDue && (
        <Banner tone="warn">
          {t.home.backupDue}{' '}
          <button type="button" className="font-bold underline" onClick={() => nav('/backup')}>
            {M.t13 /* 書き出す */}</button>
        </Banner>
      )}
      <ModelCard compact />
      <InstallCard />
    </main>
  );
}
