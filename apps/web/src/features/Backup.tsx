import { useState } from 'react';
import { store } from '../app/services';
import { useApp } from '../app/state';
import { FREE_PATIENT_LIMIT } from '../db/store';
import { backupInfo, download, exportBackup, importBackup, PASSPHRASE_MIN, passphraseLength, samePassphrase } from '../lib/backup';
import { fmtDateTime } from '../lib/hooks';
import { can } from '../lib/permissions';
import { Banner, Button, Card, Field, Page, Toggle } from '../ui/kit';
import { backupText as M } from '../messages/screens/backup';
import { fmt } from '../messages/ja';

/** 書き出し・読み込み（P6-17）。記録は端末の外へ送らず、ファイルとして手元に保存する */
export function Backup() {
  const { user, settings, updateSettings } = useApp();
  const [pass, setPass] = useState('');
  const [pass2, setPass2] = useState('');
  const [file, setFile] = useState<Uint8Array | null>(null);
  const [filePass, setFilePass] = useState('');
  const [msg, setMsg] = useState<{ tone: 'ok' | 'alert' | 'info'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  /** 合言葉を見える形で入れる（P15-05）。隠す欄（password）では日本語を入力できない端末が多いので、既定は表示する */
  const [showPass, setShowPass] = useState(true);
  const passType = showPass ? 'text' : 'password';
  /** 日本語入力の変換中の自動修正・予測を止める */
  const passAttrs = { type: passType, autoCapitalize: 'off', autoCorrect: 'off', spellCheck: false } as const;
  if (!can(user, 'backup')) return <Page title={M.t01 /* 書き出し・読み込み */}><Banner tone="alert">{M.t02 /* 管理者だけが使えます */}</Banner></Page>;

  async function doExport() {
    if (!samePassphrase(pass, pass2)) return setMsg({ tone: 'alert', text: M.t03 /* 合言葉が一致しません */ });
    setBusy(true);
    setMsg({ tone: 'info', text: M.t04 /* 暗号化しています… */ });
    try {
      const now = new Date();
      const blob = await exportBackup(store, pass, now);
      const ymd = now.toISOString().slice(0, 10).replaceAll('-', '');
      download(blob, `yorisoi-backup-${ymd}.yrsb`);
      await updateSettings({ lastBackupAt: now.getTime() });
      await store.audit.append(user!.id, 'export');
      setPass('');
      setPass2('');
      setMsg({ tone: 'ok', text: M.t05 /* 書き出しました。ファイルと合言葉は別々の安全な場… */ });
    } catch (e) {
      setMsg({ tone: 'alert', text: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(false);
    }
  }

  async function doImport() {
    if (!file) return;
    if (!window.confirm(M.t06 /* 読み込むと、同じ記録はファイルの内容で上書きされ… */)) return;
    setBusy(true);
    setMsg({ tone: 'info', text: M.t07 /* 読み込んでいます… */ });
    try {
      const counts = await importBackup(store, filePass, file);
      // 無料プランの「有効」の上限を超えた分は「閲覧のみ」にする
      const active = (await store.patients.all()).filter((p) => p.status === 'active').sort((a, b) => b.lastSeenAt - a.lastSeenAt);
      for (const p of active.slice(FREE_PATIENT_LIMIT)) await store.patients.put({ ...p, status: 'readonly' });
      await store.audit.append(user!.id, 'import', undefined, JSON.stringify(counts));
      setFile(null);
      setFilePass('');
      setMsg({ tone: 'ok', text: fmt(M.t08 /* 読み込みました（患者 {0}名、対話 {1}件） */, counts.patients, counts.sessions) });
    } catch (e) {
      setMsg({ tone: 'alert', text: e instanceof Error && e.name === 'DecryptError' ? M.t09 /* 合言葉が違うか、ファイルが壊れています */ : e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Page title={M.t01 /* 書き出し・読み込み */}>
      {msg && <Banner tone={msg.tone}>{msg.text}</Banner>}
      <Card className="space-y-3">
        <h2 className="text-lg font-bold">{M.t10 /* 書き出す（バックアップ） */}</h2>
        <p className="text-sm">
          {M.t11 /* この端末の記録（患者・心のツボ・履歴など）を、合… */}{settings.lastBackupAt && <span className="block">{M.t12 /* 前回： */}{fmtDateTime(settings.lastBackupAt)}</span>}
        </p>
        <Field label={M.t13 /* 合言葉（8文字以上） */} hint={M.t22 /* ひらがな・カタカナ・漢字などの日本語でも登録できます */} {...passAttrs} value={pass} onChange={(e) => setPass(e.target.value)} autoComplete="new-password" />
        <Field label={M.t14 /* 合言葉（もう一度） */} {...passAttrs} value={pass2} onChange={(e) => setPass2(e.target.value)} autoComplete="new-password" />
        <Toggle label={M.t23 /* 合言葉を表示する（隠すと日本語を入力できない端末があります） */} checked={showPass} onChange={setShowPass} />
        <Banner tone="warn">{M.t15 /* 合言葉を忘れると、ファイルは誰にも開けません。 */}</Banner>
        <Button variant="primary" disabled={busy || passphraseLength(pass) < PASSPHRASE_MIN} onClick={() => void doExport()}>
          {M.t16 /* 書き出す */}</Button>
      </Card>
      <Card className="space-y-3">
        <h2 className="text-lg font-bold">{M.t17 /* 読み込む */}</h2>
        <label className="block">
          <span className="mb-1 block text-sm font-bold">{M.t18 /* バックアップのファイル（.yrsb） */}</span>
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
                setMsg({ tone: 'info', text: fmt(M.t19 /* {0} に書き出したファイルです */, new Date(info.createdAt).toLocaleString('ja-JP')) });
              } catch {
                setFile(null);
                setMsg({ tone: 'alert', text: M.t20 /* このアプリのバックアップではありません */ });
              }
            }}
          />
        </label>
        <Field label={M.t21 /* 合言葉 */} {...passAttrs} value={filePass} onChange={(e) => setFilePass(e.target.value)} autoComplete="off" />
        <Button variant="primary" disabled={busy || !file || !filePass} onClick={() => void doImport()}>
          {M.t17 /* 読み込む */}</Button>
      </Card>
    </Page>
  );
}
