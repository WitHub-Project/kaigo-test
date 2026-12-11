# ADR-0006 GitHub Pages での公開

- 状態：採用
- 日付：2026-12-05

## 決定

- `main` への push ごとに GitHub Actions でビルドし、GitHub Pages（`/kaigo-test/`）に出す
- 課金とサーバーは今回作らない。患者は3名まで（2026-12-11 に ADR-0012 で30名まで無料に改めた）
- AIモデルはビルド時に Hugging Face から revision を固定して取得し、SHA-256 を照合して Pages の成果物に同梱する。git には入れない
- モデルの保存先は OPFS ではなく Cache Storage にする
- CSP は `<meta>` で指定し、COOP/COEP は自前の Service Worker がナビゲーションの応答に付ける

## 理由

- Pages は静的配信だけで、HTTPヘッダーを設定できない
- Cache Storage は Transformers.js の既定の仕組みで、Service Worker と共用でき、永続化の要求の対象になる

## 影響

- `crossOriginIsolated` にならない環境では、WASMを1スレッドで動かす
- `frame-ancestors` は `<meta>` では効かないので、画面の側で iframe 内での表示を止める
