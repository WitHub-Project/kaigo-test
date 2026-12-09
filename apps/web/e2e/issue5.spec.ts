import { expect, test } from '@playwright/test';
import { setupWithPatient, TEST_ADMIN, TEST_PATIENT } from './fixtures';

test('患者・相談・履歴・設定でも上部のタイトルを出し、ロゴを押すとホームへ戻る（P16-01）', async ({ page }) => {
  await setupWithPatient(page);
  const menu = page.getByRole('navigation', { name: 'メニュー' });
  for (const name of ['患者', '相談', '履歴', '設定']) {
    await menu.getByRole('link', { name }).click();
    await expect(page.getByText('バリデーション・メソッド', { exact: false }).first()).toBeVisible();
    await expect(page.getByText(`${TEST_ADMIN.name}さん`)).toBeVisible();
    // 画面の見出し（h1）は1つ
    await expect(page.locator('h1')).toHaveCount(1);
  }
  await page.getByRole('link', { name: 'ホームへ' }).click();
  await expect(page.getByRole('button', { name: /聞き取り開始/ })).toBeVisible();
});

test('ロック画面：利用者を選ぶと一覧を畳み、PINを忘れたときは確かめてから登録し直せる（P16-02）', async ({ page }) => {
  await setupWithPatient(page);
  await page.getByRole('navigation', { name: 'メニュー' }).getByRole('button', { name: 'ロック' }).click();
  // 利用者が1人なら選んだ状態で、一覧は出さない
  await expect(page.getByText('選んだ利用者')).toBeVisible();
  await expect(page.getByText('利用者を選んでください')).toBeHidden();

  await page.getByRole('button', { name: /管理者がPINを忘れた時は/ }).click();
  await expect(page.getByRole('heading', { name: '登録し直す' })).toBeVisible();
  // 戻れば何も消えていない
  await page.getByRole('button', { name: /ロック画面に戻る/ }).click();
  await expect(page.getByText('選んだ利用者')).toBeVisible();

  await page.getByRole('button', { name: /管理者がPINを忘れた時は/ }).click();
  await page.getByLabel('お名前（表示用）').fill('新しい管理者');
  await page.getByLabel('PIN（6桁以上の数字）').fill('975310');
  await page.getByLabel('PIN（もう一度）').fill('975310');
  await page.getByLabel('デモ版であることを理解しました').check();
  const submit = page.getByRole('button', { name: '記録を消して登録する' });
  await expect(submit).toBeDisabled();
  await page.getByLabel('この端末の記録がすべて消えることを理解しました').check();
  await submit.click();
  await expect(page.getByRole('button', { name: /聞き取り開始/ })).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText('新しい管理者さん')).toBeVisible();
  // 前の記録（患者）は消えている
  await page.getByRole('button', { name: '患者を選ぶ' }).click();
  await expect(page.getByText(`${TEST_PATIENT}さん`)).toHaveCount(0);
});

test('聞き取り：表情・様子を上に出し、選んだら畳む。場面を直すも畳む。前の対応を横にスライドして見られる（P16-03・P16-05）', async ({ page }) => {
  await setupWithPatient(page);
  await page.getByRole('button', { name: /聞き取り開始/ }).click();
  const input = page.getByPlaceholder('ご本人の言葉を文字で入力');
  // 表情・様子は、文字入力の欄より上にある
  const nv = page.getByRole('button', { name: /^表情・様子/ });
  const nvBox = await nv.boundingBox();
  const inputBox = await input.boundingBox();
  expect(nvBox!.y).toBeLessThan(inputBox!.y);

  const said = ['家に帰りたい', 'お腹がすいた', 'お金がなくなった'];
  for (const text of said) {
    await input.fill(text);
    await page.getByRole('button', { name: '選ぶ' }).click();
    await expect(page.getByText(`「${text}」`).first()).toBeVisible();
    await expect(page.getByRole('region', { name: '声かけの候補' })).toHaveAttribute('aria-busy', 'false');
  }
  // 聞き取ったあとは、表情・様子は「場面を直す」の横へ移る（P17-01。issue6.spec で確かめる）

  // 前の対応：2件。最初は1つ前（2つ目の訴え）を出し、◀ で遡る
  await expect(page.getByRole('heading', { name: '前の対応（2件）' })).toBeVisible();
  const past = page.locator('[data-past-turn][data-current="true"]');
  await expect(past).toContainText('1つ前');
  await expect(past).toContainText('お腹がすいた');
  await page.getByRole('button', { name: '古い対応へ' }).click();
  await expect(past).toContainText('2つ前');
  await expect(past).toContainText('家に帰りたい');
  await page.getByRole('button', { name: '新しい対応へ' }).click();
  await expect(past).toContainText('お腹がすいた');
  // 5件まで。超えたら古いものから外れる
  for (const text of ['眠れない', 'トイレに行きたい', 'ご飯はまだ', '早く帰らせて']) {
    await input.fill(text);
    await page.getByRole('button', { name: '選ぶ' }).click();
    await expect(page.getByText(`「${text}」`).first()).toBeVisible();
    await expect(page.getByRole('region', { name: '声かけの候補' })).toHaveAttribute('aria-busy', 'false');
  }
  await expect(page.getByRole('heading', { name: '前の対応（5件）' })).toBeVisible();
  await expect(page.locator('[data-past-turn]')).toHaveCount(5);
  await expect(page.locator('[data-past-turn]', { hasText: '家に帰りたい' })).toHaveCount(0);
  await expect(page.locator('[data-past-turn]', { hasText: 'お腹がすいた' })).toHaveCount(1);

  // 場面を直す：線で囲んだ見出しを押して開き、選んだら畳む
  const fix = page.getByRole('button', { name: '場面を直す' });
  await fix.click();
  await expect(fix).toHaveAttribute('aria-expanded', 'true');
  await page.locator('#category-fix-panel').getByRole('button').first().click();
  await expect(fix).toHaveAttribute('aria-expanded', 'false');
  await expect(page.getByRole('region', { name: '声かけの候補' })).toHaveAttribute('aria-busy', 'false');

  // 表情・様子：項目と声の強さを選んだら畳む（P17-02）
  await nv.click();
  await page.getByRole('button', { name: '涙ぐんでいる' }).click();
  await expect(page.getByRole('region', { name: '声かけの候補' })).toHaveAttribute('aria-busy', 'false');
  await page.getByRole('button', { name: '強い', exact: true }).click();
  await expect(page.getByRole('button', { name: '涙ぐんでいる' })).toBeHidden();
  await expect(page.getByText(/表情・様子（1件）/)).toBeVisible();
  await page.getByRole('button', { name: '終了' }).click();
  await page.getByRole('button', { name: '評価せずに終える' }).click();
});
