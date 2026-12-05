import { defineConfig, devices } from '@playwright/test';

/** E2E（P9-02）：本番ビルドを vite preview で配信して確かめる。先に pnpm build が必要 */
export default defineConfig({
  testDir: 'e2e',
  timeout: 120_000,
  expect: { timeout: 20_000 },
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:4173/kaigo-test/',
    locale: 'ja-JP',
    timezoneId: 'Asia/Tokyo',
    serviceWorkers: 'block',
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'mobile', use: { ...devices['Pixel 7'] }, testIgnore: /(speech|bench).spec/u },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] }, testIgnore: /(speech|bench).spec/u },
    { name: 'webkit', use: { ...devices['iPad (gen 7) landscape'] }, testIgnore: /(speech|bench).spec/u },
  ],
  webServer: {
    command: 'pnpm exec vite preview --port 4173 --strictPort',
    url: 'http://localhost:4173/kaigo-test/',
    reuseExistingServer: true,
    timeout: 60_000,
  },
});
