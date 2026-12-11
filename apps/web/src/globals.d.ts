/** コンテンツの署名を確かめる公開鍵（ビルド時に埋め込む。content:build 前は null） */
declare const __CONTENT_PUBLIC_KEY__: JsonWebKey | null;

/** アクセス解析の設定（ビルドのときの環境変数。P19-02・ADR-0013） */
interface ImportMetaEnv {
  readonly VITE_ANALYTICS_ID?: string;
  readonly VITE_ANALYTICS_MODE?: string;
  readonly VITE_ANALYTICS_ENDPOINT?: string;
  readonly VITE_ANALYTICS_SITE_URL?: string;
}
