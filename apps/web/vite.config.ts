import { defineConfig } from 'vitest/config';
import { loadEnv } from 'vite';
import type { Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { endpointOrigin, parseConfig } from './src/lib/analytics/hit.ts';

const base = process.env.BASE_PATH ?? '/kaigo-test/';

/** コンテンツの署名を確かめる公開鍵（pnpm content:build が作る。P2-14・ADR-0006） */
const keyPath = resolve(import.meta.dirname, '../../content/build/content-public-key.json');
const contentPublicKey = existsSync(keyPath) ? readFileSync(keyPath, 'utf8') : 'null';

/**
 * アクセス解析の設定（P19-02・ADR-0013）。GitHub の Actions の変数から渡す。測定 ID がなければ解析はしない
 */
const env = loadEnv(process.env.NODE_ENV === 'production' ? 'production' : 'development', import.meta.dirname, 'VITE_');
const analytics = parseConfig({
  measurementId: env.VITE_ANALYTICS_ID,
  mode: env.VITE_ANALYTICS_MODE,
  endpoint: env.VITE_ANALYTICS_ENDPOINT,
  siteUrl: env.VITE_ANALYTICS_SITE_URL || 'https://example.invalid/',
});

/**
 * 本番ビルドだけに CSP を <meta> で入れる（GitHub Pages はヘッダーを設定できない：ADR-0006）。
 * 開発サーバーは React の HMR がインラインスクリプトを使うため付けない。
 */
const CSP = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "style-src 'self'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  // 解析を使うときだけ、収集先のオリジンを1つ足す（送るのは Service Worker だが、念のため画面の側も合わせる）
  analytics ? `connect-src 'self' ${endpointOrigin(analytics)}` : "connect-src 'self'",
  "worker-src 'self' blob:",
  "media-src 'self' blob:",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
].join('; ');

function cspMeta(): Plugin {
  return {
    name: 'yorisoi-csp-meta',
    apply: 'build',
    transformIndexHtml(html) {
      return html.replace(
        '<!--CSP-->',
        `<meta http-equiv="Content-Security-Policy" content="${CSP}" />`,
      );
    },
  };
}

/**
 * onnxruntime-web の WASM が確保するメモリの上限を下げる（P11-10）。
 * 同梱版は共有メモリの上限を 4GB（65536 ページ）にしている。iPhone・iPad の Safari は共有メモリの上限分を
 * 先に確保しようとして「RangeError: Out of memory」で失敗するため、上限を ORT_MAX_PAGES にする
 */
const ORT_MAX_PAGES = 16384; // 1GB（Chromium で 512MB でも動くことを確かめた。長い発話のために余裕を持たせる）
const ORT_MEMORY = 'new WebAssembly.Memory({initial:256,maximum:65536,shared:!0})';

function ortMemoryCap(): Plugin {
  return {
    name: 'yorisoi-ort-memory-cap',
    enforce: 'pre',
    transform(code, id) {
      if (!id.includes('onnxruntime-web') || !code.includes('new WebAssembly.Memory(')) return null;
      if (!code.includes(ORT_MEMORY)) {
        this.error(`onnxruntime-web のメモリ確保の書き方が変わりました（${id}）。ortMemoryCap を直してください`);
      }
      return { code: code.split(ORT_MEMORY).join(ORT_MEMORY.replace('65536', String(ORT_MAX_PAGES))), map: null };
    },
  };
}

export default defineConfig({
  base,
  define: {
    __CONTENT_PUBLIC_KEY__: contentPublicKey,
  },
  plugins: [
    react(),
    tailwindcss(),
    cspMeta(),
    VitePWA({
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      registerType: 'prompt',
      injectRegister: false,
      manifest: {
        name: '寄り添いノート（デモ版）',
        short_name: '寄り添いノート',
        description: 'バリデーション・メソッドにもとづく認知症ケアの声かけを、端末の中のAIで支える道具（デモ版・未監修）',
        lang: 'ja',
        start_url: base,
        scope: base,
        display: 'standalone',
        background_color: '#f7f5f0',
        theme_color: '#2f5d50',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      injectManifest: {
        globPatterns: ['**/*.{js,mjs,css,html,svg,png,json,wasm,bin}'],
        // 大きなモデルはアプリが確かめてから別に保管する（P7-03）。一覧（manifest）だけ事前に保管する
        globIgnores: ['models/vad/**', 'models/asr/**', 'models/embed/**'],
        maximumFileSizeToCacheInBytes: 40 * 1024 * 1024,
        rollupFormat: 'iife',
      },
      devOptions: { enabled: false },
    }),
  ],
  worker: { format: 'es', plugins: () => [ortMemoryCap()] },
  optimizeDeps: { exclude: ['onnxruntime-web'] },
  build: { target: 'es2022', sourcemap: true },
  server: {
    headers: {
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Cross-Origin-Embedder-Policy': 'require-corp',
    },
  },
  preview: {
    headers: {
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Cross-Origin-Embedder-Policy': 'require-corp',
    },
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.{ts,tsx}'],
  },
});
