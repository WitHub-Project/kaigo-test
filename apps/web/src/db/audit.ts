/**
 * 監査ログ（P3-07）：追記だけのハッシュの鎖。閲覧・書き出し・設定の変更・削除・PIN の変更を記録する
 */
import { canonicalJson, sha256Hex, utf8 } from '@yorisoi/crypto';
import type { SealedStore } from './sealed-store';
import type { AuditAction, AuditRec } from './types';

const GENESIS = '0'.repeat(64);

async function hashOf(r: Omit<AuditRec, 'hash' | 'id'>): Promise<string> {
  return sha256Hex(utf8(canonicalJson(r)));
}

export class AuditLog {
  private queue: Promise<unknown> = Promise.resolve();
  constructor(
    private readonly store: SealedStore<AuditRec>,
    private readonly now: () => number = () => Date.now(),
  ) {}

  /** 順番を保つため、書き込みを1つずつ行う */
  append(userId: string, action: AuditAction, target?: string, detail?: string): Promise<AuditRec> {
    const job = this.queue.then(async () => {
      const last = (await this.store.all()).sort((a, b) => b.seq - a.seq)[0];
      const base = {
        seq: (last?.seq ?? 0) + 1,
        at: this.now(),
        userId,
        action,
        target,
        detail,
        prevHash: last?.hash ?? GENESIS,
      };
      const rec: AuditRec = { ...base, id: `a-${String(base.seq).padStart(8, '0')}`, hash: await hashOf(base) };
      await this.store.put(rec);
      return rec;
    });
    this.queue = job.catch(() => undefined);
    return job;
  }

  async list(): Promise<AuditRec[]> {
    return (await this.store.all()).sort((a, b) => a.seq - b.seq);
  }

  /** 鎖が切れていないか（書き換え・削除がないか）を確かめる */
  async verify(): Promise<{ ok: boolean; brokenAt?: number }> {
    let prev = GENESIS;
    let seq = 0;
    for (const r of await this.list()) {
      seq++;
      const { id: _id, hash, ...base } = r;
      void _id;
      if (r.seq !== seq || r.prevHash !== prev || (await hashOf(base)) !== hash) return { ok: false, brokenAt: r.seq };
      prev = hash;
    }
    return { ok: true };
  }
}
