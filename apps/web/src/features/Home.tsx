import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useApp } from '../app/state';
import { store } from '../app/services';
import { DAY } from '../db/store';
import { useLoad } from '../lib/hooks';
import { can } from '../lib/permissions';
import { t } from '../messages/ja';
import { Banner, Button, Card, NavTile } from '../ui/kit';
import { InstallCard } from './InstallCard';
import { ModelCard } from './Models';

export function Home() {
  const nav = useNavigate();
  const { user, patientId, settings } = useApp();
  const { data: patient } = useLoad(() => (patientId ? store.patients.get(patientId) : Promise.resolve(undefined)), [patientId]);
  const [now] = useState(() => Date.now());
  const backupDue = can(user, 'backup') && (!settings.lastBackupAt || now - settings.lastBackupAt > 7 * DAY);
  const usable = patient && patient.status === 'active' && can(user, 'support', patient.id);

  return (
    <main className="mx-auto max-w-3xl space-y-4 p-4 pb-28">
      <Card className="flex items-center justify-between gap-3">
        <div>
          <p className="text-sm text-ink/75 dark:text-white/75">選択中の方</p>
          <p className="text-2xl font-bold">{patient ? `${patient.callName}さん` : t.home.noPatient}</p>
          {patient && patient.status !== 'active' && <p className="text-sm text-alert">「有効」ではないため、聞き取りはできません</p>}
        </div>
        <Button onClick={() => nav('/patients')}>{t.home.choosePatient}</Button>
      </Card>

      <Button variant="primary" size="xl" className="w-full" disabled={!usable} onClick={() => nav('/support')}>
        🎙️ {t.home.start}
      </Button>

      <div className="grid grid-cols-2 gap-3">
        <NavTile to="/quick" title={t.home.quick} sub={t.home.quickSub} icon="👆" />
        <NavTile to="/consult" title={t.home.consult} sub="声やキーワードで相談" icon="💬" />
        <NavTile to="/cases" title={t.home.cases} sub="場面ごとの対応" icon="📖" />
        <NavTile to="/history" title="履歴" sub="対話の記録" icon="🗂️" />
        {can(user, 'dashboard') && <NavTile to="/dashboard" title="振り返り" sub="訴えの傾向・効いた声かけ" icon="📊" />}
        <NavTile to="/print" title="印刷" sub="申し送り用の1枚" icon="🖨️" />
      </div>
      <p className="text-center text-sm">
        <Link to="/help" className="underline">
          使い方とよくある質問
        </Link>
      </p>

      {backupDue && (
        <Banner tone="warn">
          {t.home.backupDue}{' '}
          <button type="button" className="font-bold underline" onClick={() => nav('/backup')}>
            書き出す
          </button>
        </Banner>
      )}
      <ModelCard compact />
      <InstallCard />
    </main>
  );
}
