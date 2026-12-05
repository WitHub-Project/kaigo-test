# PoC のまとめと方式の決定（P1-14・ゲートG1）

2026-12-05 時点。計測は開発用PC（Windows 11）の Node 24 上の onnxruntime-web（WASM・1スレッド）で行った。
ブラウザと実機（iPad・4GB端末）での計測は【実機】の作業として `docs/questions.md` に残している。
数値の詳細は `bench-node.md`（`pnpm --filter @yorisoi/eval bench --write` で更新）。

## 決定

| 項目 | 採用 | 理由 |
| --- | --- | --- |
| 発話区間検出 | Silero VAD v6.3（16kHz、op15、2.3MB） | 1窓（32ms）の処理が約0.2ms。終端の無音（既定800ms）は `Segmenter` で設定できる |
| 音声認識 | ReazonSpeech k2 v2（Zipformer transducer、int8、約160MB）を onnxruntime-web で直接動かす | 日本語専用で精度が高い。sherpa-onnx の日本語向け WASM の配布物がないため、特徴量（kaldi 互換の fbank）と greedy 探索を TypeScript で実装した。実時間比は約0.09、3秒の発話で約0.3秒 |
| 文の埋め込み | ruri-v3-30m（量子化、37MB、256次元） | 1文あたり約3〜5ms、読み込み約0.25秒。日本語の短文で意味の近さが取れる |
| 形態素解析 | `Intl.Segmenter('ja')`＋規則 | 「本人の言葉」の取り出し（名詞のまとまり）に必要な分割が得られる。辞書の追加の配信（数十MB）が要らない |
| モデルの保存 | Cache Storage（Service Worker が `/models/` を CacheFirst で保存） | 同じオリジンからの取得だけで済み、OPFS の対応差を避けられる。読み込み時に SHA-256 を確かめる |
| スレッド | `crossOriginIsolated` のときだけ WASM のスレッドを使い、それ以外は1スレッド | GitHub Pages はヘッダーを付けられないため、Service Worker で COOP/COEP を付ける（ADR-0006） |

採用しなかったもの：

- **Web Speech API（processLocally）**：端末内での認識が使えるブラウザが限られ、使えない場合にクラウドへ送る実装があるため、今回は使わない（患者の音声を端末の外へ送らない原則を、ブラウザの実装に頼らずに守る）
- **Moonshine・Whisper**：日本語の精度と大きさで ReazonSpeech を上回る見込みがないため、今回は同梱しない
- **ruri-v3-70m・multilingual-e5-small**：30m で速さと近さの取り方が十分なため、比較は評価データ（P9-02）がそろってから行う

## 計測の要点（Node・WASM・1スレッド）

- 音声認識：9文（Windows の音声合成による仮の評価セット）で CER 9.7%。誤りの多くは表記の違い（「ご飯」と「ごはん」など）
- 高齢者の発話・方言・雑音のある環境での精度は、評価セット（P1-09【人】）がそろってから測る
- 発話の終わりから候補の表示まで：終端の無音 800ms ＋ 認識 約0.3秒 ＋ 埋め込み・採点 数十ms で、仕様の目標（2秒以内）に収まる見込み

## 決めた閾値（仮。評価データで見直す）

- VAD：話し始め 0.5、話し終わり 0.35、終端の無音 800ms、最短 250ms、前置き 300ms、最長 15秒
- 音声認識の信頼度（出力した文字の事後確率の平均）が 0.5 未満なら「聞き取れなかった」扱い（`scoring.json` の `minAsrConfidence`）
