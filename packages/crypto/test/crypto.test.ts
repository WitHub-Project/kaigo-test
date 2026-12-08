import { describe, expect, it } from 'vitest';
import {
  DecryptError,
  canonicalJson,
  decryptBackup,
  encryptBackup,
  generateDataKey,
  generateDek,
  generateDeviceWrapKey,
  generateSigningKeyPair,
  open,
  openJson,
  seal,
  sealJson,
  sha256Hex,
  sha256Stream,
  signJson,
  unwrapDek,
  utf8,
  verifyJson,
  wrapDek,
  type KdfParams,
} from '../src';

// テストでは KDF を軽くする
const fastKdf = (): KdfParams => ({ alg: 'argon2id', memoryKiB: 1024, iterations: 1, parallelism: 1, salt: 'AAAAAAAAAAAAAAAAAAAAAA==' });

describe('AES-GCM の封筒', () => {
  it('暗号化して戻せる。AAD が違えば失敗する', async () => {
    const k = await generateDataKey();
    const env = await seal(k, utf8('秘密'), 'patients:p1:1');
    expect(new TextDecoder().decode(await open(k, env, 'patients:p1:1'))).toBe('秘密');
    await expect(open(k, env, 'patients:p2:1')).rejects.toBeInstanceOf(DecryptError);
    const j = await sealJson(k, { a: 1 }, 'x');
    expect(await openJson(k, j, 'x')).toEqual({ a: 1 });
  });
  it('同じ平文でも毎回違う暗号文になる', async () => {
    const k = await generateDataKey();
    const a = await seal(k, utf8('同じ'), 'x');
    const b = await seal(k, utf8('同じ'), 'x');
    expect(Buffer.from(a).equals(Buffer.from(b))).toBe(false);
  });
});

describe('鍵の階層', () => {
  it('PIN で DEK を取り出せ、違う PIN では取り出せない', async () => {
    const dek = await generateDek();
    const dwk = await generateDeviceWrapKey();
    const w = await wrapDek(dek, '1234', dwk, 'u1', fastKdf());
    const got = await unwrapDek(w, '1234', dwk, 'u1');
    expect(got.extractable).toBe(false);
    const env = await seal(dek, utf8('記録'), 'x');
    expect(new TextDecoder().decode(await open(got, env, 'x'))).toBe('記録');
    await expect(unwrapDek(w, '9999', dwk, 'u1')).rejects.toThrow();
    // 別の利用者の ID では外側の封筒が開かない
    await expect(unwrapDek(w, '1234', dwk, 'u2')).rejects.toThrow();
    // 別の端末ラップ鍵では開かない
    await expect(unwrapDek(w, '1234', await generateDeviceWrapKey(), 'u1')).rejects.toThrow();
  });
  it('PBKDF2 でも動く', async () => {
    const dek = await generateDek();
    const dwk = await generateDeviceWrapKey();
    const w = await wrapDek(dek, '0000', dwk, 'u1', { alg: 'pbkdf2', iterations: 1000, salt: 'AAAAAAAAAAAAAAAAAAAAAA==' });
    await expect(unwrapDek(w, '0000', dwk, 'u1')).resolves.toBeTruthy();
  });
});

describe('署名', () => {
  it('キーの順によらず同じ署名対象になり、改ざんを見つける', async () => {
    expect(canonicalJson({ b: 1, a: [2, { d: 1, c: 2 }] })).toBe('{"a":[2,{"c":2,"d":1}],"b":1}');
    const { privateKey, publicKey } = await generateSigningKeyPair();
    const m = { files: [{ path: 'content.json', sha256: 'ab' }], v: 1 };
    const sig = await signJson(privateKey, m);
    expect(await verifyJson(publicKey, { v: 1, files: [{ sha256: 'ab', path: 'content.json' }] }, sig)).toBe(true);
    expect(await verifyJson(publicKey, { ...m, v: 2 }, sig)).toBe(false);
    expect(await verifyJson(publicKey, m, 'AAAA')).toBe(false);
  });
});

describe('ハッシュ', () => {
  it('一括とストリームで同じ', async () => {
    const data = utf8('寄り添いノート'.repeat(1000));
    const stream = new ReadableStream<Uint8Array>({
      start(c) {
        c.enqueue(data.subarray(0, 100));
        c.enqueue(data.subarray(100));
        c.close();
      },
    });
    expect(await sha256Stream(stream)).toBe(await sha256Hex(data));
  });
});

describe('バックアップ', () => {
  it('複数チャンクを暗号化して戻せる。切り詰め・改ざん・パスフレーズ違いを見つける', async () => {
    const data = new Uint8Array(2.5 * 1024 * 1024).map((_, i) => i % 251);
    const opts = { payload: 'export-v1', createdAt: '2026-12-05T00:00:00Z', kdf: fastKdf() };
    const file = await encryptBackup('長いパスフレーズ', data, opts);
    const { plaintext, header } = await decryptBackup('長いパスフレーズ', file);
    expect(header.payload).toBe('export-v1');
    expect(Buffer.from(plaintext).equals(Buffer.from(data))).toBe(true);
    await expect(decryptBackup('違う', file)).rejects.toBeInstanceOf(DecryptError);
    // 最後のチャンクを落とす
    const firstLen = new DataView(file.buffer).getUint32(8 + new DataView(file.buffer).getUint32(4), false);
    const truncated = file.subarray(0, 8 + new DataView(file.buffer).getUint32(4) + 4 + firstLen);
    await expect(decryptBackup('長いパスフレーズ', truncated)).rejects.toBeInstanceOf(DecryptError);
    const tampered = file.slice();
    tampered[tampered.length - 5]! ^= 1;
    await expect(decryptBackup('長いパスフレーズ', tampered)).rejects.toBeInstanceOf(DecryptError);
  }, 30000);

  it('日本語の合言葉で戻せる。全角・半角の違いは同じ合言葉として扱う（P15-05）', async () => {
    const data = new Uint8Array([1, 2, 3, 4, 5]);
    const opts = { payload: 'export-v1', createdAt: '2026-12-08T00:00:00Z', kdf: fastKdf() };
    const file = await encryptBackup('さくら咲く春のサクラ２０２６', data, opts);
    expect(Buffer.from((await decryptBackup('さくら咲く春のサクラ２０２６', file)).plaintext).equals(Buffer.from(data))).toBe(true);
    // 全角の数字と半角の数字、半角カナと全角カナは NFKC で同じになる
    expect(Buffer.from((await decryptBackup('さくら咲く春のｻｸﾗ2026', file)).plaintext).equals(Buffer.from(data))).toBe(true);
    await expect(decryptBackup('さくら咲く春のさくら2026', file)).rejects.toBeInstanceOf(DecryptError);
  }, 30000);
});
