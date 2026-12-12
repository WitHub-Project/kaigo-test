# ADR-0013 オフラインでも数えるアクセス解析（GA4）・サイトの情報の番号を外す

- 状態：採用（解析を実際に動かすには Q-020 の回答が必要）。「同意」の節は ADR-0014（Issue #9）で改めた（初回の同意の確認をやめ、設定で止める形に）
- 日付：2026-12-11
- 関連：Issue #8「修正8」（添付「Workbox Offline Google Analytics 導入仕様書」2026-12-09）、PLAN P19-01〜P19-03。PLAN 10.4（外部へ通信しない）・ADR-0012（サイトの情報）を改める

## 背景

Issue #8 で、次の2点の依頼があった。

1. 添付の仕様書をもとに、オフラインファーストのサイトを外部の解析ツールで管理したい
2. 「①このサイトについて ②プライバシーポリシー ③サイト利用規約 ④お問い合わせ」の①〜④の番号を消す

これまでの方針（CLAUDE.md・PLAN 0.2・10.4）は「外部へのリクエストはしない」だった。依頼は、この方針を一部だけ改める判断になる。

仕様書の前提には、次の問題がある。

- 主な方式の `workbox-google-analytics` は非推奨で、GA4 に対応していない（仕様書にも書かれている）。ユニバーサルアナリティクスはすでにデータを受け付けていない。この方式（F-01 の analytics.js / gtag.js のキャッシュ、F-05 の `parameterOverrides`、`cd1`・`cm1`）は使えない
- 仕様書の「代替案（GA4 向け）」は、Measurement Protocol（`/mp/collect`）に送る方式で、API シークレットが要る。シークレットを画面に置くと誰でも読めるため、中継のサーバーを勧めている。GitHub Pages 版にはサーバーがない（PLAN 10.2）
- 測定 ID（G-XXXX）は Issue にない。仕様書の「未決事項」（GA4 か別のツールか、`/g/collect` の再送の検証、48時間を超えるオフラインの扱い）も決まっていない

## 決定

### 解析は「同意した人の、画面の種類だけ」を数える（P19-02）

- 仕様書の代替案の形（画面がページ・時刻・一意の ID を Service Worker に渡す → `workbox-background-sync` の `Queue` に保存 → 再送のときに発生時刻とオフラインの印を付ける）で作る。gtag.js・analytics.js は読み込まない（自前で送るので F-01 のスクリプトのキャッシュは不要。gtag.js は URL・タイトル・参照元を自動で集め、`#/patients/<ID>` のような URL まで送ってしまうため）
- 送り方は2つから選べるようにし、設定はビルドのときの環境変数（GitHub の Actions の変数）で渡す

| 変数 | 内容 |
| --- | --- |
| `ANALYTICS_ID` | GA4 の測定 ID（`G-` で始まる）。空なら解析をしない（同意の確認も出さず、通信も増えない） |
| `ANALYTICS_MODE` | `gtag`（既定）：GA4 のタグと同じ `https://www.google-analytics.com/g/collect` へ直接送る。シークレット不要。オフラインで遅れた分は `qt`（待った時間）と `epn.queue_time_sec` を付ける。`relay`：Measurement Protocol の形（`timestamp_micros` に発生時刻）で中継サーバーへ送る。中継サーバーが `api_secret` を足して `/mp/collect` へ送る |
| `ANALYTICS_ENDPOINT` | `relay` のときの中継サーバーの URL（https のみ）。`gtag` のときは空でよい |

- `gtag` の `/g/collect` は Google が公開している仕様ではない（gtag.js が使っている形）。`qt` で発生時刻が直るかは、仕様書の未決事項のとおり検証が要る。どの場合でも、オフラインで遅れて送ったものは `network_status=offline` で見分けられる。発生時刻を確実に残したいときは `relay` を使う
- API シークレットはアプリにもリポジトリにも置かない

### 送るもの・送らないもの

- 送る：ルートの型（`/patients/:id` のように ID を落としたもの。知らないパスは `/other`）、`online`／`offline`、開いた時刻、端末ごとのランダムな番号（`client_id`。同意したときに localStorage に作る）、タブごとの番号、一意のイベント ID。広告のパーソナライズは止める（`npa=1`／`non_personalized_ads`）
- 送らない：画面のタイトル・URL のハッシュ・参照元・利用者や患者の名前・ID・入力した文・記録。`sanitizeRoute` と `buildHit` の単体テストで、ID が送る内容に入らないことを確かめる
- GA4 は URL の `#` 以降を捨てるので、ページの場所は `https://…/kaigo-test/patients/:id` のような仮のパスにする

### 同意（仕様書の「同意管理」）

- 既定は「未同意」。ログインしたあとの画面の下に確認を出し、「同意する」「同意しない」を選ぶまで計測を作らず、キューにも入れない
- 設定の「アクセス解析」でいつでも変えられる。やめたときは `client_id` を消し、Service Worker にキューを空にさせる
- クッキーは使わない（送るのは Service Worker の `fetch` で、`credentials: 'omit'`・`no-referrer`）

### オフラインと再送（仕様書の F-02・F-03・F-07、非機能要件）

- Service Worker がまず送り、通信できなければ IndexedDB（`workbox-background-sync`）のキューに入れる。キューに入れるのは解析の値だけで、利用者データではない（暗号化のミドルウェアの対象外。CLAUDE.md の「利用者データ」に当たらない）
- 通信が戻ったら Background Sync で送る。Background Sync のないブラウザ（Safari・Firefox）では、Service Worker が起動したときと、次の計測が送れたときに送る
- 送れたものはキューから消し、送れなければ残す（二重に数えない）。発生の順に送る
- 48時間（`MAX_RETENTION_MINUTES`）を過ぎたものは送らずに捨てる。GA4 の Measurement Protocol が過去の時刻として受け付ける範囲（Google の文書では72時間。Q-020 で確かめる）に収まるようにした

### CSP・COEP

- 送るのは Service Worker なので、画面の CSP には縛られない。念のため、設定があるビルドだけ `connect-src` に収集先のオリジンを1つ足す（`script-src` は変えない）
- `no-cors` で送り、応答は読まない（COEP とぶつからない）

### サイトの情報の番号を外す（P19-01）

- ホームと各ページのリンクから①〜④を外し、「このサイトについて」などの名前だけにする（`InfoPage.mark` を削除）

### 文書（P19-03）

- プライバシーポリシーに「5. アクセス解析（Google アナリティクス）」を足し、「4.」の「アクセス解析を使いません」を改める。このサイトについての「データの扱い」にも一文足す
- CLAUDE.md・PLAN 0.2・10.4・セキュリティレビュー・通信の確かめ方に、解析だけの例外を書く

## 影響

- 測定 ID を設定するまでは、公開版の動きは今までと同じ（外への通信なし）。CI の E2E（`network.spec.ts`）は、設定のないビルドで「外部への通信なし」を確かめ続ける
- 設定したあとは、同意した端末から Google へ、画面の種類と時刻が送られる。患者の情報は送らない
- Playwright の Service Worker の通信の横取りは Chromium だけなので、オフラインの再送は Chromium（Background Sync あり）と WebKit（なし）で手元で確かめた。実機での確認と、GA4 のリアルタイムの画面での確認は Q-020

## 決めてもらうこと（Q-020）

- GA4 の測定 ID。`gtag` で直接送るか、中継サーバー（Cloudflare Workers など）を立てて `relay` にするか
- 本物の GA4 のプロパティで、計測がリアルタイムのレポートに出るか、`/g/collect` の再送で時刻が直るかの検証（GA4 のリアルタイム・DebugView。手元の確認では Google への送信を横取りしたので、まだ本物では確かめていない）
- プライバシーポリシーの改定の法務の確認（Q-006・Q-019 とあわせて）
