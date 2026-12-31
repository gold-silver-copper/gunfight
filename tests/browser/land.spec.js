import { mkdirSync } from 'node:fs';
import { expect, test } from '@playwright/test';

mkdirSync('artifacts', { recursive: true });

test('the open land is walked, looked over from far off, and has a map', async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 384, height: 240 });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.addInitScript(() => localStorage.setItem('gunfight', JSON.stringify({ seenHelp: true })));
  await page.goto('./?here');
  await page.locator('#land').waitFor();
  await page.evaluate(() => { globalThis.gunfight.app.freshSeed = () => 3; });
  await page.locator('#land').click();
  const status = () => page.evaluate(() => globalThis.gunfight.status());
  const steps = async (n) => { const from = (await status()).steps; await expect.poll(async () => (await status()).steps, { timeout: 90_000 }).toBeGreaterThan(from + n); };
  await expect.poll(async () => (await status()).kind, { timeout: 90_000 }).toBe('land');
  await steps(20);
  await page.screenshot({ path: 'artifacts/land-start.png' });
  await page.mouse.move(192, 120);
  for (let k = 0; k < 14; k++) await page.mouse.wheel(0, 100);
  await steps(40);
  await page.screenshot({ path: 'artifacts/land-far.png' });
  for (let k = 0; k < 14; k++) await page.mouse.wheel(0, -100);
  // Onto the road, far enough for the ground to have come after.
  const x = await page.evaluate(() => { const { world: w } = globalThis.gunfight.app.far.host.session; return w.x; });
  await page.evaluate(() => {
    const s = globalThis.gunfight.app.far.host.session, way = s.me.x < s.land.w / 2 ? 1 : -1;
    let at = s.me.x;
    // At a run, and through whatever is in the way.
    s.step = function () { at += way * 0.1; Object.assign(s.me, { x: at, hp: 1e6, state: 'up' }); return Object.getPrototypeOf(s).step.call(s); };
  });
  await expect.poll(() => page.evaluate(() => globalThis.gunfight.app.session.world.x), { timeout: 120_000 }).not.toBe(x);
  await page.evaluate(() => { delete globalThis.gunfight.app.far.host.session.step; globalThis.gunfight.app.renderer.seeAll = true; });
  await steps(20);
  await page.screenshot({ path: 'artifacts/land-road.png' });
  await page.keyboard.press('KeyM');
  await expect(page.getByRole('img', { name: /^The land/ })).toBeVisible();
  await page.screenshot({ path: 'artifacts/land-map.png' });
  expect(errors).toEqual([]);
});
