import { useState } from 'react';
import { useApp } from '../app/state';
import { store } from '../app/services';
import { VaultError } from '../db/vault';
import { detectCapabilities } from '../lib/capabilities';
import { t } from '../messages/ja';
import { AppTitle } from '../ui/AppTitle';
import { Banner, Button, Card, Field, Toggle } from '../ui/kit';
import { setupText as M } from '../messages/screens/setup';

export function Setup() {
  const { afterUnlock, reregister, cancelReregister, reregisterAdmin } = useApp();
  /** 登録し直すとき（P16-02）：記録がすべて消えることを確かめてもらう */
  const [eraseOk, setEraseOk] = useState(false);
  const [name, setName] = useState('');
  const [pin, setPin] = useState('');
  const [pin2, setPin2] = useState('');
  const [agree, setAgree] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const caps = detectCapabilities();
  const blocked = caps.some((c) => c.required && !c.ok);

  async function submit() {
    setError(null);
    if (pin !== pin2) return setError(t.setup.pinMismatch);
    setBusy(true);
    try {
      const user = reregister ? await reregisterAdmin(name, pin) : await store.vault.setup(name, pin);
      await store.audit.append(user.id, 'user-add', user.id, reregister ? 'admin (re-register)' : 'admin (setup)');
      await afterUnlock(user);
    } catch (e) {
      setError(e instanceof VaultError ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto max-w-2xl space-y-4 p-4">
      <AppTitle size="xl" logo />
      <p>{t.setup.lead}</p>
      {reregister && (
        <Card className="space-y-3">
          <h2 className="text-lg font-bold">{M.t02 /* 登録し直す */}</h2>
          <Banner tone="alert">{M.t03 /* PINがわからないと…すべて消え、元に戻せません。 */}</Banner>
          <p className="text-sm">{M.t04 /* バックアップから戻せます */}</p>
          <Button onClick={cancelReregister}>← {M.t06 /* ロック画面に戻る */}</Button>
        </Card>
      )}
      <Card>
        <h2 className="mb-2 text-lg font-bold">{t.setup.envTitle}</h2>
        <ul className="space-y-1 text-sm">
          {caps.map((c) => (
            <li key={c.id} className="flex gap-2">
              <span aria-hidden>{c.ok ? '✅' : c.required ? '⛔' : '⚠️'}</span>
              <span>
                {c.label}
                {!c.ok && <span className="block text-xs text-ink/70 dark:text-white/70">{c.impact}</span>}
              </span>
            </li>
          ))}
        </ul>
      </Card>
      {blocked ? (
        <Banner tone="alert">{M.t01 /* このブラウザでは使えません。Chrome・Edg… */}</Banner>
      ) : (
        <Card>
          <h2 className="mb-3 text-lg font-bold">{t.setup.adminTitle}</h2>
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              void submit();
            }}
          >
            <Field label={t.setup.adminName} value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" required />
            <Field label={t.setup.pin} type="password" inputMode="numeric" value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/gu, ''))} autoComplete="new-password" required />
            <Field label={t.setup.pinAgain} type="password" inputMode="numeric" value={pin2} onChange={(e) => setPin2(e.target.value.replace(/\D/gu, ''))} autoComplete="new-password" required />
            <Banner tone="warn">{t.setup.pinNote}</Banner>
            <Toggle label={t.setup.agree} checked={agree} onChange={setAgree} />
            {reregister && <Toggle label={M.t05 /* この端末の記録がすべて消えることを理解しました */} checked={eraseOk} onChange={setEraseOk} />}
            {error && <Banner tone="alert">{error}</Banner>}
            <Button type="submit" variant="primary" size="lg" className="w-full" disabled={busy || !agree || (reregister && !eraseOk) || !name || pin.length < 6}>
              {busy ? t.common.loading : reregister ? M.t07 /* 記録を消して登録する */ : t.setup.start}
            </Button>
          </form>
        </Card>
      )}
    </main>
  );
}
