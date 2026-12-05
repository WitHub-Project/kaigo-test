import { Card, Page } from '../ui/kit';
import { helpText as M } from '../messages/screens/help';

const FAQ: [string, string][] = [
  [M.t01 /* 記録はどこに保存されますか？ */, M.t02 /* この端末のブラウザの中に、PINから作った鍵で暗… */],
  [M.t03 /* 音声は録音されますか？ */, M.t04 /* 録音しません。端末の中で文字にしたあと、音声は捨… */],
  [M.t05 /* 声かけの文はAIが作っていますか？ */, M.t06 /* 作っていません。専門家が監修する定型文（デモ版で… */],
  [M.t07 /* 3つの声かけの違いは？ */, M.t08 /* 「共感」は気持ちを受け止める、「傾聴」は話を聴く… */],
  [M.t09 /* うまく聞き取れないときは？ */, M.t10 /* 端末を本人に少し近づけるか、介護者が本人の言葉を… */],
  [M.t11 /* 介護者の声が混ざります */, M.t12 /* 介護者が話すときは「話す（介護者）」ボタンを押し… */],
  [M.t13 /* 緊急の通知が出ました */, M.t14 /* 痛み・転倒・自傷・虐待の疑いなどの言葉や叫び声を… */],
  [M.t15 /* PINを忘れました */, M.t16 /* ほかの管理者に「PINを再設定」してもらってくだ… */],
  [M.t17 /* 登録できる人数は？ */, M.t18 /* 無料版では「有効」の方を3名まで登録できます。「… */],
  [M.t19 /* 通信がなくても使えますか？ */, M.t20 /* 一度開いてAIのモデルを取得すれば、通信なしで使… */],
];

/** 使い方とよくある質問（P10） */
export function Help() {
  return (
    <Page title={M.t21 /* 使い方とよくある質問 */}>
      <Card className="space-y-2">
        <h2 className="text-lg font-bold">{M.t22 /* 基本の流れ */}</h2>
        <ol className="list-decimal space-y-1 pl-5">
          <li>{M.t23 /* ホームで対応する方を選び、「聞き取り開始」を押し… */}</li>
          <li>{M.t24 /* ご本人の言葉を聞き取ると、声かけの候補が3つ出ま… */}</li>
          <li>{M.t25 /* 合わないときは「次の候補」、場面が違うときは「場… */}</li>
          <li>{M.t26 /* 終わったら「終了」を押し、ご様子（落ち着いた・変… */}</li>
        </ol>
      </Card>
      <Card className="space-y-2">
        <h2 className="text-lg font-bold">{M.t27 /* キーボード */}</h2>
        <p className="text-sm">{M.t28 /* 聞き取りの画面で、Space の長押しで「話す（… */}</p>
      </Card>
      {FAQ.map(([q, a]) => (
        <Card key={q}>
          <details>
            <summary className="cursor-pointer font-bold">{q}</summary>
            <p className="mt-2">{a}</p>
          </details>
        </Card>
      ))}
    </Page>
  );
}
