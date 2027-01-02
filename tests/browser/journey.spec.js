// A journey in a real browser: set out on, left, come back to, and ended.

import { mkdirSync } from 'node:fs';
import { expect, test } from '@playwright/test';

mkdirSync('artifacts', { recursive: true });
const status = (page) => page.evaluate(() => globalThis.gunfight.status());
const errorsOf = (page) => { const errors = []; page.on('pageerror', (e) => errors.push(String(e))); page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); }); return errors; };
const open = async (page, at = './') => {
  await page.addInitScript(() => localStorage.setItem('gunfight', JSON.stringify({ seenHelp: true })));
  await page.goto(at);
  await page.locator('#journey').waitFor();
  await page.evaluate(() => { globalThis.gunfight.app.freshSeed = () => 4; });
};
const go = async (page) => {
  await expect(page.locator('#go')).toBeVisible({ timeout: 60_000 });
  await page.locator('#go').click();
  const from = (await status(page)).steps;
  await expect.poll(async () => (await status(page)).steps, { timeout: 60_000 }).toBeGreaterThan(from + 5);
};
/** Gets the day's order carried out from the other side of the link, and walks out. */
const through = (page) => page.evaluate(() => {
  const s = globalThis.gunfight.app.far.host.session;
  s.met = true;
  Object.assign(s.me, { x: s.g.exit.x, y: s.g.exit.y, hp: 100, state: 'up' });
});

test('set out, close the tab and keep playing', async ({ page, context }) => {
  test.setTimeout(120_000);
  const errors = errorsOf(page);
  await open(page);
  await page.locator('#journey').click();
  await expect(page.locator('#pages')).toContainText('Day 1 of 10');
  await page.screenshot({ path: 'artifacts/journey-card.png' });
  await go(page);
  await expect(page.locator('.asked')).toContainText(/LEFT|WAY OUT|THE CASE/);
  await expect(page.locator('.day')).toContainText('DAY 1 OF 10');
  await page.close();
  const again = await context.newPage();
  errors.push(...errorsOf(again));
  await open(again);
  await expect(again.locator('#continue')).toContainText('day 1', { timeout: 30_000 });
  await again.locator('#continue').click();
  await go(again);
  expect((await status(again)).kind).toBe('journey');
  expect(errors).toEqual([]);
});

test('a day is got through, the next is come to with all one had, and a death is the end of it', async ({ page }) => {
  test.setTimeout(180_000);
  const errors = errorsOf(page);
  await open(page, './?here');
  await page.locator('#journey').click();
  await go(page);
  const had = await page.evaluate(() => { const { world: w, me } = globalThis.gunfight.app.far.host.session; return w.items.ownedBy(me).map((i) => i.def).sort(); });
  await through(page);
  await expect(page.locator('.prompt')).toContainText('MOVE ON', { timeout: 20_000 });
  await page.keyboard.press('KeyF');
  await expect(page.locator('#onward')).toBeVisible({ timeout: 20_000 });
  await page.screenshot({ path: 'artifacts/journey-through.png' });
  await page.locator('#onward').click();
  await expect(page.locator('#pages')).toContainText('Day 2 of 10', { timeout: 60_000 });
  await go(page);
  expect(await page.evaluate(() => { const { world: w, me } = globalThis.gunfight.app.far.host.session; return w.items.ownedBy(me).map((i) => i.def).sort(); })).toEqual(had);
  await page.reload();
  await expect(page.locator('#continue')).toContainText('day 2', { timeout: 30_000 });
  await page.locator('#continue').click();
  await go(page);
  await page.evaluate(() => { globalThis.gunfight.app.far.host.session.me.hp = 0; });
  await expect(page.locator('#pages')).toContainText('Dead', { timeout: 30_000 });
  await expect(page.locator('#pages')).toContainText('Day 2 of 10');
  await page.reload();
  await page.locator('#journey').waitFor();
  await expect(page.locator('#continue')).toHaveCount(0);
  expect(errors).toEqual([]);
});
