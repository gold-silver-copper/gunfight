import { expect, test } from '@playwright/test';

test('walk from Ford to Mill and keep playing', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto('./');
  await page.locator('#region').waitFor();
  await page.evaluate(() => { globalThis.gunfight.app.freshSeed = () => 22; });
  await page.locator('#region').click();
  await expect(page.locator('.prompt')).toContainText('WALK TO MILL', { timeout: 60_000 });
  await page.keyboard.press('KeyM');
  await expect(page.getByRole('img', { name: /^Roads/ })).toBeVisible();
  await page.keyboard.press('KeyM');
  await expect(page.locator('#pages')).toBeHidden();
  const status = () => page.evaluate(() => globalThis.gunfight.status());
  const before = await status();
  await page.keyboard.press('KeyF');
  await expect(page.locator('.prompt')).toContainText('WALK TO FORD', { timeout: 60_000 });
  const after = await status();
  expect(after.kind).toBe('region');
  expect(after.over).toBeNull();
  expect(after.gun).toBe(before.gun);
  expect(after.steps).toBeGreaterThan(before.steps + 6000);
  await page.keyboard.down('KeyD');
  await expect.poll(async () => (await status()).steps).toBeGreaterThan(after.steps + 5);
  await page.keyboard.up('KeyD');
  expect(errors).toEqual([]);
});
