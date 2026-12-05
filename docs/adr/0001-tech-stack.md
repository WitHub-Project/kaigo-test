# ADR-0001 技術スタック

- 状態：採用（GitHub Pages版の制約は ADR-0006）
- 日付：2026-12-05

## 決定

TypeScript（strict）＋ pnpm モノレポ。画面は React 19 + Vite、部品は React Aria Components と Tailwind CSS。
ローカルDBは IndexedDB + Dexie、暗号は Web Crypto API と hash-wasm（Argon2id）。
端末内AIは onnxruntime-web（WASM）を使い、埋め込みは Transformers.js 経由で ruri-v3-30m を動かす。
PWA は vite-plugin-pwa（injectManifest）。

## 理由

詳細は `.claude/PLAN.md` の 2.1 を参照。要点は次のとおり。

- 判断型AI（packages/engine）を Node（評価・テスト）とブラウザ（本番）で同じコードのまま動かせる
- 推論は Worker で動かすので、UIフレームワークの速さの差は小さい。部品と人材がそろう React を選ぶ
- Web Crypto は鍵を `extractable:false` で持てる（仕様11.1）。メモリハードなKDFがないので、そこだけ Argon2id で補う

## 補足

- typescript-eslint が TypeScript 7 に未対応のため、TypeScript は 6 系に固定する
