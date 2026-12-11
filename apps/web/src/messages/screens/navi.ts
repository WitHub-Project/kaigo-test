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
  /** 広告（アフィリエイト）の枠なら true。記事の代わりに facility の枠を出す（P18-02） */
  affiliate?: boolean;
}

/** 介護施設ナビに載せる外部の検索サービス（アフィリエイトのリンク）。決まったら facility.links に足す */
export interface AffiliateLink {
  /** リンクの文字（例：「〇〇で老健を探す」） */
  label: string;
  /** 提携先から渡された URL（https のみ。画像やスクリプトの広告タグは CSP で動かないので、文字のリンクにする） */
  url: string;
  /** 補足（任意） */
  note?: string;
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
    // 介護施設ナビ（P18-02）：「相談できる窓口」の上に置く
    { id: 'facility', icon: '🏥', title: '介護施設ナビ', sub: '老健などの介護施設を探す', body: [], affiliate: true },
    { id: 'consult', icon: '☎️', title: '相談できる窓口', sub: '地域包括支援センターなど', body: [] },
    { id: 'selfcare', icon: '🌿', title: '介護する人のこころとからだ', sub: '疲れをためないために', body: [] },
  ] satisfies NaviItem[],
  /** 介護施設ナビ（P18-02）。老健施設の検索エンジンのアフィリエイトを貼る枠 */
  facility: {
    pr: '広告',
    tileSuffix: '（広告）',
    region: '介護施設ナビ（広告の枠）',
    lead: '介護老人保健施設（老健）などの介護施設を、地域や条件から探せる外部の検索サービスをご紹介します。',
    empty: 'ご紹介する検索サービスを準備中です。公開まで、しばらくお待ちください。',
    notes: [
      'この枠は広告です。リンク先は外部のサイトで、当サイトが紹介料を受け取ることがあります。',
      'リンクを押しても、患者さんの情報（呼び名・記録など）は送られません。リンク先での情報の扱いは、リンク先の方針によります。',
    ],
    newTab: '（新しいタブで開きます）',
    links: [] as readonly AffiliateLink[],
  },
} as const;
