import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { YorisoiDB, PlaintextWriteError } from './schema';
import { DataStore, PATIENT_LIMIT, PatientLimitError } from './store';
import { LockedError } from './sealed-store';
import { VaultError } from './vault';
import type { Patient, UtteranceRec } from './types';

let n = 0;
const fastKdf = () => ({ alg: 'argon2id' as const, memoryKiB: 256, iterations: 1, parallelism: 1, salt: 'AAAAAAAAAAAAAAAAAAAAAA==' });
async function fresh(now = () => 1_800_000_000_000) {
  const db = new YorisoiDB(`test-${n++}`);
  const s = new DataStore(db, { kdf: fastKdf, now });
  await s.vault.setup('管理者', '246810');
  return s;
}
const patient = (id: string, status: Patient['status'] = 'active'): Patient => ({
  id,
  callName: `患者${id}`,
  defaultInputMethod: 'direct',
  flags: [],
  consent: { obtained: true, scope: '記録と候補の表示', by: '本人' },
  status,
  lastSeenAt: 0,
  createdAt: 0,
});

describe('暗号化した保存', () => {
  it('IndexedDB には索引の項目と暗号文しか残らない', async () => {
    const s = await fresh();
    await s.savePatient({ ...patient('p1'), hometown: '信州' });
    const raw = await s.db.patients.get('p1');
    expect(Object.keys(raw!).sort()).toEqual(['_enc', 'id', 'lastSeenAt', 'status']);
    expect(new TextDecoder().decode(raw!._enc)).not.toContain('信州');
    expect((await s.patients.get('p1'))!.hometown).toBe('信州');
  });

  it('平文の書き込みは守りで止める', async () => {
    const s = await fresh();
    await expect(s.db.patients.put({ id: 'x', _enc: new Uint8Array(1), callName: '平文' })).rejects.toBeInstanceOf(PlaintextWriteError);
    await expect(s.db.patients.put({ id: 'x' } as never)).rejects.toBeInstanceOf(PlaintextWriteError);
  });

  it('ロック中は読み書きできず、正しい PIN で戻る', async () => {
    const s = await fresh();
    await s.savePatient(patient('p1'));
    const me = s.vault.user!;
    s.vault.lock();
    await expect(s.patients.get('p1')).rejects.toBeInstanceOf(LockedError);
    await expect(s.vault.unlock(me.id, '111111')).rejects.toMatchObject({ code: 'bad-pin' });
    await s.vault.unlock(me.id, '246810');
    expect((await s.patients.get('p1'))!.callName).toBe('患者p1');
  });

  it('PIN を5回間違えると、しばらく試せない', async () => {
    let now = 1_800_000_000_000;
    const s = await fresh(() => now);
    const me = s.vault.user!;
    s.vault.lock();
    for (let i = 0; i < 4; i++) await expect(s.vault.unlock(me.id, '000001')).rejects.toMatchObject({ code: 'bad-pin' });
    await expect(s.vault.unlock(me.id, '000001')).rejects.toMatchObject({ code: 'locked-out' });
    await expect(s.vault.unlock(me.id, '246810')).rejects.toMatchObject({ code: 'locked-out' });
    now += 6 * 60 * 1000;
    await expect(s.vault.unlock(me.id, '246810')).resolves.toBeTruthy();
  });

  it('弱い PIN は使えない', async () => {
    const s = new DataStore(new YorisoiDB(`test-${n++}`), { kdf: fastKdf });
    await expect(s.vault.setup('a', '1234')).rejects.toBeInstanceOf(VaultError);
    await expect(s.vault.setup('a', '111111')).rejects.toBeInstanceOf(VaultError);
    await expect(s.vault.setup('a', '123456')).rejects.toBeInstanceOf(VaultError);
  });

  it('管理者が利用者を追加でき、その利用者の PIN で同じデータが読める。PIN の変更もできる', async () => {
    const s = await fresh();
    await s.savePatient(patient('p1'));
    const staff = await s.vault.addUser('246810', { displayName: '佐藤', role: 'staff', pin: '135792' });
    s.vault.lock();
    await s.vault.unlock(staff.id, '135792');
    expect((await s.patients.get('p1'))!.id).toBe('p1');
    await s.vault.changePin('135792', '975310');
    s.vault.lock();
    await expect(s.vault.unlock(staff.id, '135792')).rejects.toMatchObject({ code: 'bad-pin' });
    await s.vault.unlock(staff.id, '975310');
    await expect(s.vault.addUser('246810', { displayName: 'x', role: 'staff', pin: '135792' })).rejects.toMatchObject({ code: 'not-admin' });
  });
});

describe('患者と記録', () => {
  it('「有効」の患者は上限（30名）まで', async () => {
    const s = await fresh();
    for (let i = 0; i < PATIENT_LIMIT; i++) await s.savePatient(patient(`p${i}`));
    await expect(s.savePatient(patient('extra'))).rejects.toBeInstanceOf(PatientLimitError);
    await s.savePatient(patient('extra', 'readonly'));
    await s.savePatient({ ...patient('p0'), status: 'archived' });
    await s.savePatient(patient('extra'));
    expect(await s.activePatientCount()).toBe(PATIENT_LIMIT);
  });

  it('保存期間を過ぎた文字起こしを消す。削除できない記録は残す', async () => {
    const DAYMS = 86_400_000;
    const now = 1_800_000_000_000;
    const s = await fresh(() => now);
    const u = (id: string, at: number, locked = false): UtteranceRec => ({
      id, sessionId: 's1', patientId: 'p1', at, speaker: 'patient', method: 'direct', text: '帰りたい', risk: locked ? 'abuse' : 'none', locked,
    });
    await s.utterances.bulkPut([u('old', now - 100 * DAYMS), u('locked', now - 100 * DAYMS, true), u('new', now - DAYMS)]);
    const r = await s.applyRetention(90, now);
    expect(r.utterances).toBe(1);
    expect((await s.forPatient('p1').utterances()).map((x) => x.id).sort()).toEqual(['locked', 'new']);
  });

  it('患者の削除では、ほかの患者のデータに触れない', async () => {
    const s = await fresh();
    await s.savePatient(patient('p1'));
    await s.savePatient(patient('p2'));
    for (const p of ['p1', 'p2']) {
      await s.carePoints.put({ id: `c-${p}`, patientId: p, kind: 'likes', content: '畑', status: 'approved', proposedBy: 'u', source: 'manual', createdAt: 0 });
    }
    await s.deletePatient('p1');
    expect(await s.patients.get('p1')).toBeUndefined();
    expect((await s.forPatient('p2').carePoints()).length).toBe(1);
    expect((await s.forPatient('p1').carePoints()).length).toBe(0);
  });
});

describe('監査ログ', () => {
  it('ハッシュの鎖で、書き換えを見つける', async () => {
    const s = await fresh();
    await s.audit.append('u1', 'unlock');
    await s.audit.append('u1', 'export', 'all');
    await s.audit.append('u1', 'settings', 'retentionDays', '60');
    expect(await s.audit.verify()).toEqual({ ok: true });
    const list = await s.audit.list();
    await s.audit['store'].put({ ...list[1]!, target: 'p1' });
    expect((await s.audit.verify()).ok).toBe(false);
  });
});

describe('すべて消して登録し直す（P16-02）', () => {
  it('記録・利用者・端末の鍵を消し、初回の登録からやり直せる', async () => {
    const s = await fresh();
    await s.savePatient({ ...patient('p1'), hometown: '信州' });
    await s.saveSettings({ autoLockMinutes: 7 });
    await s.audit.append(s.vault.user!.id, 'unlock');
    expect(await s.vault.isSetUp()).toBe(true);
    await s.eraseAll();
    expect(s.vault.unlocked).toBe(false);
    expect(await s.vault.isSetUp()).toBe(false);
    for (const t of s.db.tables) expect(await t.count()).toBe(0);
    const admin = await s.vault.setup('新しい管理者', '135791');
    expect(admin.displayName).toBe('新しい管理者');
    expect(await s.patients.get('p1')).toBeUndefined();
    expect((await s.settings()).autoLockMinutes).not.toBe(7);
    expect(await s.vault.listUsers()).toHaveLength(1);
    // 監査ログは新しく始まり、鎖が切れていない
    await s.audit.append(admin.id, 'user-add', admin.id, 'admin (re-register)');
    expect(await s.audit.list()).toHaveLength(1);
    expect((await s.audit.verify()).ok).toBe(true);
  });
});
