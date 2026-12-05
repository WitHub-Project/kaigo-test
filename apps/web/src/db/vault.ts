/**
 * 鍵の管理と利用者（P3-02・P3-06）：初回の管理者作成、PIN でのロック解除・ロック、利用者の追加、PIN の変更
 */
import {
  generateDek,
  generateDeviceWrapKey,
  newKdfParams,
  unwrapDek,
  wrapDek,
  type KdfParams,
} from '@yorisoi/crypto';
import type { YorisoiDB } from './schema';
import type { KeySource } from './sealed-store';
import type { Role, UserRec } from './types';

export const PIN_MIN_LENGTH = 6;
/** これだけ続けて間違えたら、しばらく試せないようにする */
export const MAX_ATTEMPTS = 5;
const LOCKOUT_MS = 5 * 60 * 1000;

export class VaultError extends Error {
  constructor(
    readonly code: 'bad-pin' | 'locked-out' | 'weak-pin' | 'not-admin' | 'last-admin' | 'no-user' | 'not-setup' | 'already-setup',
    message: string,
    readonly retryAt?: number,
  ) {
    super(message);
    this.name = 'VaultError';
  }
}

export function validatePin(pin: string): void {
  if (!/^\d+$/u.test(pin) || pin.length < PIN_MIN_LENGTH) {
    throw new VaultError('weak-pin', `PINは${PIN_MIN_LENGTH}桁以上の数字にしてください`);
  }
  if (/^(\d)\1+$/u.test(pin) || '0123456789012'.includes(pin) || '9876543210987'.includes(pin)) {
    throw new VaultError('weak-pin', '同じ数字や連続した数字だけのPINは使えません');
  }
}

export interface VaultOptions {
  /** テストで KDF を軽くする */
  kdf?: () => KdfParams;
  now?: () => number;
  newId?: () => string;
}

export class Vault implements KeySource {
  private key: CryptoKey | null = null;
  private current: UserRec | null = null;
  private readonly listeners = new Set<() => void>();
  private readonly kdf: () => KdfParams;
  private readonly now: () => number;
  private readonly newId: () => string;

  constructor(
    private readonly db: YorisoiDB,
    opts: VaultOptions = {},
  ) {
    this.kdf = opts.kdf ?? (() => newKdfParams());
    this.now = opts.now ?? (() => Date.now());
    this.newId = opts.newId ?? (() => crypto.randomUUID());
  }

  dek(): CryptoKey | null {
    return this.key;
  }

  get user(): UserRec | null {
    return this.current;
  }

  get unlocked(): boolean {
    return this.key !== null;
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit() {
    for (const fn of this.listeners) fn();
  }

  async isSetUp(): Promise<boolean> {
    return (await this.db.device.get('device')) !== undefined && (await this.db.users.count()) > 0;
  }

  async listUsers(): Promise<UserRec[]> {
    const users = await this.db.users.toArray();
    return users.sort((a, b) => a.createdAt - b.createdAt);
  }

  private async dwk(): Promise<CryptoKey> {
    const d = await this.db.device.get('device');
    if (!d) throw new VaultError('not-setup', '初回の設定がまだです');
    return d.dwk;
  }

  /** 初回：端末ラップ鍵・データ鍵・管理者を作り、ロックを解除する */
  async setup(displayName: string, pin: string): Promise<UserRec> {
    if (await this.isSetUp()) throw new VaultError('already-setup', 'すでに設定されています');
    validatePin(pin);
    const dwk = await generateDeviceWrapKey();
    const dek = await generateDek();
    const id = this.newId();
    const wrapped = await wrapDek(dek, pin, dwk, id, this.kdf());
    const user: UserRec = {
      id,
      displayName: displayName.trim() || '管理者',
      role: 'admin',
      patientIds: [],
      wrapped,
      failedAttempts: 0,
      lockedUntil: 0,
      createdAt: this.now(),
    };
    await this.db.transaction('rw', this.db.device, this.db.users, async () => {
      await this.db.device.put({ id: 'device', dwk, createdAt: this.now(), kdfDefault: wrapped.kdf.alg });
      await this.db.users.put(user);
    });
    return this.unlock(user.id, pin);
  }

  async unlock(userId: string, pin: string): Promise<UserRec> {
    const user = await this.db.users.get(userId);
    if (!user) throw new VaultError('no-user', '利用者が見つかりません');
    const now = this.now();
    if (user.lockedUntil > now) {
      throw new VaultError('locked-out', 'しばらく時間をおいてから試してください', user.lockedUntil);
    }
    let dek: CryptoKey;
    try {
      dek = await unwrapDek(user.wrapped, pin, await this.dwk(), user.id);
    } catch (e) {
      if (e instanceof VaultError) throw e;
      const failed = user.failedAttempts + 1;
      const over = failed - MAX_ATTEMPTS;
      const lockedUntil = over >= 0 ? now + LOCKOUT_MS * 2 ** Math.min(over, 6) : 0;
      await this.db.users.update(user.id, { failedAttempts: failed, lockedUntil });
      if (lockedUntil) throw new VaultError('locked-out', 'PINを続けて間違えたため、しばらく試せません', lockedUntil);
      throw new VaultError('bad-pin', `PINが違います（あと${MAX_ATTEMPTS - failed}回）`);
    }
    await this.db.users.update(user.id, { failedAttempts: 0, lockedUntil: 0 });
    this.key = dek;
    this.current = { ...user, failedAttempts: 0, lockedUntil: 0 };
    this.emit();
    return this.current;
  }

  lock(): void {
    this.key = null;
    this.current = null;
    this.emit();
  }

  private requireAdmin(): UserRec {
    if (!this.current || this.current.role !== 'admin') throw new VaultError('not-admin', '管理者だけが行えます');
    return this.current;
  }

  /** 管理者が自分の PIN を入れ直して、新しい利用者に鍵を渡す */
  async addUser(adminPin: string, u: { displayName: string; role: Role; pin: string; patientIds?: string[] }): Promise<UserRec> {
    const admin = this.requireAdmin();
    validatePin(u.pin);
    const dwk = await this.dwk();
    const dek = await unwrapDek(admin.wrapped, adminPin, dwk, admin.id, true).catch(() => {
      throw new VaultError('bad-pin', '管理者のPINが違います');
    });
    const id = this.newId();
    const user: UserRec = {
      id,
      displayName: u.displayName.trim(),
      role: u.role,
      patientIds: u.patientIds ?? [],
      wrapped: await wrapDek(dek, u.pin, dwk, id, this.kdf()),
      failedAttempts: 0,
      lockedUntil: 0,
      createdAt: this.now(),
    };
    await this.db.users.put(user);
    return user;
  }

  /** 管理者が、PIN を忘れた利用者に新しい PIN を設定する */
  async resetPin(adminPin: string, userId: string, newPin: string): Promise<void> {
    const admin = this.requireAdmin();
    validatePin(newPin);
    const dwk = await this.dwk();
    const dek = await unwrapDek(admin.wrapped, adminPin, dwk, admin.id, true).catch(() => {
      throw new VaultError('bad-pin', '管理者のPINが違います');
    });
    const wrapped = await wrapDek(dek, newPin, dwk, userId, this.kdf());
    await this.db.users.update(userId, { wrapped, failedAttempts: 0, lockedUntil: 0 });
  }

  async changePin(oldPin: string, newPin: string): Promise<void> {
    const me = this.current;
    if (!me) throw new VaultError('no-user', 'ロックを解除してください');
    validatePin(newPin);
    const dwk = await this.dwk();
    const dek = await unwrapDek(me.wrapped, oldPin, dwk, me.id, true).catch(() => {
      throw new VaultError('bad-pin', '今のPINが違います');
    });
    const wrapped = await wrapDek(dek, newPin, dwk, me.id, this.kdf());
    await this.db.users.update(me.id, { wrapped });
    this.current = { ...me, wrapped };
  }

  async updateUser(userId: string, patch: Partial<Pick<UserRec, 'displayName' | 'role' | 'patientIds'>>): Promise<void> {
    this.requireAdmin();
    const users = await this.listUsers();
    const target = users.find((u) => u.id === userId);
    if (!target) throw new VaultError('no-user', '利用者が見つかりません');
    if (target.role === 'admin' && patch.role && patch.role !== 'admin' && users.filter((u) => u.role === 'admin').length <= 1) {
      throw new VaultError('last-admin', '管理者が1人もいなくなるため変更できません');
    }
    await this.db.users.update(userId, patch);
  }

  async removeUser(userId: string): Promise<void> {
    const admin = this.requireAdmin();
    const users = await this.listUsers();
    const target = users.find((u) => u.id === userId);
    if (!target) return;
    if (target.role === 'admin' && users.filter((u) => u.role === 'admin').length <= 1) {
      throw new VaultError('last-admin', '最後の管理者は削除できません');
    }
    if (target.id === admin.id) throw new VaultError('last-admin', '自分自身は削除できません');
    await this.db.users.delete(userId);
  }
}
