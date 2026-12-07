import { expect, test } from '@playwright/test';
import { setupWithPatient, TEST_PATIENT } from './fixtures';

test('クイック入力で5つの声かけが出て、評価まで記録できる', async ({ page }) => {
  await setupWithPatient(page);
  await page.getByRole('link', { name: /クイック入力/ }).click();
  await page.getByRole('button', { name: '「家に帰る」' }).click();
  const cards = page.getByRole('article');
  await expect(cards).toHaveCount(5);
  await expect(page.getByRole('article', { name: '共感の声かけ' }).first()).toBeVisible();
  await expect(page.getByText('お家が気になる').first()).toBeVisible();
  await cards.first().getByRole('button', { name: 'この声かけを使う' }).click();
  await expect(cards.first().getByRole('button', { name: /使った/ })).toBeVisible();
  await page.getByRole('button', { name: '終了' }).click();
  await page.getByRole('button', { name: /落ち着いた/ }).click();
  await expect(page.getByRole('button', { name: /聞き取り開始/ })).toBeVisible();

  await page.getByRole('link', { name: /履歴/ }).first().click();
  await expect(page.getByText(`${TEST_PATIENT}さんの履歴`)).toBeVisible();
  await expect(page.getByText('落ち着いた')).toBeVisible();
});

test('文字で入力すると、話の内容に合う声かけと対応のポイントが出る', async ({ page }) => {
  await setupWithPatient(page);
  await page.getByRole('button', { name: /聞き取り開始/ }).click();
  const input = page.getByPlaceholder('ご本人の言葉を文字で入力');
  await input.fill('家に帰りたい、もう帰らないと');
  await page.getByRole('button', { name: '選ぶ' }).click();
  await expect(page.getByRole('article')).toHaveCount(5);
  await expect(page.getByText(/対応のポイント：/)).toBeVisible();
  // 「次の候補」で入れ替えられる
  const first = page.getByRole('article').first();
  const before = await first.locator('p.text-2xl').textContent();
  const next = first.getByRole('button', { name: /次の候補/ });
  if (await next.isVisible()) {
    await next.click();
    await expect(first.locator('p.text-2xl')).not.toHaveText(before ?? '');
  }
  await page.getByRole('button', { name: '終了' }).click();
  await page.getByRole('button', { name: '評価せずに終える' }).click();
});

test('痛みの言葉で緊急の通知が全画面に出る（12.1）', async ({ page }) => {
  await setupWithPatient(page);
  await page.getByRole('button', { name: /聞き取り開始/ }).click();
  await page.getByPlaceholder('ご本人の言葉を文字で入力').fill('胸が痛い、苦しい');
  await page.getByRole('button', { name: '選ぶ' }).click();
  const dialog = page.getByRole('alertdialog');
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText('身体の痛み');
  await dialog.getByRole('button', { name: '対応する' }).click();
  await expect(dialog).toBeHidden();
});

test('状況相談でケース別アドバイスが見つかる', async ({ page }) => {
  await setupWithPatient(page);
  await page.getByRole('link', { name: /こんな時どうする/ }).first().click();
  await page.getByPlaceholder(/夕方になると/).fill('お風呂に誘うと怒って手を払う');
  await page.getByRole('button', { name: '探す' }).click();
  await expect(page.locator('ol > li').first()).toBeVisible();
  await expect(page.getByText(/お風呂|入浴/).first()).toBeVisible();
});

test('ケース集で場面を選ぶと選択肢を畳み、「選び直す」で開ける（P12-03）', async ({ page }) => {
  await setupWithPatient(page);
  await page.goto('./#/cases');
  await page.getByRole('button', { name: '起床・朝' }).click();
  await expect(page.getByRole('button', { name: /場面：起床・朝/ })).toBeVisible();
  // ほかの場面は畳まれて見えない
  await expect(page.locator('button[aria-pressed]')).toHaveCount(0);
  await page.getByRole('button', { name: /選び直す/ }).click();
  await expect(page.getByRole('button', { name: /起床・朝/, pressed: true })).toBeVisible();
  await page.getByRole('button', { name: /起床・朝/ }).click();
  await expect(page.getByRole('button', { name: /起床・朝/, pressed: false })).toBeVisible();
});

test('ホーム画面に追加の手順は「端末での手順」で開き、閉じられる（P12-02）', async ({ page }) => {
  await setupWithPatient(page);
  await expect(page.getByText(/アイコンから全画面で開けて/)).toBeVisible();
  const toggle = page.getByRole('button', { name: '端末での手順' });
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(page.getByText('iPhone・iPad（Safari）')).toBeHidden();
  await toggle.click();
  await expect(page.getByText('iPhone・iPad（Safari）')).toBeVisible();
  await expect(page.locator('#install-steps svg').first()).toBeVisible();
  await page.getByRole('button', { name: '手順を閉じる' }).click();
  await expect(page.getByText('iPhone・iPad（Safari）')).toBeHidden();
});
