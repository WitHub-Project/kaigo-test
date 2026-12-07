import { defineConfig } from 'vitest/config';
import type { Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const base = process.env.BASE_PATH ?? '/kaigo-test/';

/** コンテンツの署名を確かめる公開鍵（pnpm content:build が作る。P2-14・ADR-0006） */
const keyPath = resolve(import.meta.dirname, '../../content/build/content-public-key.json');
const contentPublicKey = existsSync(keyPath) ? readFileSync(keyPath, 'utf8') : 'null';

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
  "connect-src 'self'",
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
  worker: { format: 'es' },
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
