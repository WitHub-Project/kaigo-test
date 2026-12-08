/**
 * バックアップ（P6-17、docs/spec/backup-format.md）：端末の記録を、合言葉で暗号化した1つのファイルに書き出す。
 * 読み込むと、今の端末の鍵で暗号化し直して保存する
 */
import { decryptBackup, encryptBackup, fromUtf8, readBackupHeader, utf8 } from '@yorisoi/crypto';
import type { DataStore } from '../db/store';
import { backupFileText as M } from '../messages/screens/backupFile';

export const BACKUP_PAYLOAD = 'export-v1';
const STORES = [
  'patients',
  'carePoints',
  'patientTemplates',
  'templateStats',
  'sessions',
  'utterances',
  'selections',
  'adviceLogs',
  'consultLogs',
  'noMatch',
  'facilityNotes',
] as const;
type StoreName = (typeof STORES)[number];

export interface BackupData {
  version: 1;
  exportedAt: string;
  stores: Record<StoreName, { id: string }[]>;
}

export const PASSPHRASE_MIN = 8;

/**
 * 合言葉の文字数（P15-05）。日本語（ひらがな・漢字・絵文字など）も1字を1文字と数える。
 * 鍵の導出と同じく NFKC でそろえてから数える（全角・半角の違いは同じ合言葉）
 */
export function passphraseLength(passphrase: string): number {
  return [...passphrase.normalize('NFKC')].length;
}

/** 2回入れた合言葉が同じか（NFKC でそろえて比べる。鍵の導出と同じ扱い） */
export function samePassphrase(a: string, b: string): boolean {
  return a.normalize('NFKC') === b.normalize('NFKC');
}

export async function exportBackup(store: DataStore, passphrase: string, now: Date): Promise<Blob> {
  if (passphraseLength(passphrase) < PASSPHRASE_MIN) throw new Error(M.t01 /* 合言葉は8文字以上にしてください */);
  const stores = {} as BackupData['stores'];
  for (const name of STORES) stores[name] = (await store[name].all()) as { id: string }[];
  const data: BackupData = { version: 1, exportedAt: now.toISOString(), stores };
  const file = await encryptBackup(passphrase, utf8(JSON.stringify(data)), { payload: BACKUP_PAYLOAD, createdAt: now.toISOString() });
  return new Blob([file], { type: 'application/octet-stream' });
}

export function backupInfo(bytes: Uint8Array): { createdAt: string; payload: string } {
  const { header } = readBackupHeader(bytes);
  return { createdAt: header.createdAt, payload: header.payload };
}

/** 同じ ID の記録は上書きする（書き出したあとの変更は、読み込んだ内容で置き換わる） */
export async function importBackup(store: DataStore, passphrase: string, bytes: Uint8Array): Promise<Record<StoreName, number>> {
  const { header, plaintext } = await decryptBackup(passphrase, bytes);
  if (header.payload !== BACKUP_PAYLOAD) throw new Error(M.t02 /* このアプリのバックアップではありません */);
  const data = JSON.parse(fromUtf8(plaintext)) as BackupData;
  if (data.version !== 1) throw new Error(M.t03 /* 対応していない形式です */);
  const counts = {} as Record<StoreName, number>;
  for (const name of STORES) {
    const rows = data.stores[name] ?? [];
    // 型は書き出したときと同じ。各ストアの暗号化を通して保存する
    await (store[name] as unknown as { bulkPut(rows: { id: string }[]): Promise<void> }).bulkPut(rows);
    counts[name] = rows.length;
  }
  return counts;
}

export function download(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
