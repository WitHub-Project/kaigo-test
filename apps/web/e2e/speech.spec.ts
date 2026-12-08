import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from '@playwright/test';
import { setupWithPatient } from './fixtures';

/**
 * 音声の流れの E2E（P5-10・P7-03）：モデルを取得して照合・保管し、偽のマイク入力（録音）から
 * 発話区間の検出 → 音声認識 → 判断型AI → 共感・傾聴・転換の声かけ、までを通す。
 * モデル（pnpm models:fetch）と評価用の録音（.cache/audio）がない環境では飛ばす
 */
const ROOT = resolve(import.meta.dirname, '../../..');
const AUDIO = resolve(ROOT, '.cache/audio/u01.wav');
const HAS = existsSync(resolve(import.meta.dirname, '../public/models/models-manifest.json')) && existsSync(AUDIO);

test.skip(!HAS, 'モデルか評価用の録音がありません');
test.use({
  permissions: ['microphone'],
  launchOptions: {
    args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${AUDIO}`],
  },
});

test('モデルを取得し、録音の声から声かけが出る', async ({ page, baseURL }) => {
  test.setTimeout(300_000);
  const origin = new URL(baseURL!).origin;
  const external: string[] = [];
  page.on('request', (r) => {
    if (!r.url().startsWith(origin) && !/^(data|blob):/u.test(r.url())) external.push(r.url());
  });
  await setupWithPatient(page);

  // モデルの取得（SHA-256 を照合して Cache Storage に保管）
  const embedRow = page.locator('li', { hasText: '文の理解' });
  await embedRow.getByRole('button', { name: '取得する' }).click();
  await expect(embedRow.getByText('✓ 取得済み')).toBeVisible({ timeout: 180_000 });
  await page.locator('li', { hasText: '音声認識' }).getByRole('button', { name: '取得する' }).click();
  // すべてそろうと、ホームのモデルの案内は消える
  await expect(page.getByRole('heading', { name: '端末内のAIモデル' })).toBeHidden({ timeout: 180_000 });

  await page.getByRole('button', { name: /聞き取り開始/ }).click();
  await expect(page.getByText('聞いています').first()).toBeVisible({ timeout: 120_000 });
  // 録音「やっぱり田舎の家に帰らなきゃ」がくり返し流れる
  await expect(page.getByRole('article').first()).toBeVisible({ timeout: 90_000 });
  await expect(page.getByRole('article')).toHaveCount(3);
  await expect(page.getByText(/「.*(家|帰).*」/u).first()).toBeVisible();
  await expect(page.getByText('お家が気になる').first()).toBeVisible();

  // 「話す（介護者）」を押している間の声は文字にしない
  // （押した時点で話の途中だった本人の区間は、そこで区切って文字にする）
  await page.getByRole('button', { name: /話す（介護者）/ }).dispatchEvent('pointerdown', { pointerId: 1 });
  await page.waitForTimeout(1500);
  const before = await page.locator('p.text-xl').first().textContent();
  await page.waitForTimeout(4000);
  expect(await page.locator('p.text-xl').first().textContent()).toBe(before);
  await page.getByRole('button', { name: /話す（介護者）/ }).dispatchEvent('pointerup', { pointerId: 1 });

  // 「開始」は聞き取り中に「一時停止」に替わり、止めると「開始」に戻る（P12-01）。止めている間の声は文字にしない
  await page.getByRole('button', { name: '聞き取りを一時停止' }).click();
  await expect(page.getByRole('button', { name: '聞き取り開始' })).toBeVisible();
  await page.waitForTimeout(1500);
  const paused = await page.locator('p.text-xl').first().textContent();
  await page.waitForTimeout(4000);
  expect(await page.locator('p.text-xl').first().textContent()).toBe(paused);
  await page.getByRole('button', { name: '聞き取り開始' }).click();
  await expect(page.getByRole('button', { name: '聞き取りを一時停止' })).toBeVisible({ timeout: 60_000 });

  // 「アシスト（復唱）」を押し終えたら、聞き取りも一時停止する（P15-04）
  const assist = page.getByRole('button', { name: /アシスト（復唱）/ });
  await assist.dispatchEvent('pointerdown', { pointerId: 1 });
  await page.waitForTimeout(2500);
  await assist.dispatchEvent('pointerup', { pointerId: 1 });
  await expect(page.getByRole('button', { name: '聞き取り開始' })).toBeVisible({ timeout: 30_000 });
  // 一時停止中にアシストを押すと、アシストの状態で聞き取りを始め、離すとまた一時停止する
  await assist.dispatchEvent('pointerdown', { pointerId: 1 });
  await expect(page.getByRole('button', { name: '聞き取りを一時停止' })).toBeVisible({ timeout: 60_000 });
  await expect(assist).toHaveAttribute('aria-pressed', 'true');
  await assist.dispatchEvent('pointerup', { pointerId: 1 });
  await expect(page.getByRole('button', { name: '聞き取り開始' })).toBeVisible({ timeout: 30_000 });

  await page.getByRole('button', { name: '終了' }).click();
  await page.getByRole('button', { name: '評価せずに終える' }).click();
  expect(external).toEqual([]);
});
