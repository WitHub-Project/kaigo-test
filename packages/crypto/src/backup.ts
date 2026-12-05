/**
 * 書き出し・バックアップのファイル形式（docs/spec/backup-format.md）
 *   "YRSB" | u32 ヘッダー長 | ヘッダー(JSON) | チャンク...
 *   チャンク = u32 暗号文の長さ | AES-GCM の暗号文（タグ込み）
 *   IV = noncePrefix(8バイト) || チャンク番号(u32 BE)
 *   AAD = SHA-256(ヘッダー) || チャンク番号(u32 BE) || 最後のチャンクなら1・それ以外0
 */
import { concat, fromBase64, fromUtf8, randomBytes, toBase64, utf8 } from './bytes';
import { DecryptError } from './aead';
import { deriveSecret, hkdfKey, type KdfParams } from './kdf';
import { newKdfParams } from './keyring';

const MAGIC = utf8('YRSB');
export const BACKUP_CHUNK = 1024 * 1024;

export interface BackupHeader {
  format: 'yorisoi-backup';
  version: 1;
  kdf: KdfParams;
  noncePrefix: string;
  chunkSize: number;
  createdAt: string;
  /** 中身の種類（例：'export-v1'） */
  payload: string;
}

const u32 = (n: number) => {
  const b = new Uint8Array(4);
  new DataView(b.buffer).setUint32(0, n, false);
  return b;
};

async function backupKey(passphrase: string, kdf: KdfParams): Promise<CryptoKey> {
  const material = await deriveSecret(passphrase, kdf, fromBase64(kdf.salt));
  return hkdfKey(material, 'yorisoi:backup:v1', 'AES-GCM', ['encrypt', 'decrypt']);
}

async function headerDigest(headerBytes: Uint8Array): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', headerBytes as Uint8Array<ArrayBuffer>));
}

export async function encryptBackup(
  passphrase: string,
  plaintext: Uint8Array,
  opts: { payload: string; createdAt: string; kdf?: KdfParams },
): Promise<Uint8Array<ArrayBuffer>> {
  const header: BackupHeader = {
    format: 'yorisoi-backup',
    version: 1,
    kdf: opts.kdf ?? newKdfParams(),
    noncePrefix: toBase64(randomBytes(8)),
    chunkSize: BACKUP_CHUNK,
    createdAt: opts.createdAt,
    payload: opts.payload,
  };
  const headerBytes = utf8(JSON.stringify(header));
  const digest = await headerDigest(headerBytes);
  const key = await backupKey(passphrase, header.kdf);
  const prefix = fromBase64(header.noncePrefix);
  const parts: Uint8Array[] = [MAGIC, u32(headerBytes.length), headerBytes];
  const count = Math.max(1, Math.ceil(plaintext.length / BACKUP_CHUNK));
  for (let i = 0; i < count; i++) {
    const chunk = plaintext.subarray(i * BACKUP_CHUNK, (i + 1) * BACKUP_CHUNK);
    const aad = concat(digest, u32(i), Uint8Array.of(i === count - 1 ? 1 : 0));
    const ct = new Uint8Array(
      await crypto.subtle.encrypt({ name: 'AES-GCM', iv: concat(prefix, u32(i)), additionalData: aad }, key, chunk as Uint8Array<ArrayBuffer>),
    );
    parts.push(u32(ct.length), ct);
  }
  return concat(...parts);
}

export function readBackupHeader(file: Uint8Array): { header: BackupHeader; headerBytes: Uint8Array; offset: number } {
  if (file.length < 8 || fromUtf8(file.subarray(0, 4)) !== 'YRSB') throw new DecryptError('寄り添いノートのバックアップではありません');
  const view = new DataView(file.buffer, file.byteOffset, file.byteLength);
  const len = view.getUint32(4, false);
  const headerBytes = file.subarray(8, 8 + len);
  const header = JSON.parse(fromUtf8(headerBytes)) as BackupHeader;
  if (header.format !== 'yorisoi-backup' || header.version !== 1) throw new DecryptError('対応していない版です');
  return { header, headerBytes, offset: 8 + len };
}

export async function decryptBackup(passphrase: string, file: Uint8Array): Promise<{ header: BackupHeader; plaintext: Uint8Array<ArrayBuffer> }> {
  const { header, headerBytes, offset } = readBackupHeader(file);
  const digest = await headerDigest(headerBytes);
  const key = await backupKey(passphrase, header.kdf);
  const prefix = fromBase64(header.noncePrefix);
  const view = new DataView(file.buffer, file.byteOffset, file.byteLength);
  const out: Uint8Array[] = [];
  let o = offset;
  let i = 0;
  let sawFinal = false;
  while (o < file.length) {
    if (sawFinal) throw new DecryptError('最後のチャンクの後にデータがあります');
    const len = view.getUint32(o, false);
    const ct = file.subarray(o + 4, o + 4 + len);
    o += 4 + len;
    const isLast = o >= file.length;
    const aad = concat(digest, u32(i), Uint8Array.of(isLast ? 1 : 0));
    try {
      out.push(
        new Uint8Array(
          await crypto.subtle.decrypt({ name: 'AES-GCM', iv: concat(prefix, u32(i)), additionalData: aad }, key, ct as Uint8Array<ArrayBuffer>),
        ),
      );
    } catch {
      throw new DecryptError('パスフレーズが違うか、ファイルが壊れています');
    }
    sawFinal = isLast;
    i++;
  }
  if (!sawFinal) throw new DecryptError('ファイルが途中で切れています');
  return { header, plaintext: concat(...out) };
}
