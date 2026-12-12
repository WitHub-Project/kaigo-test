# CLAUDE.md — 寄り添いノート

開発計画は `.claude/PLAN.md`。タスクは0章のルールで1件ずつ進め、完了したら `[x]` と完了メモを付ける。今回の方針（GitHub Pages版）は10章が優先する。

## 守ること

- **患者データ（呼び名・文字起こし・心のツボ・履歴など）を端末の外へ送らない。** fetch してよいのは同じオリジンのアプリ・コンテンツ・モデルだけ。例外はアクセス解析（`apps/web/src/lib/analytics`）で、設定の「アクセス解析」で止めていない端末から（初回の同意の確認はなく、送るものは「外部送信について」のページで知らせる。ADR-0014）、ルートの型（ID を落とす）・online／offline・時刻（待った時間）・ランダムな端末／タブ／表示ごとの番号だけを送る（ADR-0013）。止めた端末からは送らない。解析に患者データ・画面のタイトル・入力した文を足さない
- **判断型AI（`packages/engine`）は決定的にする。** `Math.random` と `Date.now` は使わない（ESLintで禁止）。時刻は `Clock` で注入する。同じ点数はIDの順で並べる
- 文は生成しない。表示する声かけは、監修済み（デモでは原案）の定型文と差し込みだけで作る
- 画面の文言は `apps/web/src/messages/` に置く。本人を尊重する語を使う（例：「物盗られ妄想」ではなく「大切な物への不安」）
- 緊急検知は課金・権限・患者の状態に関係なく動かす
- 利用者データは暗号化ミドルウェアを通して保存する（平文で IndexedDB に書かない）

## コマンド

```sh
pnpm install
pnpm lint && pnpm typecheck && pnpm test   # 完了条件
pnpm content:build                          # content/source/initial-list.xlsx → content/build
pnpm models:fetch                           # モデル取得（.cache/models、ハッシュ照合）
pnpm dev                                    # apps/web の開発サーバー
pnpm --filter @yorisoi/web e2e              # Playwright
node scripts/check-licenses.mjs             # 依存ライセンスの検査
```

## 構成

- `apps/web`：PWA（React + Vite）。`src/workers/` に音声と判断型AIの Worker
- `packages/engine`：判断型AI（純TS、DOMに依存しない）
- `packages/content-schema`：コンテンツの型（zod）
- `packages/content-rules`：応対ルール（仕様第2章）の検査
- `packages/crypto`：暗号
- `packages/shared`：共通の型・時間帯・Clock
- `tools/content-compiler`：xlsx → JSON・埋め込み・manifest、モデル取得
- `tools/eval`：評価

## コミット

- `main` に直接コミットして push する（Pagesが自動で更新される）
- メッセージにタスクIDを入れる（例：`P4-10: 採点を実装`）
- TypeScript は 6 系に固定（typescript-eslint が 7 に未対応）
