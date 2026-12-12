import { expect, test } from '@playwright/test';
import { setupWithPatient } from './fixtures';

test('サイトの情報のリンクに①〜④の番号を付けない（P19-01）', async ({ page }) => {
  await setupWithPatient(page);
  const nav = page.getByRole('navigation', { name: 'このサイトの情報' });
  await expect(nav.getByRole('link')).toHaveCount(5);
  await expect(nav).not.toContainText(/[①②③④]/u);
  await nav.getByRole('link', { name: 'プライバシーポリシー' }).click();
  await expect(page.getByRole('navigation', { name: 'このサイトの情報' })).not.toContainText(/[①②③④]/u);
});

// プライバシーポリシーの中身と、同意の確認をやめたことは issue9.spec.ts（P20-01〜03）
