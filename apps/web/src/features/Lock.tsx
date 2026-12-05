import { useEffect, useState } from 'react';
import { useApp } from '../app/state';
import { store } from '../app/services';
import type { UserRec } from '../db/types';
import { VaultError } from '../db/vault';
import { APP_NAME, t } from '../messages/ja';
import { Banner, Button, Card } from '../ui/kit';
import { PinPad } from '../ui/PinPad';
import { lockText as M } from '../messages/screens/lock';
import { fmt } from '../messages/ja';

const ROLE: Record<UserRec['role'], string> = { admin: M.t01 /* 管理者 */, staff: M.t02 /* スタッフ */, family: M.t03 /* 家族 */ };

export function Lock() {
  const afterUnlock = useApp((s) => s.afterUnlock);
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
      <h1 className="text-2xl font-bold text-brand dark:text-[#9fd1bf]">{APP_NAME}</h1>
      <p className="text-lg">🔒 {t.lock.title}</p>
      <Card>
        <h2 className="mb-2 font-bold">{t.lock.choose}</h2>
        <div className="flex flex-wrap gap-2">
          {users.map((u) => (
            <Button key={u.id} variant={selected?.id === u.id ? 'primary' : 'secondary'} onClick={() => setSelected(u)} aria-pressed={selected?.id === u.id}>
              {u.displayName}
              <span className="text-xs font-normal">（{ROLE[u.role]}）</span>
            </Button>
          ))}
        </div>
      </Card>
      {selected && (
        <Card>
          <PinPad label={fmt(M.t05 /* {0}さんの{1} */, selected.displayName, t.lock.enterPin)} onSubmit={(p) => void unlock(p)} busy={busy} />
        </Card>
      )}
      {error && <Banner tone="alert">{error}</Banner>}
      <p className="text-sm text-ink/70 dark:text-white/70">{t.lock.forgot}</p>
    </main>
  );
}
