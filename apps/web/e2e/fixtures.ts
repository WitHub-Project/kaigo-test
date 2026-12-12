import { expect, type Page } from '@playwright/test';

/** E2E 専用のテスト用の値（実在の人・本番の PIN ではない） */
export const TEST_ADMIN = { name: 'テスト管理者', pin: '284619' };
export const TEST_PATIENT = '花子';

/**
 * 初回の準備（管理者の登録）から、患者を1人登録してホームに戻るまで。
 * アクセス解析の設定があるビルドでも外へ送らないよう、設定の「アクセス解析」をオフにした状態で始める
 * （初回の同意の確認はない。既定のオンのままを試すときは keepAnalyticsDefault。P19-02・P20-01）
 */
export async function setupWithPatient(page: Page, opts: { keepAnalyticsDefault?: boolean } = {}): Promise<void> {
  if (!opts.keepAnalyticsDefault) {
    await page.addInitScript(() => {
      if (!localStorage.getItem('yorisoi:analytics-consent')) localStorage.setItem('yorisoi:analytics-consent', 'denied');
    });
  }
  await page.goto('./');
  const tryAnyway = page.getByRole('button', { name: /このまま試す/ });
  const setupTitle = page.getByRole('heading', { name: '管理者の登録' });
  await expect(tryAnyway.or(setupTitle)).toBeVisible();
  if (await tryAnyway.isVisible()) await tryAnyway.click();
  await page.getByLabel('お名前（表示用）').fill(TEST_ADMIN.name);
  await page.getByLabel('PIN（6桁以上の数字）').fill(TEST_ADMIN.pin);
  await page.getByLabel('PIN（もう一度）').fill(TEST_ADMIN.pin);
  await page.getByLabel('デモ版であることを理解しました').check();
  await page.getByRole('button', { name: '始める' }).click();
  await expect(page.getByRole('button', { name: /聞き取り開始/ })).toBeVisible({ timeout: 60_000 });

  await page.getByRole('button', { name: '患者を選ぶ' }).click();
  await page.getByRole('button', { name: '＋ 登録' }).click();
  await page.getByLabel('呼ばれたい名前（必須）').fill(TEST_PATIENT);
  await page.getByLabel(/同意を得ました/).check();
  await page.getByRole('button', { name: '登録する' }).click();
  await expect(page.getByText(`${TEST_PATIENT}さん`).first()).toBeVisible();
}
