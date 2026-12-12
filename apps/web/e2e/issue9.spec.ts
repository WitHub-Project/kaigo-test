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

async function openInfo(page: Page, name: string): Promise<void> {
  await page.getByRole('navigation', { name: 'このサイトの情報' }).first().getByRole('link', { name, exact: true }).click();
  await expect(page.getByRole('heading', { name, level: 1 })).toBeVisible();
}

test('初回に解析・広告の同意の確認を出さない。設定の項目は解析の設定があるときだけで、既定はオン（P20-01）', async ({ page, baseURL }) => {
  const origin = new URL(baseURL!).origin;
  const external: string[] = [];
  page.on('request', (r) => {
    const u = r.url();
    if (!u.startsWith(origin) && !u.startsWith('data:') && !u.startsWith('blob:')) external.push(u);
  });
  await setupWithPatient(page, { keepAnalyticsDefault: true });
  await expect(page.getByRole('region', { name: 'アクセス解析へのご協力のお願い' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: '同意する' })).toHaveCount(0);
  await page.getByRole('navigation', { name: 'メニュー' }).getByRole('link', { name: '設定' }).click();
  await expect(page.getByRole('heading', { name: '設定', level: 1 })).toBeVisible();
  if (!(await analyticsConfigured(page))) {
    // 測定 ID のないビルド（今の公開版）：設定の項目も出さず、外へも送らない
    await expect(page.getByRole('heading', { name: 'アクセス解析' })).toHaveCount(0);
    expect(external).toEqual([]);
    return;
  }
  await expect(page.getByRole('heading', { name: 'アクセス解析' })).toBeVisible();
  const toggle = page.getByRole('checkbox', { name: /アクセス解析に協力する/u });
  await expect(toggle).toBeChecked();
  await toggle.uncheck();
  await expect(toggle).not.toBeChecked();
  expect(await page.evaluate(() => localStorage.getItem('yorisoi:analytics-consent'))).toBe('denied');
});

test('「外部送信について」のページで、送信先・送る情報・止め方・広告の扱いを知らせる（P20-02）', async ({ page }) => {
  await setupWithPatient(page);
  await openInfo(page, '外部送信について');
  const configured = await analyticsConfigured(page);
  await expect(page.getByText(configured ? /この版では、下の「外部送信」を行っています/u : /外部への送信は行っていません/u)).toBeVisible();
  for (const h of ['アクセス解析（Google アナリティクス）', '送信を止める方法', '広告について', '外部へ送信しない情報']) {
    await expect(page.getByRole('heading', { name: h, exact: true })).toBeVisible();
  }
  const table = page.getByRole('table');
  await expect(table.getByRole('rowheader', { name: '送信先' })).toBeVisible();
  await expect(table.getByRole('cell', { name: /Google LLC/u })).toBeVisible();
  await expect(page.getByText(/初めに同意の確認を出しません/u)).toBeVisible();
  await expect(page.getByText(/広告を配信するためのタグや Cookie を使わず/u)).toBeVisible();
  // Google の方針への外部リンクは新しいタブで開く
  const g = page.getByRole('link', { name: 'Google プライバシーポリシー' });
  await expect(g).toHaveAttribute('target', '_blank');
  await expect(g).toHaveAttribute('rel', /noopener/u);
  const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(axe.violations).toEqual([]);
  // プライバシーポリシーへ移れる
  await page.getByRole('main').getByRole('link', { name: 'プライバシーポリシー', exact: true }).first().click();
  await expect(page.getByRole('heading', { name: 'プライバシーポリシー', level: 1 })).toBeVisible();
});

test('プライバシーポリシーを添付の構成（前文と事業者情報・1〜8）で作り直し、これまでの内容も残す（P20-03）', async ({ page }) => {
  await setupWithPatient(page);
  await openInfo(page, 'プライバシーポリシー');
  for (const h of [
    '前文と事業者情報',
    '1. 取得する情報',
    '2. 利用目的',
    '3. アクセス解析ツールと外部送信',
    '4. 第三者提供と外国にある第三者への提供',
    '5. 安全管理措置と保存期間',
    '6. 開示・訂正・利用停止等の請求',
    '7. プライバシーポリシーの改定',
    '8. お問い合わせ窓口',
  ]) {
    await expect(page.getByRole('heading', { name: h, level: 2 })).toBeVisible();
  }
  // これまでの内容（端末の中だけの保存・音声・バックアップ・配信サービス・外部のリンク）
  for (const h of ['端末の中にだけ保存する情報（当方は取得しません）', '配信サービスの記録', '広告と外部のサイトへのリンク', '端末の中の情報とバックアップ']) {
    await expect(page.getByRole('heading', { name: h, level: 3 })).toBeVisible();
  }
  await expect(page.getByText(/録音はせず、外へは送りません/u)).toBeVisible();
  await expect(page.getByText(/最長48時間で自動削除/u)).toBeVisible();
  // 実際の動きと合わない文（Cookie で計測・オプトアウト アドオン・同意したときだけ）は載せない
  await expect(page.getByText(/オプトアウト アドオン/u)).toHaveCount(0);
  await expect(page.getByText(/利用者が同意した場合に限り/u)).toHaveCount(0);
  await expect(page.getByText(/【/u)).toHaveCount(0);
  await expect(page.getByRole('row', { name: /運営者名 Wit Welfare/u })).toBeVisible();
  const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(axe.violations).toEqual([]);
});
