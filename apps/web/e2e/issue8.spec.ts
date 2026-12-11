import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { setupWithPatient } from './fixtures';

/** このビルドにアクセス解析の設定があるか（CSP の connect-src に収集先が足されている） */
async function analyticsConfigured(page: Page): Promise<boolean> {
  return page.evaluate(() => {
    const csp = document.querySelector('meta[http-equiv="Content-Security-Policy"]')?.getAttribute('content') ?? '';
    const connect = csp.split(';').find((d) => d.trim().startsWith('connect-src')) ?? '';
    return connect.trim().split(/\s+/u).length > 2;
  });
}

test('サイトの情報のリンクに①〜④の番号を付けない（P19-01）', async ({ page }) => {
  await setupWithPatient(page);
  const nav = page.getByRole('navigation', { name: 'このサイトの情報' });
  await expect(nav.getByRole('link')).toHaveCount(4);
  await expect(nav).not.toContainText(/[①②③④]/u);
  await nav.getByRole('link', { name: 'プライバシーポリシー' }).click();
  await expect(page.getByRole('navigation', { name: 'このサイトの情報' })).not.toContainText(/[①②③④]/u);
});

test('プライバシーポリシーに、アクセス解析で送るものと送らないものを書く（P19-03）', async ({ page }) => {
  await setupWithPatient(page);
  await page.getByRole('navigation', { name: 'このサイトの情報' }).getByRole('link', { name: 'プライバシーポリシー' }).click();
  await expect(page.getByRole('heading', { name: '5. アクセス解析（Google アナリティクス）' })).toBeVisible();
  await expect(page.getByText(/利用者が同意した場合に限り/u)).toBeVisible();
  await expect(page.getByText(/48時間を過ぎた分は送らずに捨てます/u)).toBeVisible();
  await expect(page.getByText(/アクセス解析・広告の追跡・クッキーを使いません/u)).toHaveCount(0);
});

test('同意の確認は、解析の設定があるときだけ出て、選ぶと消える。同意する前は外へ送らない（P19-02）', async ({ page, baseURL }) => {
  const origin = new URL(baseURL!).origin;
  const external: string[] = [];
  page.on('request', (r) => {
    const u = r.url();
    if (!u.startsWith(origin) && !u.startsWith('data:') && !u.startsWith('blob:')) external.push(u);
  });
  await setupWithPatient(page, { keepAnalyticsPrompt: true });
  const banner = page.getByRole('region', { name: 'アクセス解析へのご協力のお願い' });
  if (!(await analyticsConfigured(page))) {
    // 測定 ID のないビルド（今の公開版）：確認も設定の項目も出さない
    await expect(banner).toHaveCount(0);
    await page.getByRole('navigation', { name: 'メニュー' }).getByRole('link', { name: '設定' }).click();
    await expect(page.getByRole('heading', { name: '設定', level: 1 })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'アクセス解析' })).toHaveCount(0);
    expect(external).toEqual([]);
    return;
  }
  await expect(banner).toBeVisible();
  expect(external, '同意する前の外への通信').toEqual([]);
  const axe = await new AxeBuilder({ page }).include('[role="region"]').withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(axe.violations).toEqual([]);
  // 聞き取りの画面では出さない
  await page.getByRole('button', { name: /聞き取り開始/ }).click();
  await expect(banner).toHaveCount(0);
  await page.evaluate(() => {
    location.hash = '#/';
  });
  await expect(banner).toBeVisible();
  await banner.getByRole('button', { name: '同意しない' }).click();
  await expect(banner).toHaveCount(0);
  await page.getByRole('navigation', { name: 'メニュー' }).getByRole('link', { name: '設定' }).click();
  await expect(page.getByRole('heading', { name: 'アクセス解析' })).toBeVisible();
  await expect(page.getByRole('checkbox', { name: /アクセス解析に協力する/u })).not.toBeChecked();
  expect(external).toEqual([]);
});
