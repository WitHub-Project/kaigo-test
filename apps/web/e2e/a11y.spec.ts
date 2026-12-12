import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { setupWithPatient } from './fixtures';

/** アクセシビリティ（P6-22）：WCAG 2.1 AA の自動検査を主な画面にかける */
async function check(page: Page, name: string) {
  // 色の切り替えの途中（transition）を測らないよう、動きが止まるのを待つ
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'));
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  const issues = r.violations.map((v) => `${name}: ${v.id} (${v.impact}) ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`);
  expect(issues).toEqual([]);
}

for (const dark of [false, true]) {
  test(`主な画面に WCAG AA の違反がない（${dark ? '暗い' : '明るい'}配色）`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: dark ? 'dark' : 'light' });
    await setupWithPatient(page);
    await check(page, 'ホーム');
    await page.getByRole('button', { name: /聞き取り開始/ }).click();
    await page.getByPlaceholder('ご本人の言葉を文字で入力').fill('財布がない');
    await page.getByRole('button', { name: '選ぶ' }).click();
    await expect(page.getByRole('article')).toHaveCount(3);
    await check(page, '聞き取り');
    // 前の対応（P16-03）が出ている状態も検査する
    await page.getByPlaceholder('ご本人の言葉を文字で入力').fill('家に帰りたい');
    await page.getByRole('button', { name: '選ぶ' }).click();
    await expect(page.getByRole('heading', { name: '前の対応（1件）' })).toBeVisible();
    await expect(page.getByRole('region', { name: '声かけの候補' })).toHaveAttribute('aria-busy', 'false');
    await check(page, '聞き取り（前の対応）');
    await page.getByRole('button', { name: '終了' }).click();
    await page.getByRole('button', { name: '評価せずに終える' }).click();
    // 記録を保存し終えるとホームへ戻る。戻る前に次の画面へ移ると、あとからホームへ戻されてしまう
    // （聞き取りの画面の「開始」も「聞き取り開始」と読み上げるので、ボタンではなく URL で待つ）
    await expect(page).toHaveURL(/#\/$/u);
    await expect(page.getByRole('button', { name: /聞き取り開始/ })).toBeVisible();
    for (const [link, name] of [
      ['/patients', '患者'],
      ['/consult', '相談'],
      ['/cases', 'ケース集'],
      ['/navi', 'お役立ちナビ'],
      ['/navi/basics', 'お役立ちナビの記事'],
      ['/navi/facility', '介護施設ナビ'],
      ['/about', 'このサイトについて'],
      ['/privacy', 'プライバシーポリシー'],
      ['/external', '外部送信について'],
      ['/terms', 'サイト利用規約'],
      ['/contact', 'お問い合わせ'],
      ['/history', '履歴'],
      ['/settings', '設定'],
    ] as const) {
      await page.goto(`./#${link}`);
      await page.waitForLoadState('networkidle');
      // ハッシュの切り替えだけでは前の画面が残っていることがある
      await expect(page.getByRole('button', { name: /聞き取り開始/ })).toBeHidden();
      await check(page, name);
    }
  });
}
