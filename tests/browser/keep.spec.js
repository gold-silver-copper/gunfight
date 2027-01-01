import { expect, test } from '@playwright/test';

test('stand on the land, close the tab and keep playing', async ({ page, context }) => {
  test.setTimeout(200_000);
  const errors = [], open = async (p) => { p.on('pageerror', (e) => errors.push(String(e))); await p.setViewportSize({ width: 384, height: 240 }); await p.goto('./'); };
  await open(page);
  await page.locator('#land').waitFor();
  await page.evaluate(() => { globalThis.gunfight.app.freshSeed = () => 3; });
  await page.locator('#land').click();
  let now = page;
  const status = () => now.evaluate(() => globalThis.gunfight.status());
  await expect.poll(async () => (await status()).steps, { timeout: 90_000 }).toBeGreaterThan(30);
  await now.keyboard.press('Escape');
  await now.getByRole('button', { name: 'Title' }).click();
  await expect(now.locator('#continue-land')).toBeVisible({ timeout: 60_000 });
  const saved = await now.evaluate(() => globalThis.gunfight.app.lastSave);
  console.log('Land save', saved);
  expect(saved.error).toBeUndefined();
  await page.close();
  now = await context.newPage();
  await open(now);
  await now.locator('#continue-land').click();
  await expect.poll(async () => (await status()).kind, { timeout: 90_000 }).toBe('land');
  await expect.poll(async () => (await status()).steps, { timeout: 60_000 }).toBeGreaterThan(40);
  expect((await status()).over).toBeNull();
  expect(errors).toEqual([]);
});

test('nobody comes back to life on the land, though there was no room to keep the death', async ({ page }) => {
  test.setTimeout(200_000);
  await page.setViewportSize({ width: 384, height: 240 });
  await page.goto('./?here');
  await page.locator('#land').waitFor();
  await page.evaluate(() => { globalThis.gunfight.app.freshSeed = () => 3; });
  await page.locator('#land').click();
  await expect.poll(() => page.evaluate(() => globalThis.gunfight.status().steps), { timeout: 90_000 }).toBeGreaterThan(10);
  const id = await page.evaluate(() => {
    const { transaction } = IDBDatabase.prototype, { me } = globalThis.gunfight.app.far.host.session;
    let writes = 0;
    IDBDatabase.prototype.transaction = function (stores, mode, options) {
      if (mode === 'readwrite' && ++writes > 1) throw new DOMException('Full', 'QuotaExceededError');
      return transaction.call(this, stores, mode, options);
    };
    me.hp = 0;
    return me.id;
  });
  await expect(page.locator('#another')).toBeVisible({ timeout: 60_000 });
  await page.reload();
  await expect(page.locator('#continue-land')).toContainText('Dead');
  await page.locator('#continue-land').click();
  await expect(page.locator('#another')).toBeVisible({ timeout: 90_000 });
  expect(await page.evaluate(() => globalThis.gunfight.app.session.me.id)).toBe(id);
  await page.locator('#another').click();
  await expect(page.locator('#pages')).toBeHidden({ timeout: 60_000 });
  expect(await page.evaluate(() => globalThis.gunfight.app.session.me.id)).not.toBe(id);
  expect(await page.evaluate(() => globalThis.gunfight.status().over)).toBeNull();
});
