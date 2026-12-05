/**
 * IndexedDB のスキーマ（P3-03）。暗号化するストアは、索引の項目と `_enc`（AES-GCM の封筒）だけを持つ
 */
import Dexie, { type DBCore, type Table } from 'dexie';
import type { DeviceRec, UserRec } from './types';

/** 暗号化して保存する行（索引の項目＋暗号文） */
export interface SealedRow {
  id: string;
  _enc: Uint8Array;
  [index: string]: unknown;
}

/** ストアごとの、平文で持つ索引の項目（それ以外はすべて暗号化する） */
export const ENCRYPTED_STORES = {
  patients: ['id', 'status', 'lastSeenAt'],
  carePoints: ['id', 'patientId', 'status'],
  patientTemplates: ['id', 'patientId', 'status'],
  templateStats: ['id', 'patientId'],
  sessions: ['id', 'patientId', 'startedAt', 'locked'],
  utterances: ['id', 'sessionId', 'patientId', 'at', 'locked'],
  selections: ['id', 'sessionId', 'patientId', 'at'],
  adviceLogs: ['id', 'patientId', 'at'],
  consultLogs: ['id', 'at', 'patientId'],
  noMatch: ['id', 'at'],
  facilityNotes: ['id'],
  audit: ['id', 'seq', 'at'],
  settings: ['id'],
} as const;

export type EncryptedStoreName = keyof typeof ENCRYPTED_STORES;

const indexSpec = (fields: readonly string[]) =>
  fields.map((f, i) => (i === 0 ? f : f === 'seq' ? '&seq' : f)).join(', ');

export class YorisoiDB extends Dexie {
  device!: Table<DeviceRec, string>;
  users!: Table<UserRec, string>;
  patients!: Table<SealedRow, string>;
  carePoints!: Table<SealedRow, string>;
  patientTemplates!: Table<SealedRow, string>;
  templateStats!: Table<SealedRow, string>;
  sessions!: Table<SealedRow, string>;
  utterances!: Table<SealedRow, string>;
  selections!: Table<SealedRow, string>;
  adviceLogs!: Table<SealedRow, string>;
  consultLogs!: Table<SealedRow, string>;
  noMatch!: Table<SealedRow, string>;
  facilityNotes!: Table<SealedRow, string>;
  audit!: Table<SealedRow, string>;
  settings!: Table<SealedRow, string>;

  constructor(name = 'yorisoi-data') {
    super(name);
    const stores: Record<string, string> = { device: 'id', users: 'id' };
    for (const [k, v] of Object.entries(ENCRYPTED_STORES)) stores[k] = indexSpec(v);
    this.version(1).stores(stores);
    this.use(plaintextGuard);
  }
}

/**
 * 平文の書き込みを止める守り（同期で確かめるだけ。暗号化は EncryptedStore で行う）。
 * 暗号化するストアへの行に、索引の項目と `_enc` 以外の項目があれば例外にする
 */
const plaintextGuard = {
  stack: 'dbcore' as const,
  name: 'yorisoi-plaintext-guard',
  create(down: DBCore): DBCore {
    return {
      ...down,
      table(name: string) {
        const t = down.table(name);
        const allowed = (ENCRYPTED_STORES as Record<string, readonly string[]>)[name];
        if (!allowed) return t;
        return {
          ...t,
          mutate(req) {
            if (req.type === 'add' || req.type === 'put') {
              for (const v of req.values as Record<string, unknown>[]) {
                if (!(v._enc instanceof Uint8Array)) throw new PlaintextWriteError(name, '_enc');
                for (const k of Object.keys(v)) {
                  if (k !== '_enc' && !allowed.includes(k)) throw new PlaintextWriteError(name, k);
                }
              }
            }
            return t.mutate(req);
          },
        };
      },
    };
  },
};

export class PlaintextWriteError extends Error {
  constructor(store: string, field: string) {
    super(`平文の書き込みを止めました（${store}.${field}）`);
    this.name = 'PlaintextWriteError';
  }
}
