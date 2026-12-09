import { expect, test } from '@playwright/test';
import { setupWithPatient, TEST_PATIENT } from './fixtures';

test('クイック入力で共感・傾聴・転換の3枚（各6件）が出て、評価まで記録できる', async ({ page }) => {
  await setupWithPatient(page);
  await page.getByRole('link', { name: /クイック入力/ }).click();
  // クイック入力は「人を探している」（P15-01）
  await expect(page.getByRole('button', { name: '「人を探している」' })).toBeVisible();
  await expect(page.getByRole('button', { name: '「母を探している」' })).toHaveCount(0);
  await page.getByRole('button', { name: '「家に帰る」' }).click();
  const cards = page.getByRole('article');
  await expect(cards).toHaveCount(3);
  // 各カードに候補が6件。1件ずつスライドで出す（P15-02）
  for (let i = 0; i < 3; i++) {
    await expect(cards.nth(i).locator('[aria-roledescription="スライド"]')).toHaveCount(6);
    await expect(cards.nth(i).getByText('1 / 6', { exact: true })).toBeVisible();
  }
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
  await expect(page.getByRole('article')).toHaveCount(3);
  await expect(page.getByText(/対応のポイント：/)).toBeVisible();
  // 候補は1件ずつ。▶・◀ で送り、指でスライドしても替わる（P15-02）
  const first = page.getByRole('article').first();
  const slides = first.locator('[aria-roledescription="スライド"]');
  const current = first.locator('[data-current="true"] [data-slide-text]');
  const texts = await slides.locator('[data-slide-text]').allTextContents();
  await expect(current).toHaveText(texts[0]!);
  await first.getByRole('button', { name: '次の候補' }).click();
  await expect(current).toHaveText(texts[1]!);
  await expect(first.getByText('2 / 6', { exact: true })).toBeVisible();
  // 送っても、スライドの並びは変わらない
  expect(await slides.locator('[data-slide-text]').allTextContents()).toEqual(texts);
  await first.getByRole('button', { name: '前の候補' }).click();
  await first.getByRole('button', { name: '前の候補' }).click();
  await expect(current).toHaveText(texts[5]!);
  await expect(first.getByText('6 / 6', { exact: true })).toBeVisible();
  // 指でスライドした位置（3件目）が、使う声かけになる
  // （指で触れてから動かす。ボタンで送ったスクロールの途中でも、指の操作が優先される）
  await first.locator('.snap-x').evaluate((el) => {
    el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    el.scrollTo({ left: el.clientWidth * 2, behavior: 'auto' });
  });
  await expect(first.getByText('3 / 6', { exact: true })).toBeVisible();
  await expect(current).toHaveText(texts[2]!);
  await first.getByRole('button', { name: 'この声かけを使う' }).click();
  await expect(first.getByRole('button', { name: /使った/ })).toBeVisible();
  await expect(current).toHaveText(texts[2]!);
  // 表情・様子を足して判断し直しても、▶ は見えている並びの次へ送る（並びと先頭がずれない）
  await page.getByRole('button', { name: /^表情・様子/ }).click();
  await page.getByRole('button', { name: '涙ぐんでいる' }).click();
  await expect(page.getByRole('region', { name: '声かけの候補' })).toHaveAttribute('aria-busy', 'false');
  await page.getByRole('button', { name: '穏やか', exact: true }).click();
  // 項目と声の強さを選んだら畳み、見出しに件数を出す（P16-05・P17-02）
  await expect(page.getByRole('button', { name: '涙ぐんでいる' })).toBeHidden();
  await expect(page.getByText(/表情・様子（1件）/)).toBeVisible();
  // 判断し直しが終わるまで待つ（押したときに busy になる）
  await expect(page.getByRole('region', { name: '声かけの候補' })).toHaveAttribute('aria-busy', 'false');
  const redo = page.getByRole('article').first();
  const redoSlides = redo.locator('[aria-roledescription="スライド"] [data-slide-text]');
  await expect(redoSlides).toHaveCount(6);
  const texts2 = await redoSlides.allTextContents();
  const cur2 = (await redo.locator('[data-current="true"] [data-slide-text]').textContent()) ?? '';
  const i2 = texts2.indexOf(cur2);
  expect(i2).toBeGreaterThanOrEqual(0);
  await redo.getByRole('button', { name: '次の候補' }).click();
  await expect(redo.locator('[data-current="true"] [data-slide-text]')).toHaveText(texts2[(i2 + 1) % 6]!);
  await expect(redo.getByText(`${((i2 + 1) % 6) + 1} / 6`, { exact: true })).toBeVisible();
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

test('聞き取りの画面：下の段は「話す」「アシスト」「開始⇆一時停止」。クイックを押すと一時停止する（P14-01）', async ({ page }) => {
  await setupWithPatient(page);
  await page.getByRole('link', { name: /クイック入力/ }).click();
  const nav = page.getByRole('navigation', { name: '話す人の切り替え' });
  await expect(nav.getByRole('button')).toHaveCount(3);
  await expect(nav.getByRole('button', { name: /相談/ })).toHaveCount(0);
  await expect(nav.getByRole('button', { name: '聞き取り開始' })).toBeVisible();
  // 聞き取りの「開始」はこの1つだけ
  await expect(page.getByRole('button', { name: '聞き取り開始' })).toHaveCount(1);
});

test('知って得する！お役立ちナビ：項目を選ぶと「工事中」と出る（P14-06）', async ({ page }) => {
  await setupWithPatient(page);
  await page.getByRole('link', { name: /知って得する！お役立ちナビ/ }).click();
  await expect(page.getByRole('heading', { name: '知って得する！お役立ちナビ' })).toBeVisible();
  await page.getByRole('link', { name: /認知症の基礎知識/ }).click();
  await expect(page.getByText('🚧 工事中', { exact: true })).toBeVisible();
  await page.getByRole('link', { name: '一覧へ戻る' }).click();
  await expect(page.getByRole('link', { name: /介護する人のこころとからだ/ })).toBeVisible();
});
