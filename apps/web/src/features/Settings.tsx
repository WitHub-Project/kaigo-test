import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { store } from '../app/services';
import { useApp } from '../app/state';
import { formatBytes, requestPersistence, storageStatus, type StorageStatus } from '../db/storage';
import type { Role, UserRec } from '../db/types';
import { VaultError } from '../db/vault';
import { detectCapabilities } from '../lib/capabilities';
import { download } from '../lib/backup';
import { fmtDateTime, useLoad } from '../lib/hooks';
import { can } from '../lib/permissions';
import { t } from '../messages/ja';
import { Banner, Button, Card, Chip, Field, Modal, Page, Select, TextArea } from '../ui/kit';
import { facilityNoteId } from './FacilityNote';
import { ModelCard } from './Models';

const ROLE_LABEL: Record<Role, string> = { admin: '管理者', staff: 'スタッフ', family: '家族' };

export function Settings() {
  const { user, settings, updateSettings, content } = useApp();
  const [mics, setMics] = useState<MediaDeviceInfo[]>([]);
  const [storage, setStorage] = useState<StorageStatus | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    void navigator.mediaDevices?.enumerateDevices().then((d) => setMics(d.filter((x) => x.kind === 'audioinput' && x.deviceId)));
    void storageStatus().then(setStorage);
  }, []);
  const save = async (patch: Parameters<typeof updateSettings>[0]) => {
    await updateSettings(patch);
    if (user) await store.audit.append(user.id, 'settings', undefined, Object.keys(patch).join(','));
  };
  if (!content) return null;
  const c = content.bundle;
  const isAdmin = user?.role === 'admin';

  return (
    <Page title="設定">
      {msg && <Banner tone="ok">{msg}</Banner>}

      <Card className="space-y-3">
        <h2 className="text-lg font-bold">表示</h2>
        <Select
          label="配色"
          value={settings.theme}
          onChange={(v) => void save({ theme: v })}
          options={[
            { value: 'system', label: '端末に合わせる' },
            { value: 'light', label: '明るい' },
            { value: 'dark', label: '暗い（夜勤向け）' },
          ]}
        />
      </Card>

      <Card className="space-y-3">
        <h2 className="text-lg font-bold">聞き取り</h2>
        <Select
          label="「話す（介護者）」ボタン"
          value={settings.talkMode}
          onChange={(v) => void save({ talkMode: v })}
          options={[
            { value: 'hold', label: '押している間だけ' },
            { value: 'toggle', label: 'タップで切り替え' },
          ]}
        />
        <Select
          label="「アシスト（復唱）」ボタン"
          value={settings.assistMode}
          onChange={(v) => void save({ assistMode: v })}
          options={[
            { value: 'hold', label: '押している間だけ' },
            { value: 'toggle', label: 'タップで切り替え' },
          ]}
        />
        <Select
          label="話の区切り（無音の長さ）"
          value={String(settings.endSilenceMs)}
          onChange={(v) => void save({ endSilenceMs: Number(v) })}
          options={[600, 800, 1000, 1300].map((ms) => ({ value: String(ms), label: `${(ms / 1000).toFixed(1)}秒${ms === 800 ? '（標準）' : ms > 800 ? '（ゆっくり話す方に）' : '（短め）'}` }))}
        />
        <Select
          label="マイク"
          value={settings.micDeviceId ?? ''}
          onChange={(v) => void save({ micDeviceId: v || undefined })}
          options={[{ value: '', label: '既定のマイク' }, ...mics.map((m, i) => ({ value: m.deviceId, label: m.label || `マイク ${i + 1}` }))]}
        />
        <p className="text-xs text-ink/60 dark:text-white/60">音声は端末の中で文字にし、録音は保存しません。</p>
      </Card>

      <Card className="space-y-3">
        <h2 className="text-lg font-bold">クイック入力のボタン</h2>
        <div className="flex flex-wrap gap-2">
          {c.categories
            .filter((x) => !x.emergency)
            .map((x) => {
              const on = settings.quickButtons.some((b) => b.categoryId === x.id);
              return (
                <Chip
                  key={x.id}
                  selected={on}
                  onClick={() =>
                    void save({
                      quickButtons: on
                        ? settings.quickButtons.filter((b) => b.categoryId !== x.id)
                        : [...settings.quickButtons, { categoryId: x.id, label: c.quickButtons.find((q) => q.categoryId === x.id)?.label ?? x.displayName }],
                    })
                  }
                >
                  {x.displayName}
                </Chip>
              );
            })}
        </div>
        <Button size="sm" variant="ghost" onClick={() => void save({ quickButtons: c.quickButtons })}>
          はじめの並びに戻す
        </Button>
      </Card>

      <ModelCard />

      <Card className="space-y-3">
        <h2 className="text-lg font-bold">安全</h2>
        <Select
          label="自動ロック（操作がないとき）"
          value={String(settings.autoLockMinutes)}
          onChange={(v) => void save({ autoLockMinutes: Number(v) })}
          options={[1, 3, 5, 10, 15].map((m) => ({ value: String(m), label: `${m}分` }))}
        />
        <p className="text-xs text-ink/60 dark:text-white/60">聞き取り中は自動ロックしません。</p>
        <ChangePin />
      </Card>

      {can(user, 'users') && <Users />}

      {isAdmin && (
        <Card className="space-y-3">
          <h2 className="text-lg font-bold">保存期間</h2>
          <Select
            label="発話の文字・相談の記録を残す期間"
            value={String(settings.retentionDays)}
            onChange={(v) => void save({ retentionDays: Number(v) })}
            options={[30, 90, 180, 365].map((d) => ({ value: String(d), label: `${d}日` }))}
          />
          <p className="text-xs text-ink/60 dark:text-white/60">期間を過ぎた記録は起動時に消します（虐待の疑いなど、削除できない記録は残ります）。</p>
          <Button
            size="sm"
            onClick={async () => {
              const r = await store.applyRetention(settings.retentionDays, Date.now());
              await store.audit.append(user!.id, 'retention', undefined, JSON.stringify(r));
              setMsg(`古い記録を消しました（発話 ${r.utterances}件、相談 ${r.consultLogs}件、対話 ${r.sessions}件）`);
            }}
          >
            今すぐ整理する
          </Button>
        </Card>
      )}

      {can(user, 'facility-settings') && <FacilityNotes />}

      <Card className="space-y-2">
        <h2 className="text-lg font-bold">記録</h2>
        {can(user, 'backup') && (
          <Link to="/backup" className="block font-bold text-brand underline dark:text-[#9fd1bf]">
            書き出し・読み込み（バックアップ）
          </Link>
        )}
        {can(user, 'nomatch-export') && <NoMatchExport />}
        {can(user, 'audit') && <AuditView />}
      </Card>

      <Card className="space-y-2">
        <h2 className="text-lg font-bold">この端末</h2>
        {storage && (
          <p className="text-sm">
            使用量 {formatBytes(storage.usage)}／{formatBytes(storage.quota)}
            {storage.persisted ? '保存は永続化されています' : '保存は永続化されていません'}
            {storage.low && <span className="block text-alert">空きが少なくなっています</span>}
          </p>
        )}
        {storage && !storage.persisted && (
          <Button size="sm" onClick={() => void requestPersistence().then(() => storageStatus().then(setStorage))}>
            永続化を求める
          </Button>
        )}
        <details>
          <summary className="cursor-pointer text-sm font-bold">動作環境</summary>
          <ul className="mt-2 space-y-1 text-sm">
            {detectCapabilities().map((x) => (
              <li key={x.id}>
                {x.ok ? '✅' : '⚠️'} {x.label}
                {!x.ok && <span className="block text-xs">{x.impact}</span>}
              </li>
            ))}
          </ul>
        </details>
      </Card>

      <Card className="space-y-1 text-sm">
        <h2 className="text-lg font-bold">このアプリについて</h2>
        <p>
          コンテンツの版 {c.contentVersion}（{c.channel === 'demo' ? 'デモ・監修前の原案を含む' : '監修済み'}）
          {content.verified ? '・署名を確認済み' : ''}
        </p>
        <p>
          <Link to="/help" className="font-bold text-brand underline dark:text-[#9fd1bf]">
            使い方とよくある質問
          </Link>
        </p>
        <p>
          <a className="underline" href={`${import.meta.env.BASE_URL}licenses.html`}>
            ライセンス
          </a>
        </p>
      </Card>
    </Page>
  );
}

function ChangePin() {
  const [open, setOpen] = useState(false);
  const [oldPin, setOld] = useState('');
  const [pin, setPin] = useState('');
  const [pin2, setPin2] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const { user } = useApp();
  return (
    <>
      <Button size="sm" onClick={() => setOpen(true)}>
        PINを変える
      </Button>
      <Modal open={open} onClose={() => setOpen(false)} title="PINを変える">
        <form
          className="space-y-3"
          onSubmit={async (e) => {
            e.preventDefault();
            if (pin !== pin2) return setErr(t.setup.pinMismatch);
            try {
              await store.vault.changePin(oldPin, pin);
              await store.audit.append(user!.id, 'pin-change', user!.id);
              setOpen(false);
              setOld('');
              setPin('');
              setPin2('');
            } catch (x) {
              setErr(x instanceof VaultError ? x.message : String(x));
            }
          }}
        >
          <Field label="今のPIN" type="password" inputMode="numeric" value={oldPin} onChange={(e) => setOld(e.target.value)} />
          <Field label="新しいPIN（6桁以上）" type="password" inputMode="numeric" value={pin} onChange={(e) => setPin(e.target.value)} />
          <Field label="新しいPIN（もう一度）" type="password" inputMode="numeric" value={pin2} onChange={(e) => setPin2(e.target.value)} />
          {err && <Banner tone="alert">{err}</Banner>}
          <Button type="submit" variant="primary">
            {t.common.save}
          </Button>
        </form>
      </Modal>
    </>
  );
}

function Users() {
  const { user } = useApp();
  const { data: users, reload } = useLoad(() => store.vault.listUsers(), []);
  const { data: patients } = useLoad(() => store.patients.all(), []);
  const [open, setOpen] = useState<null | 'add' | { reset: UserRec }>(null);
  const [name, setName] = useState('');
  const [role, setRole] = useState<Role>('staff');
  const [pin, setPin] = useState('');
  const [adminPin, setAdminPin] = useState('');
  const [pids, setPids] = useState<string[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const close = () => {
    setOpen(null);
    setName('');
    setPin('');
    setAdminPin('');
    setPids([]);
    setErr(null);
  };
  return (
    <Card className="space-y-3">
      <h2 className="text-lg font-bold">利用者</h2>
      <ul className="divide-y divide-black/5 dark:divide-white/10">
        {users?.map((u) => (
          <li key={u.id} className="flex flex-wrap items-center gap-2 py-2">
            <span className="flex-1">
              {u.displayName}（{ROLE_LABEL[u.role]}）
              {u.role === 'family' && <span className="block text-xs">見られる方：{patients?.filter((p) => u.patientIds.includes(p.id)).map((p) => p.callName).join('、') || 'なし'}</span>}
            </span>
            <Button size="sm" variant="ghost" onClick={() => setOpen({ reset: u })}>
              PINを再設定
            </Button>
            {u.id !== user?.id && (
              <Button
                size="sm"
                variant="ghost"
                onClick={async () => {
                  if (!window.confirm(`${u.displayName}さんを利用者から外します。よろしいですか？`)) return;
                  await store.vault.removeUser(u.id);
                  await store.audit.append(user!.id, 'user-remove', u.id);
                  reload();
                }}
              >
                外す
              </Button>
            )}
          </li>
        ))}
      </ul>
      <Button size="sm" variant="primary" onClick={() => setOpen('add')}>
        ＋ 利用者を追加
      </Button>
      <Modal open={open !== null} onClose={close} title={open === 'add' ? '利用者を追加' : 'PINを再設定'}>
        <form
          className="space-y-3"
          onSubmit={async (e) => {
            e.preventDefault();
            try {
              if (open === 'add') {
                const u = await store.vault.addUser(adminPin, { displayName: name, role, pin, patientIds: role === 'family' ? pids : [] });
                await store.audit.append(user!.id, 'user-add', u.id, role);
              } else if (open && typeof open === 'object') {
                await store.vault.resetPin(adminPin, open.reset.id, pin);
                await store.audit.append(user!.id, 'pin-change', open.reset.id, 'reset');
              }
              close();
              reload();
            } catch (x) {
              setErr(x instanceof VaultError ? x.message : String(x));
            }
          }}
        >
          {open === 'add' && (
            <>
              <Field label="お名前（表示用）" value={name} onChange={(e) => setName(e.target.value)} required />
              <Select
                label="役割"
                value={role}
                onChange={setRole}
                options={(['staff', 'family', 'admin'] as const).map((r) => ({ value: r, label: ROLE_LABEL[r] }))}
              />
              {role === 'family' && (
                <fieldset>
                  <legend className="mb-1 text-sm font-bold">見られる方</legend>
                  <div className="flex flex-wrap gap-2">
                    {patients?.map((p) => (
                      <Chip key={p.id} selected={pids.includes(p.id)} onClick={() => setPids(pids.includes(p.id) ? pids.filter((x) => x !== p.id) : [...pids, p.id])}>
                        {p.callName}
                      </Chip>
                    ))}
                  </div>
                </fieldset>
              )}
            </>
          )}
          <Field label="新しいPIN（6桁以上）" type="password" inputMode="numeric" value={pin} onChange={(e) => setPin(e.target.value)} autoComplete="new-password" required />
          <Field label="あなた（管理者）のPIN" type="password" inputMode="numeric" value={adminPin} onChange={(e) => setAdminPin(e.target.value)} autoComplete="off" required />
          {err && <Banner tone="alert">{err}</Banner>}
          <Button type="submit" variant="primary">
            {t.common.save}
          </Button>
        </form>
      </Modal>
    </Card>
  );
}

function FacilityNotes() {
  const { user } = useApp();
  const { data: cur, reload } = useLoad(() => store.facilityNotes.get(facilityNoteId(null)), []);
  const [text, setText] = useState<string | null>(null);
  return (
    <Card className="space-y-3">
      <h2 className="text-lg font-bold">施設のメモ</h2>
      <p className="text-xs text-ink/60 dark:text-white/60">緊急時の連絡先や施設の方針など。この端末の中にだけ保存します。</p>
      <TextArea label="内容" value={text ?? cur?.text ?? ''} onChange={setText} rows={4} />
      <Button
        size="sm"
        variant="primary"
        disabled={text === null}
        onClick={async () => {
          await store.facilityNotes.put({ id: facilityNoteId(null), text: text ?? '', updatedBy: user!.id, updatedAt: Date.now() });
          setText(null);
          reload();
        }}
      >
        {t.common.save}
      </Button>
    </Card>
  );
}

/** 合う文がなかった記録の書き出し（5.4）：場面と日付だけで、発話の文字は含めない */
function NoMatchExport() {
  const { user } = useApp();
  return (
    <Button
      size="sm"
      onClick={async () => {
        const rows = await store.noMatch.all();
        const csv = ['date,kind,category', ...rows.map((r) => `${new Date(r.at).toISOString().slice(0, 10)},${r.kind},${r.categoryId ?? ''}`)].join('\n');
        download(new Blob([csv], { type: 'text/csv' }), 'yorisoi-nomatch.csv');
        await store.audit.append(user!.id, 'export', undefined, 'nomatch');
      }}
    >
      合う声かけがなかった記録を書き出す（CSV・発話の文字なし）
    </Button>
  );
}

function AuditView() {
  const [open, setOpen] = useState(false);
  const { data } = useLoad(async () => (open ? { list: await store.audit.list(), verify: await store.audit.verify(), users: await store.vault.listUsers() } : null), [open]);
  return (
    <>
      <Button size="sm" onClick={() => setOpen(true)}>
        監査ログを見る
      </Button>
      <Modal open={open} onClose={() => setOpen(false)} title="監査ログ" wide>
        {!data ? (
          t.common.loading
        ) : (
          <>
            <Banner tone={data.verify.ok ? 'ok' : 'alert'}>{data.verify.ok ? '改ざんは見つかりませんでした' : `${data.verify.brokenAt}件目以降が改ざんされている可能性があります`}</Banner>
            <table className="mt-3 w-full text-sm">
              <thead>
                <tr className="text-left">
                  <th>日時</th>
                  <th>利用者</th>
                  <th>操作</th>
                </tr>
              </thead>
              <tbody>
                {[...data.list]
                  .reverse()
                  .slice(0, 300)
                  .map((a) => (
                    <tr key={a.id} className="border-t border-black/5 dark:border-white/10">
                      <td className="whitespace-nowrap pr-2">{fmtDateTime(a.at)}</td>
                      <td className="pr-2">{data.users.find((u) => u.id === a.userId)?.displayName ?? '—'}</td>
                      <td>
                        {a.action}
                        {a.detail && <span className="text-xs text-ink/60 dark:text-white/60">（{a.detail}）</span>}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </>
        )}
      </Modal>
    </>
  );
}

