# ADR-0002 端末内データの暗号化

- 状態：採用
- 日付：2026-12-05

## 決定

- 利用者データは、レコード本体を AES-GCM-256 で暗号化して IndexedDB に保存する。平文にするのは、インデックスに使う機微でない項目（ランダムなID、`patientId`、`sessionId`、日時、状態）だけ
- 鍵の階層
  - DEK（データ鍵、AES-GCM-256）：端末ごとに1つ、ランダムに作る
  - UKEK（利用者鍵、AES-KW-256）：`Argon2id(PIN, salt)` → HKDF で作る。`extractable:false`
  - DWK（端末ラップ鍵、AES-GCM-256）：`extractable:false` で作り、CryptoKey のまま IndexedDB に保存する
  - 保存の形：`DWK で暗号化( UKEK で wrapKey(DEK) )` を利用者ごとに持つ
- ロック解除後、DEK は `extractable:false` で取り出してメモリにだけ置く。ロック時に参照を捨てる
- Argon2id は m=64MiB・t=3・p=1 から始め、パラメータを利用者ごとに保存して後から強められるようにする
- IV は96ビットの乱数、AAD は「ストア名・主キー・スキーマの版」
- バックアップは、パスフレーズ → Argon2id → AES-GCM-256 で、1MiB単位のチャンクに分けて暗号化する（`docs/spec/backup-format.md`）

## 理由

- 短いPINは総当たりに弱いため、メモリハードな KDF と端末ラップ鍵の二重化で手間を増やす
- アプリでの試行回数の制限は端末上の試行にしか効かない。端末の持ち出しに備えて、OSのディスク暗号化を導入手順で必須にする

## 影響

- 平文のインデックスから、利用の時刻や件数はわかる。中身はわからない
