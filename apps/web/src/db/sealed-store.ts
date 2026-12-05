/**
 * 暗号化して読み書きするストア（P3-04）。DEK はロック解除中だけメモリにある
 */
import { openJson, sealJson } from '@yorisoi/crypto';
import type { Table } from 'dexie';
import { ENCRYPTED_STORES, type EncryptedStoreName, type SealedRow } from './schema';

export const SCHEMA_VERSION = 1;

export class LockedError extends Error {
  constructor() {
    super('ロックされています。PINを入力してください');
    this.name = 'LockedError';
  }
}

export interface KeySource {
  /** ロック中は null */
  dek(): CryptoKey | null;
}

export class SealedStore<T extends { id: string }> {
  private readonly fields: readonly string[];
  constructor(
    readonly name: EncryptedStoreName,
    private readonly table: Table<SealedRow, string>,
    private readonly keys: KeySource,
  ) {
    this.fields = ENCRYPTED_STORES[name];
  }

  private key(): CryptoKey {
    const k = this.keys.dek();
    if (!k) throw new LockedError();
    return k;
  }

  private aad(id: string) {
    return `${this.name}:${id}:v${SCHEMA_VERSION}`;
  }

  async seal(value: T): Promise<SealedRow> {
    const row: SealedRow = { id: value.id, _enc: await sealJson(this.key(), value, this.aad(value.id)) };
    const v = value as Record<string, unknown>;
    for (const f of this.fields) {
      if (f === 'id') continue;
      const x = v[f];
      // 真偽値は IndexedDB の索引にならないため 0/1 にする
      row[f] = typeof x === 'boolean' ? (x ? 1 : 0) : (x ?? '');
    }
    return row;
  }

  async open(row: SealedRow): Promise<T> {
    return openJson<T>(this.key(), row._enc, this.aad(row.id));
  }

  async put(value: T): Promise<void> {
    const row = await this.seal(value);
    await this.table.put(row);
  }

  async bulkPut(values: T[]): Promise<void> {
    const rows = await Promise.all(values.map((v) => this.seal(v)));
    await this.table.bulkPut(rows);
  }

  async get(id: string): Promise<T | undefined> {
    this.key();
    const row = await this.table.get(id);
    return row ? this.open(row) : undefined;
  }

  /** 索引の項目で探す（値の一致） */
  async where(field: string, value: string | number): Promise<T[]> {
    this.key();
    if (!this.fields.includes(field)) throw new Error(`${this.name}.${field} は索引ではありません`);
    const rows = await this.table.where(field).equals(value).toArray();
    return Promise.all(rows.map((r) => this.open(r)));
  }

  /** 索引の項目の範囲（日時など） */
  async between(field: string, lower: number, upper: number): Promise<T[]> {
    this.key();
    const rows = await this.table.where(field).between(lower, upper, true, true).toArray();
    return Promise.all(rows.map((r) => this.open(r)));
  }

  async all(): Promise<T[]> {
    this.key();
    const rows = await this.table.toArray();
    return Promise.all(rows.map((r) => this.open(r)));
  }

  async delete(id: string): Promise<void> {
    this.key();
    await this.table.delete(id);
  }

  async bulkDelete(ids: string[]): Promise<void> {
    this.key();
    await this.table.bulkDelete(ids);
  }

  /** 索引だけを読む（復号しない。件数・保存期間の判定に使う） */
  async rawWhere(field: string, value: string | number): Promise<SealedRow[]> {
    return this.table.where(field).equals(value).toArray();
  }

  async rawBelow(field: string, upper: number): Promise<SealedRow[]> {
    return this.table.where(field).below(upper).toArray();
  }

  async count(): Promise<number> {
    return this.table.count();
  }

  async clear(): Promise<void> {
    await this.table.clear();
  }
}
