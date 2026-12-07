/** src/features/InstallCard.tsx の文言（P6-21・P11-04・P12-02）。本人を尊重する語・やさしい日本語で書く。{0} などは差し込み */
import type { InstallGuideKey } from '../../lib/install-guide';

export const installCardText = {
  t01: "ホーム画面に入れると、アプリとして全画面で使えます。",
  t02: "アプリとして入れる",
  title: "ホーム画面に追加する",
  lead: "ホーム画面（パソコンではアプリ一覧）に入れると、アイコンから全画面で開けて、通信がなくても起動しやすくなります。",
  otherDevices: "ほかの端末での手順",
  stepsToggle: "端末での手順",
  close: "手順を閉じる",
} as const;

/** 手順の文の中で、共有ボタンの絵に置きかえる印（P12-02） */
export const SHARE_ICON = "{share}";

/** 端末・ブラウザごとの手順。{share} は共有ボタンの絵になる */
export const installSteps: Record<InstallGuideKey, { label: string; steps: string[] }> = {
  iosSafari: { label: "iPhone・iPad（Safari）", steps: ["画面の下（iPad は上）にある共有ボタン（{share}）を押す", "「ホーム画面に追加」を選ぶ（見つからないときは下へ動かす）", "右上の「追加」を押す"] },
  iosChrome: { label: "iPhone・iPad（Chrome・Edge）", steps: ["アドレスバーの右にある共有ボタン（{share}）を押す", "「ホーム画面に追加」を選ぶ", "「追加」を押す（iOS 16.4 以降。出ないときは Safari で開いてください）"] },
  iosFirefox: { label: "iPhone・iPad（Firefox）", steps: ["右下のメニュー（≡）を押す", "「共有」を選び、「ホーム画面に追加」を選ぶ", "「追加」を押す（出ないときは Safari で開いてください）"] },
  iosOther: { label: "iPhone・iPad（アプリの中のブラウザ）", steps: ["メニューから「Safari で開く」（ブラウザで開く）を選ぶ", "Safari の共有ボタン（{share}）を押す", "「ホーム画面に追加」→「追加」を押す"] },
  androidChrome: { label: "Android（Chrome）", steps: ["右上のメニュー（⋮）を押す", "「ホーム画面に追加」または「アプリをインストール」を選ぶ", "「インストール」（「追加」）を押す"] },
  androidSamsung: { label: "Android（Samsung Internet）", steps: ["下のメニュー（≡）を押す", "「現在のページを追加」（「ページを追加」）を選ぶ", "「ホーム画面」を選んで「追加」を押す"] },
  androidFirefox: { label: "Android（Firefox）", steps: ["右上（または右下）のメニュー（⋮）を押す", "「インストール」または「ホーム画面に追加」を選ぶ", "「追加」を押す"] },
  androidOther: { label: "Android（そのほかのブラウザ）", steps: ["ブラウザのメニュー（⋮ や ≡）を押す", "「ホーム画面に追加」「アプリをインストール」などを選ぶ", "見つからないときは Chrome で開いてください"] },
  desktopChrome: { label: "パソコン（Chrome）", steps: ["アドレスバーの右にあるインストールのアイコン（画面と↓）を押す", "見つからないときは、右上のメニュー（⋮）→「キャスト、保存、共有」→「ページをアプリとしてインストール」", "「インストール」を押す"] },
  desktopEdge: { label: "パソコン（Edge）", steps: ["右上のメニュー（…）を押す", "「アプリ」→「このサイトをアプリとしてインストール」を選ぶ", "「インストール」を押す"] },
  macSafari: { label: "Mac（Safari）", steps: ["メニューバーの「ファイル」を押す（または共有ボタン {share}）", "「Dock に追加」を選ぶ（macOS Sonoma 以降）", "「追加」を押す"] },
  desktopFirefox: { label: "パソコン（Firefox）", steps: ["Firefox はアプリとしての追加に対応していません", "Chrome か Edge で開いて追加するか、ブックマークに入れてください"] },
  other: { label: "そのほかの端末", steps: ["ブラウザのメニューから「ホーム画面に追加」「アプリとしてインストール」などを選んでください", "見つからないときは Chrome・Edge・Safari で開いてください"] },
};
