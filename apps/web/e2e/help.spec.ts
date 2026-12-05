import { expect, test } from '@playwright/test';
import { setupWithPatient } from './fixtures';

test('初回案内から使い方を開け、閉じると出なくなる', async ({ page }) => {
  await setupWithPatient(page);
  const card = page.getByRole('heading', { name: 'はじめての方へ' });
  await expect(card).toBeVisible();
  await page.getByRole('button', { name: '使い方をくわしく見る' }).click();
  for (const h of ['基本の流れ', '復唱（アシスト）のしかた', 'うまくいかないとき（原因別）', '「こんな時どうする？」（相談）の使い方', '緊急の通知が出たら', 'よくある質問']) {
    await expect(page.getByRole('heading', { name: h, exact: true })).toBeVisible();
  }
  await page.getByRole('navigation', { name: 'もくじ' }).getByRole('link', { name: '緊急の通知が出たら' }).click();
  await expect(page.getByRole('heading', { name: '緊急の通知が出たら' })).toBeInViewport();

  await page.goBack();
  await page.getByRole('button', { name: '案内を閉じる' }).click();
  await expect(card).toBeHidden();
  await page.getByRole('link', { name: /使い方とよくある質問/ }).click();
  await page.goBack();
  await expect(card).toBeHidden();
});
