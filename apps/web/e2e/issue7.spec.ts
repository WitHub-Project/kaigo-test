import { expect, test } from '@playwright/test';
import { setupWithPatient } from './fixtures';

test('患者の上限は30名で、すべて無料（P18-01）', async ({ page }) => {
  await setupWithPatient(page);
  await page.getByRole('navigation', { name: 'メニュー' }).getByRole('link', { name: '患者' }).click();
  await expect(page.getByText(/登録数（有効）\s*1／30名/u)).toBeVisible();
  await expect(page.getByText('（無料。「閲覧のみ」「アーカイブ」は数えません）')).toBeVisible();
  await expect(page.getByText(/プラン/u)).toHaveCount(0);
});

test('お役立ちナビの「介護施設ナビ」は「相談できる窓口」の上にあり、広告の枠を出す（P18-02）', async ({ page }) => {
  await setupWithPatient(page);
  await page.getByRole('link', { name: /知って得する！お役立ちナビ/ }).click();
  await expect(page.getByRole('link', { name: /介護施設ナビ/ })).toBeVisible();
  const titles = await page.locator('main a').evaluateAll((as) => as.map((a) => a.querySelector('.text-lg')?.textContent ?? ''));
  const i = titles.indexOf('介護施設ナビ');
  expect(i).toBeGreaterThanOrEqual(0);
  expect(titles[i + 1]).toBe('相談できる窓口');

  await page.getByRole('link', { name: /介護施設ナビ/ }).click();
  const slot = page.getByRole('region', { name: '介護施設ナビ（広告の枠）' });
  await expect(slot).toBeVisible();
  await expect(slot.getByText('広告', { exact: true })).toBeVisible();
  await expect(slot).toContainText('準備中');
  await expect(page.getByText('🚧 工事中')).toHaveCount(0);
});

test('「使い方とよくある質問」の下にサイトの情報のリンクがあり、それぞれ開ける（P18-03。番号なし：P19-01）', async ({ page }) => {
  await setupWithPatient(page);
  const links = page.getByRole('navigation', { name: 'このサイトの情報' }).getByRole('link');
  await expect(links).toHaveText(['このサイトについて', 'プライバシーポリシー', 'サイト利用規約', 'お問い合わせ', '外部送信について']);
  // 「使い方とよくある質問」のすぐ下に並ぶ
  const helpBox = (await page.getByRole('link', { name: '使い方とよくある質問' }).boundingBox())!;
  const navBox = (await page.getByRole('navigation', { name: 'このサイトの情報' }).boundingBox())!;
  expect(navBox.y).toBeGreaterThan(helpBox.y);

  for (const [name, heading] of [
    ['このサイトについて', 'デモ版について'],
    ['プライバシーポリシー', '3. アクセス解析ツールと外部送信'],
    ['サイト利用規約', '第2条（本アプリの性質）'],
    ['お問い合わせ', 'お問い合わせの窓口'],
    ['外部送信について', 'アクセス解析（Google アナリティクス）'],
  ] as const) {
    await page.getByRole('navigation', { name: 'このサイトの情報' }).first().getByRole('link', { name }).click();
    await expect(page.getByRole('heading', { name, level: 1 })).toBeVisible();
    await expect(page.getByRole('heading', { name: heading })).toBeVisible();
    await expect(page.getByText('法務の確認を受ける前の原案')).toBeVisible();
    await page.getByRole('link', { name: 'ホームへ戻る' }).click();
    await expect(page.getByRole('button', { name: /聞き取り開始/ })).toBeVisible();
  }
});
