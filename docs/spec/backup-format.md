# 書き出し・バックアップのファイル形式（v1）

実装：`packages/crypto/src/backup.ts`。拡張子は `.yorisoi`。

```
"YRSB"（4バイト） | ヘッダーの長さ（u32、ビッグエンディアン） | ヘッダー（UTF-8 の JSON） | チャンク…
チャンク = 暗号文の長さ（u32 BE） | AES-GCM-256 の暗号文（16バイトのタグ込み）
```

- ヘッダー：`{ format: "yorisoi-backup", version: 1, kdf, noncePrefix, chunkSize, createdAt, payload }`
  - `kdf`：`{ alg: "argon2id", memoryKiB: 65536, iterations: 3, parallelism: 1, salt }`（使えない環境では `{ alg: "pbkdf2", iterations: 600000, salt }`）
  - `payload`：中身の種類。`export-v1`（患者・履歴・成功記録・心のツボ・設定の JSON）
- 鍵：`HKDF-SHA256(Argon2id(パスフレーズ, salt), info="yorisoi:backup:v1")`
- 平文を 1MiB ごとに分け、i 番目のチャンクを次の値で暗号化する
  - IV：`noncePrefix（8バイト） || i（u32 BE）`
  - AAD：`SHA-256(ヘッダーのバイト列) || i（u32 BE） || 最後のチャンクなら 0x01、それ以外 0x00`
- 読み込みでは、ヘッダーの改ざん、チャンクの入れ替え・削除・切り詰め（最後の印がない）を、どれも復号の失敗として見つける
- パスフレーズはアプリで12文字以上を求める。忘れた場合は復元できない（画面で事前に伝える）
