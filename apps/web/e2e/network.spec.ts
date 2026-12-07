import { expect, test } from '@playwright/test';
import { setupWithPatient, TEST_PATIENT } from './fixtures';

/**
 * 通信の監査（P7-06、仕様11章）：主な流れの間のリクエストをすべて記録し、
 * 宛先が同じオリジンだけで、データを送る種類のリクエスト（GET 以外）が1件もないことを確かめる
 */
test('外部への通信がなく、患者のデータを送るリクエストもない', async ({ page, baseURL }) => {
  const origin = new URL(baseURL!).origin;
  const requests: { url: string; method: string; body: string | null }[] = [];
  page.on('request', (r) => requests.push({ url: r.url(), method: r.method(), body: r.postData() }));

  await setupWithPatient(page);
  await page.getByRole('link', { name: /クイック入力/ }).click();
  await page.getByRole('button', { name: '「財布がない」' }).click();
  await expect(page.getByRole('article')).toHaveCount(5);
  await page.getByPlaceholder('ご本人の言葉を文字で入力').fill('家に帰りたい');
  await page.getByRole('button', { name: '選ぶ' }).click();
  await page.getByRole('button', { name: '終了' }).click();
  await page.getByRole('button', { name: /落ち着いた/ }).click();
  await page.getByRole('link', { name: /こんな時どうする/ }).first().click();
  await page.getByPlaceholder(/夕方になると/).fill('夜中に何度も起きて歩き回る');
  await page.getByRole('button', { name: '探す' }).click();
  await expect(page.locator('ol > li').first()).toBeVisible();

  const external = requests.filter((r) => !r.url.startsWith(origin) && !r.url.startsWith('data:') && !r.url.startsWith('blob:'));
  expect(external, '外部への通信').toEqual([]);
  const sending = requests.filter((r) => r.method !== 'GET' && r.method !== 'HEAD');
  expect(sending, 'GET 以外のリクエスト').toEqual([]);
  for (const r of requests) {
    expect(decodeURIComponent(r.url)).not.toContain(TEST_PATIENT);
    expect(decodeURIComponent(r.url)).not.toContain('財布');
  }
});

test('記録は IndexedDB に暗号化して保存され、平文が見えない', async ({ page }) => {
  await setupWithPatient(page);
  await page.getByRole('button', { name: /聞き取り開始/ }).click();
  await page.getByPlaceholder('ご本人の言葉を文字で入力').fill('お母さんに会いたい');
  await page.getByRole('button', { name: '選ぶ' }).click();
  await expect(page.getByRole('article')).toHaveCount(5);
  const dump = await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((res, rej) => {
      const r = indexedDB.open('yorisoi-data');
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
    const out: string[] = [];
    for (const name of Array.from(db.objectStoreNames)) {
      const rows = await new Promise<unknown[]>((res) => {
        const q = db.transaction(name).objectStore(name).getAll();
        q.onsuccess = () => res(q.result);
      });
      out.push(JSON.stringify(rows, (_k, v: unknown) => (v instanceof ArrayBuffer || ArrayBuffer.isView(v) ? '[bytes]' : v)));
    }
    return out.join('\n');
  });
  expect(dump).not.toContain('お母さん');
  expect(dump).not.toContain(TEST_PATIENT);
  expect(dump.length).toBeGreaterThan(100);
});
