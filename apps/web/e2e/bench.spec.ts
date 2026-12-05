import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from '@playwright/test';
import { setupWithPatient } from './fixtures';

/** 性能の計測画面（P9-05）：モデルを取得して測り、録音ファイルでも文字起こしの時間を測る */
const ROOT = resolve(import.meta.dirname, '../../..');
const AUDIO = resolve(ROOT, '.cache/audio/u01.wav');
const HAS = existsSync(resolve(import.meta.dirname, '../public/models/models-manifest.json')) && existsSync(AUDIO);

test.skip(!HAS, 'モデルか評価用の録音がありません');

test('性能の計測で、目標との比べと録音の文字起こしが出る', async ({ page }) => {
  test.setTimeout(400_000);
  await setupWithPatient(page);
  const embedRow = page.locator('li', { hasText: '文の理解' });
  await embedRow.getByRole('button', { name: '取得する' }).click();
  await expect(embedRow.getByText('✓ 取得済み')).toBeVisible({ timeout: 180_000 });
  await page.locator('li', { hasText: '音声認識' }).getByRole('button', { name: '取得する' }).click();
  await expect(page.getByRole('heading', { name: '端末内のAIモデル' })).toBeHidden({ timeout: 180_000 });

  await page.goto('#/settings');
  await page.getByRole('link', { name: /この端末の性能を測る/ }).click();
  await page.getByRole('button', { name: '測定を始める' }).click();
  const table = page.getByRole('table');
  await expect(table.or(page.getByText(/測れませんでした/u))).toBeVisible({ timeout: 240_000 });
  await expect(page.getByText(/測れませんでした/u)).toBeHidden();
  for (const row of ['判断（埋め込み＋採点）', '文字起こし（3秒の音声）', '発話の終わりから候補まで（文字起こし＋判断）', 'モデルの合計']) {
    await expect(table.getByRole('rowheader', { name: row })).toBeVisible();
  }
  await expect(table.getByText(/中央値 \d+ms・95% \d+ms（30回）/u)).toBeVisible();
  await expect(table.getByText(/中央値 \d+ms・95% \d+ms（10回）/u).first()).toBeVisible();

  await page.getByLabel(/音声ファイルでも測る/).setInputFiles(AUDIO);
  await expect(page.getByText(/文字起こし：「.*(家|帰).*」/u)).toBeVisible({ timeout: 60_000 });
  // 表の中身を報告に使えるよう、ログに出す
  console.info((await table.innerText()).replace(/\t/gu, ' | '));
});
