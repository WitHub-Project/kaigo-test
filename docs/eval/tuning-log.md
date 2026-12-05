# 調整用の記録（P9-03）

施設が**任意で**提供する、声かけの選び方の調整のための記録。設定 →「声かけの選び方の調整用の記録を書き出す」で、管理者が端末から書き出す（監査ログに残る）。端末から自動で送ることはない。

## 含めないもの

発話の文字、患者の名前・呼び名・ID、利用者、日時、施設の申し送り、患者専用の声かけの本文（ID も `own` に置き換える）。

## 形式（JSONL、1行が1回の提示）

```json
{"v":1,"categoryId":"U01","confidence":0.612,"categoryCorrected":false,"swapped":true,"outcome":"calm",
 "groups":[{"type":"empathy","rank":1,"items":[{"templateId":"T-001","b":[0.8,1,0,0.5,0,1,0]}],"usedIndex":0}]}
```

- `b`：点数の内訳。順は `sim, emo, flow, fit, tsubo, time, own`（`packages/engine/src/tuning.ts` の `BREAKDOWN_KEYS`）
- `items[0]` が最初に示した文、続きが「次の候補」（最大5件）
- `outcome`：対話のあとの様子（未評価は null）

## 分析

```sh
pnpm --filter @yorisoi/eval tune 施設A.jsonl 施設B.jsonl > docs/eval/tuning-YYYYMMDD.md
```

- 係数：使った文が同じ枠のほかの候補より上に来る割合（落ち着いた対話は1、変わらない・未評価は0.5、悪化は数えない）を最大にする係数を、決まった順の格子探索で探す。`sim` は基準として固定。比較の組が200未満なら参考値
- 閾値：カテゴリの自信の度合いごとに、介護者が場面を直した割合を出し、それより上のどの区間でも20%以下になる下限を `minCategoryConfidence` の目安にする
- 提案は自動では反映しない。`content/source` の scoring を書き換え、評価（`pnpm --filter @yorisoi/eval eval`）で下がらないことを確かめてから監修に回す
