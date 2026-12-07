/**
 * src/features/Navi.tsx の文言（P14-06）。「知って得する！お役立ちナビ」
 * 記事は後日載せる。載せるときは items の body に段落を入れる（空のあいだは「工事中」と出す）
 */
export interface NaviItem {
  id: string;
  icon: string;
  title: string;
  sub: string;
  /** 記事の段落。空なら「工事中」 */
  body: readonly string[];
}

export const naviText = {
  title: '知って得する！お役立ちナビ',
  homeSub: '介護に役立つ情報',
  lead: '介護に役立つ情報をまとめていきます。項目を選んでください。',
  wip: '🚧 工事中',
  wipBody: 'この項目の記事は準備中です。公開まで、しばらくお待ちください。',
  notFound: 'この項目は見つかりませんでした。',
  backToList: '一覧へ戻る',
  items: [
    { id: 'basics', icon: '🧠', title: '認知症の基礎知識', sub: '種類・よくある症状・進み方', body: [] },
    { id: 'validation', icon: '🤝', title: 'バリデーションのコツ', sub: '共感・傾聴・転換の使い分け', body: [] },
    { id: 'daily', icon: '🍚', title: '食事・入浴・排せつの工夫', sub: '毎日のケアを楽にするヒント', body: [] },
    { id: 'sleep', icon: '🌙', title: '夕方・夜の落ち着かなさ', sub: '眠りと生活リズムの整え方', body: [] },
    { id: 'home', icon: '🏠', title: '住まいと安全の工夫', sub: '転倒・外出への備え', body: [] },
    { id: 'insurance', icon: '📄', title: '介護保険・制度の使い方', sub: '申請・サービス・費用の目安', body: [] },
    { id: 'consult', icon: '☎️', title: '相談できる窓口', sub: '地域包括支援センターなど', body: [] },
    { id: 'selfcare', icon: '🌿', title: '介護する人のこころとからだ', sub: '疲れをためないために', body: [] },
  ] satisfies NaviItem[],
} as const;
