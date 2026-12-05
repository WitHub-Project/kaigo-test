import { useState } from 'react';
import { store } from '../app/services';
import { useApp } from '../app/state';
import { FREE_PATIENT_LIMIT } from '../db/store';
import { backupInfo, download, exportBackup, importBackup } from '../lib/backup';
import { fmtDateTime } from '../lib/hooks';
import { can } from '../lib/permissions';
import { Banner, Button, Card, Field, Page } from '../ui/kit';

/** 書き出し・読み込み（P6-17）。記録は端末の外へ送らず、ファイルとして手元に保存する */
export function Backup() {
  const { user, settings, updateSettings } = useApp();
  const [pass, setPass] = useState('');
  const [pass2, setPass2] = useState('');
  const [file, setFile] = useState<Uint8Array | null>(null);
  const [filePass, setFilePass] = useState('');
  const [msg, setMsg] = useState<{ tone: 'ok' | 'alert' | 'info'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  if (!can(user, 'backup')) return <Page title="書き出し・読み込み"><Banner tone="alert">管理者だけが使えます</Banner></Page>;

  async function doExport() {
    if (pass !== pass2) return setMsg({ tone: 'alert', text: '合言葉が一致しません' });
    setBusy(true);
    setMsg({ tone: 'info', text: '暗号化しています…' });
    try {
      const now = new Date();
      const blob = await exportBackup(store, pass, now);
      const ymd = now.toISOString().slice(0, 10).replaceAll('-', '');
      download(blob, `yorisoi-backup-${ymd}.yrsb`);
      await updateSettings({ lastBackupAt: now.getTime() });
      await store.audit.append(user!.id, 'export');
      setPass('');
      setPass2('');
      setMsg({ tone: 'ok', text: '書き出しました。ファイルと合言葉は別々の安全な場所に保管してください。' });
    } catch (e) {
      setMsg({ tone: 'alert', text: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(false);
    }
  }

  async function doImport() {
    if (!file) return;
    if (!window.confirm('読み込むと、同じ記録はファイルの内容で上書きされます。続けますか？')) return;
    setBusy(true);
    setMsg({ tone: 'info', text: '読み込んでいます…' });
    try {
      const counts = await importBackup(store, filePass, file);
      // 無料プランの「有効」の上限を超えた分は「閲覧のみ」にする
      const active = (await store.patients.all()).filter((p) => p.status === 'active').sort((a, b) => b.lastSeenAt - a.lastSeenAt);
      for (const p of active.slice(FREE_PATIENT_LIMIT)) await store.patients.put({ ...p, status: 'readonly' });
      await store.audit.append(user!.id, 'import', undefined, JSON.stringify(counts));
      setFile(null);
      setFilePass('');
      setMsg({ tone: 'ok', text: `読み込みました（患者 ${counts.patients}名、対話 ${counts.sessions}件）` });
    } catch (e) {
      setMsg({ tone: 'alert', text: e instanceof Error && e.name === 'DecryptError' ? '合言葉が違うか、ファイルが壊れています' : e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Page title="書き出し・読み込み">
      {msg && <Banner tone={msg.tone}>{msg.text}</Banner>}
      <Card className="space-y-3">
        <h2 className="text-lg font-bold">書き出す（バックアップ）</h2>
        <p className="text-sm">
          この端末の記録（患者・心のツボ・履歴など）を、合言葉で暗号化した1つのファイルに保存します。端末の故障や機種変更に備えて、週に1回の書き出しをおすすめします。
          {settings.lastBackupAt && <span className="block">前回：{fmtDateTime(settings.lastBackupAt)}</span>}
        </p>
        <Field label="合言葉（8文字以上）" type="password" value={pass} onChange={(e) => setPass(e.target.value)} autoComplete="new-password" />
        <Field label="合言葉（もう一度）" type="password" value={pass2} onChange={(e) => setPass2(e.target.value)} autoComplete="new-password" />
        <Banner tone="warn">合言葉を忘れると、ファイルは誰にも開けません。</Banner>
        <Button variant="primary" disabled={busy || pass.length < 8} onClick={() => void doExport()}>
          書き出す
        </Button>
      </Card>
      <Card className="space-y-3">
        <h2 className="text-lg font-bold">読み込む</h2>
        <label className="block">
          <span className="mb-1 block text-sm font-bold">バックアップのファイル（.yrsb）</span>
          <input
            type="file"
            accept=".yrsb,application/octet-stream"
            className="block w-full text-sm"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (!f) return setFile(null);
              const bytes = new Uint8Array(await f.arrayBuffer());
              try {
                const info = backupInfo(bytes);
                setFile(bytes);
                setMsg({ tone: 'info', text: `${new Date(info.createdAt).toLocaleString('ja-JP')} に書き出したファイルです` });
              } catch {
                setFile(null);
                setMsg({ tone: 'alert', text: 'このアプリのバックアップではありません' });
              }
            }}
          />
        </label>
        <Field label="合言葉" type="password" value={filePass} onChange={(e) => setFilePass(e.target.value)} autoComplete="off" />
        <Button variant="primary" disabled={busy || !file || !filePass} onClick={() => void doImport()}>
          読み込む
        </Button>
      </Card>
    </Page>
  );
}
