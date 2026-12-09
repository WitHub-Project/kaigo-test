import { expect, test, type Page } from '@playwright/test';
import { setupWithPatient } from './fixtures';

/** 上部のタイトルが画面の一番上に止まっているか（P17-03） */
async function expectTopBarPinned(page: Page, whileScrolled?: () => Promise<void>) {
  // 中身が短い画面でもスクロールできるよう、下に余白を足してから一番下まで送る
  await page.evaluate(() => {
    const spacer = document.createElement('div');
    spacer.id = 'e2e-spacer';
    spacer.style.height = '3000px';
    document.querySelector('[data-top-bar]')!.parentElement!.append(spacer);
    window.scrollTo(0, document.body.scrollHeight);
  });
  const bar = page.locator('[data-top-bar]');
  await expect(bar).toBeVisible();
  await expect(bar).toContainText('バリデーション・メソッド');
  await expect.poll(async () => (await bar.boundingBox())!.y).toBeLessThanOrEqual(1);
  expect((await bar.boundingBox())!.y).toBeGreaterThanOrEqual(-1);
  await whileScrolled?.();
  await page.evaluate(() => {
    document.getElementById('e2e-spacer')?.remove();
  });
}

test('上部のタイトルは、ロック画面を除くすべての画面で上に固定する（P17-03）', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 640 });
  await setupWithPatient(page);
  await expectTopBarPinned(page);
  for (const hash of ['#/patients', '#/consult', '#/history', '#/settings', '#/help', '#/navi', '#/cases', '#/backup']) {
    // 読み直すとロックされるので、アプリの中で移る
    await page.evaluate((h) => (window.location.hash = h), hash);
    const header = page.locator('header:not([data-top-bar])').filter({ has: page.locator('h1') });
    await expect(header).toBeVisible();
    await expect(page.locator('h1')).toHaveCount(1);
    await expectTopBarPinned(page, async () => {
      // 画面の見出しは、タイトルの下に止まる（重ならない）
      const barBox = (await page.locator('[data-top-bar]').boundingBox())!;
      await expect.poll(async () => (await header.boundingBox())?.y ?? -1).toBeGreaterThanOrEqual(barBox.y + barBox.height - 1);
    });
  }
  // 聞き取りの画面でも出す
  await page.evaluate(() => (window.location.hash = '#/'));
  await page.getByRole('button', { name: /聞き取り開始/ }).click();
  await expectTopBarPinned(page);
  await page.getByRole('button', { name: '終了' }).click();
  await page.getByRole('button', { name: '評価せずに終える' }).click();
  await expect(page).toHaveURL(/#\/$/u);
  // ロック画面には出さない
  await page.getByRole('navigation', { name: 'メニュー' }).getByRole('button', { name: 'ロック' }).click();
  await expect(page.getByText('選んだ利用者')).toBeVisible();
  await expect(page.locator('[data-top-bar]')).toHaveCount(0);
});

test('聞き取り：表情・様子を場面を直すの横に同じ大きさで並べ、項目と声の強さを選んだら畳む。対応のポイントは前の対応より上（P17-01・02・04）', async ({ page }) => {
  await setupWithPatient(page);
  await page.getByRole('button', { name: /聞き取り開始/ }).click();
  const nv = page.getByRole('button', { name: /^表情・様子/ });
  // 何も選んでいないときは「（なし）」を出さない
  await expect(nv).toHaveText(/^\W*表情・様子$/u);
  await expect(page.getByText('なし）')).toHaveCount(0);

  const input = page.getByPlaceholder('ご本人の言葉を文字で入力');
  const candidates = page.getByRole('region', { name: '声かけの候補' });
  for (const text of ['家に帰りたい、もう帰らないと', 'お腹がすいた']) {
    await input.fill(text);
    await page.getByRole('button', { name: '選ぶ' }).click();
    await expect(page.getByText(`「${text}」`).first()).toBeVisible();
    await expect(candidates).toHaveAttribute('aria-busy', 'false');
  }

  // 場面を直すと表情・様子は、同じ行に同じ大きさで並ぶ
  const fix = page.getByRole('button', { name: '場面を直す' });
  const a = (await fix.boundingBox())!;
  const b = (await nv.boundingBox())!;
  expect(Math.abs(a.y - b.y)).toBeLessThanOrEqual(1);
  expect(Math.abs(a.width - b.width)).toBeLessThanOrEqual(1);
  expect(Math.abs(a.height - b.height)).toBeLessThanOrEqual(1);
  expect(b.x).toBeGreaterThan(a.x);

  // 項目を1つ選んだだけでは畳まない。声の強さも選んだら畳む
  await nv.click();
  await expect(nv).toHaveAttribute('aria-expanded', 'true');
  await page.getByRole('button', { name: '涙ぐんでいる' }).click();
  await expect(candidates).toHaveAttribute('aria-busy', 'false');
  await expect(nv).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByRole('button', { name: '涙ぐんでいる' })).toBeVisible();
  await page.getByRole('button', { name: '穏やか', exact: true }).click();
  await expect(candidates).toHaveAttribute('aria-busy', 'false');
  await expect(nv).toHaveAttribute('aria-expanded', 'false');
  await expect(page.getByRole('button', { name: '涙ぐんでいる' })).toBeHidden();
  await expect(nv).toHaveText(/表情・様子（1件）/u);
  await expect(page.getByText('涙ぐんでいる・声の強さ：穏やか')).toBeVisible();

  // 対応のポイントは、前の対応より上
  const advice = page.getByText(/対応のポイント：/).first();
  const past = page.getByRole('heading', { name: /^前の対応（/ });
  await expect(advice).toBeVisible();
  await expect(past).toBeVisible();
  expect((await advice.boundingBox())!.y).toBeLessThan((await past.boundingBox())!.y);

  await page.getByRole('button', { name: '終了' }).click();
  await page.getByRole('button', { name: '評価せずに終える' }).click();
});

test('上部の帯の緊急の知らせは、固定したタイトルに隠れない（P17-03・12.1）', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 640 });
  await setupWithPatient(page);
  await page.getByRole('button', { name: /聞き取り開始/ }).click();
  // 徘徊の兆し（ドアを開けようとする＋出かける言葉）で、上部の帯の知らせが出る
  await page.getByRole('button', { name: /^表情・様子/ }).click();
  await page.getByRole('button', { name: 'ドアを開けようとする' }).click();
  await page.getByPlaceholder('ご本人の言葉を文字で入力').fill('今から出かける');
  await page.getByRole('button', { name: '選ぶ' }).click();
  const alert = page.getByRole('alert').filter({ hasText: '⚠' });
  await expect(alert).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  const bar = (await page.locator('[data-top-bar]').boundingBox())!;
  await expect.poll(async () => (await alert.boundingBox())!.y).toBeGreaterThanOrEqual(bar.y + bar.height - 1);
  await alert.getByRole('button').first().click();
  await expect(alert).toBeHidden();
});
