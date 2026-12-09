import { useEffect, useState } from 'react';
import { useApp } from '../app/state';
import { store } from '../app/services';
import type { UserRec } from '../db/types';
import { VaultError } from '../db/vault';
import { t } from '../messages/ja';
import { AppTitle } from '../ui/AppTitle';
import { Banner, Button, Card } from '../ui/kit';
import { PinPad } from '../ui/PinPad';
import { lockText as M } from '../messages/screens/lock';
import { fmt } from '../messages/ja';

const ROLE: Record<UserRec['role'], string> = { admin: M.t01 /* 管理者 */, staff: M.t02 /* スタッフ */, family: M.t03 /* 家族 */ };

export function Lock() {
  const { afterUnlock, startReregister } = useApp();
  const [users, setUsers] = useState<UserRec[]>([]);
  const [selected, setSelected] = useState<UserRec | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void store.vault.listUsers().then((u) => {
      setUsers(u);
      if (u.length === 1) setSelected(u[0]!);
    });
  }, []);

  async function unlock(pin: string) {
    if (!selected) return;
    setBusy(true);
    setError(null);
    try {
      const u = await store.vault.unlock(selected.id, pin);
      await afterUnlock(u);
    } catch (e) {
      if (e instanceof VaultError && e.retryAt) {
        setError(fmt(M.t04 /* {0}（{1} 以降） */, e.message, new Date(e.retryAt).toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit' })));
      } else setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto max-w-md space-y-4 p-4">
      <AppTitle size="lg" logo />
      <p className="text-lg">🔒 {t.lock.title}</p>
      {selected ? (
        // 選んだら利用者の一覧を畳む（P16-02）
        <Card className="flex items-center justify-between gap-3">
          <div>
            <p className="text-sm text-ink/75 dark:text-white/75">{M.t07 /* 選んだ利用者 */}</p>
            <p className="text-lg font-bold">
              {selected.displayName}
              <span className="text-xs font-normal">（{ROLE[selected.role]}）</span>
            </p>
          </div>
          {users.length > 1 && (
            <Button size="sm" onClick={() => (setSelected(null), setError(null))}>
              ▼ {M.t08 /* 利用者を変える */}
            </Button>
          )}
        </Card>
      ) : (
        <Card>
          <h2 className="mb-2 font-bold">{t.lock.choose}</h2>
          <div className="flex flex-wrap gap-2">
            {users.map((u) => (
              <Button key={u.id} onClick={() => setSelected(u)}>
                {u.displayName}
                <span className="text-xs font-normal">（{ROLE[u.role]}）</span>
              </Button>
            ))}
          </div>
        </Card>
      )}
      {selected && (
        <Card>
          <PinPad label={fmt(M.t05 /* {0}さんの{1} */, selected.displayName, t.lock.enterPin)} onSubmit={(p) => void unlock(p)} busy={busy} />
        </Card>
      )}
      {error && <Banner tone="alert">{error}</Banner>}
      <p className="text-sm text-ink/70 dark:text-white/70">{t.lock.forgot}</p>
      {/* 管理者がPINを忘れたら、記録を消して登録し直す（P16-02）。押しただけでは消さず、登録の画面で確かめる */}
      <button type="button" className="whitespace-pre-line text-left text-sm font-bold text-brand underline dark:text-[#9fd1bf]" onClick={startReregister}>
        {M.t06 /* 管理者がPINを忘れた時は、再度ご登録してください。 */}
      </button>
    </main>
  );
}
