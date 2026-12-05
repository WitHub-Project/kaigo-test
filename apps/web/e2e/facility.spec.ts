import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { setupWithPatient, TEST_PATIENT } from './fixtures';

test('施設の設定を書き出し、患者を含めずに読み込める', async ({ page }) => {
  await setupWithPatient(page);
  await page.goto('#/settings');
  const memo = page.getByRole('heading', { name: '施設のメモ' }).locator('..');
  await memo.getByLabel('内容').fill('夜間の連絡先は内線200');
  await memo.getByRole('button', { name: '保存' }).click();

  const card = page.getByRole('heading', { name: '施設ごとの設定' }).locator('..');
  const [dl] = await Promise.all([page.waitForEvent('download'), card.getByRole('button', { name: 'この端末の設定を書き出す' }).click()]);
  const path = await dl.path();
  const text = readFileSync(path, 'utf8');
  expect(text).toContain('夜間の連絡先は内線200');
  expect(text).not.toContain(TEST_PATIENT);

  await card.getByLabel('施設の設定ファイル（.json）を読み込む').setInputFiles({ name: 'other.json', mimeType: 'application/json', buffer: Buffer.from('{"kind":"x"}') });
  await expect(card.getByText('このアプリの施設の設定ファイルではありません')).toBeVisible();
  await card.getByLabel('施設の設定ファイル（.json）を読み込む').setInputFiles(path);
  await expect(card.getByText(/施設のメモ1件/)).toBeVisible();
  await card.getByRole('button', { name: 'この設定にする' }).click();
  await expect(card.getByText('設定を読み込みました')).toBeVisible();
});
