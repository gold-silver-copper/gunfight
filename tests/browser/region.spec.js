import { expect, test } from '@playwright/test';

test('walk a road, close the tab and keep playing', async ({ page, context }) => {
  test.setTimeout(160_000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto('./');
  await page.locator('#region').waitFor();
  await page.evaluate(() => { globalThis.gunfight.app.freshSeed = () => 22; });
  await page.locator('#region').click();
  await expect(page.locator('.prompt')).toContainText('WALK TO ', { timeout: 60_000 });
  const chart = () => page.evaluate(() => globalThis.gunfight.app.session.chart);
  const { here, links } = await chart();
  expect(links).toHaveLength(1);
  await page.keyboard.press('KeyM');
  await expect(page.getByRole('img', { name: /^Roads/ })).toBeVisible();
  await expect(page.locator('#rest-here')).toBeEnabled();
  await page.keyboard.press('KeyM');
  await expect(page.locator('#pages')).toBeHidden();
  const status = () => page.evaluate(() => globalThis.gunfight.status());
  const saved = () => page.evaluate(() => globalThis.gunfight.app.lastSave);
  console.log('Region first save', await saved());
  const before = await status();
  await page.keyboard.press('KeyF');
  await expect.poll(async () => (await chart()).here, { timeout: 60_000 }).toBe(links[0].a === here ? links[0].b : links[0].a);
  console.log('Region road save', await saved());
  expect((await saved()).error).toBeUndefined();
  const after = await status();
  expect(after.kind).toBe('region');
  expect(after.over).toBeNull();
  expect(after.gun).toBe(before.gun);
  expect(after.steps).toBeGreaterThan(before.steps + 6000);
  await page.keyboard.down('KeyD');
  await expect.poll(async () => (await status()).steps).toBeGreaterThan(after.steps + 5);
  await page.keyboard.up('KeyD');
  const destination = await chart();
  await page.close();
  page = await context.newPage();
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto('./');
  await page.locator('#continue-region').click();
  await expect.poll(async () => (await status()).kind, { timeout: 60_000 }).toBe('region');
  expect((await chart()).here).toBe(destination.here);
  expect((await status()).gun).toBe(before.gun);
  await expect.poll(async () => (await status()).steps).toBeGreaterThan(before.steps + 6005);
  expect(errors).toEqual([]);
});

test('rest from the map and come back dead, not as the previous living person', async ({ page }) => {
  test.setTimeout(160_000);
  await page.goto('./?here');
  await page.locator('#region').waitFor();
  await page.evaluate(() => { globalThis.gunfight.app.freshSeed = () => 22; });
  await page.locator('#region').click();
  await expect(page.locator('.prompt')).toContainText('WALK TO ', { timeout: 60_000 });
  await page.keyboard.press('KeyM');
  const id = await page.evaluate(() => {
    const s = globalThis.gunfight.app.far.host.session;
    s.region.queue = s.region.queue.filter((e) => e.what === 'weather');
    return s.me.id;
  });
  await page.locator('#rest-here').click();
  await expect.poll(() => page.evaluate(() => globalThis.gunfight.status().steps)).toBeGreaterThan(800000);
  console.log('Region unchanged save', await page.evaluate(() => globalThis.gunfight.app.lastSave));
  await page.evaluate(() => { globalThis.gunfight.app.far.host.session.me.hp = 0; });
  await expect(page.locator('#another')).toBeVisible();
  await page.reload();
  await expect(page.locator('#continue-region')).toContainText('dead');
  await page.locator('#continue-region').click();
  await expect(page.locator('#another')).toBeVisible();
  expect(await page.evaluate(() => globalThis.gunfight.app.session.me.id)).toBe(id);
  await page.locator('#another').click();
  await expect(page.locator('#pages')).toBeHidden();
  expect(await page.evaluate(() => globalThis.gunfight.app.session.me.id)).not.toBe(id);
});

test('a write interrupted between grounds rolls back the entire region', async ({ page }) => {
  await page.goto('./');
  await page.locator('#region').waitFor();
  const result = await page.evaluate(async () => {
    const { writeRegion, readRegion } = await import(new URL('src/ui/store.js', document.baseURI).href);
    const snapshot = (stamp) => ({ state: { stamp, here: 0, region: { places: [0, 1].map((n) => ({ n, name: 'Ford', kept: {} })) } }, grounds: [0, 1].map((n) => ({ n, stamp })) });
    await writeRegion(undefined, 'old', snapshot('old'));
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (value, key) {
      const req = put.call(this, value, key);
      if (key === 'region.ground.0') req.onsuccess = () => this.transaction.abort();
      return req;
    };
    try {
      await writeRegion('old', 'new', snapshot('new'));
      return 'not interrupted';
    } catch {
      return (await readRegion('old')).grounds.map((g) => g.stamp);
    } finally {
      IDBObjectStore.prototype.put = put;
    }
  });
  expect(result).toEqual(['old', 'old']);
});

for (const failure of ['closed tab', 'no room']) {
  test(`keep the region but not the life after a death with ${failure}`, async ({ page, context }) => {
    test.setTimeout(160_000);
    await page.goto('./?here');
    await page.locator('#region').waitFor();
    await page.evaluate(() => { globalThis.gunfight.app.freshSeed = () => 22; });
    await page.locator('#region').click();
    await expect(page.locator('.prompt')).toContainText('WALK TO ', { timeout: 60_000 });
    const before = await page.evaluate(async (failure) => {
      const { app } = globalThis.gunfight, { me } = app.far.host.session;
      const { get, writeRegion } = await import(new URL('src/ui/store.js', document.baseURI).href);
      const state = await get('region.state');
      if (failure === 'closed tab') {
        app.pause();
        await writeRegion(state.stamp, 'marked');
        // The closing page still holds the earlier stamp. It cannot undo the mark.
        await app.save();
        if (!app.saveError) throw new Error('stale write succeeded');
      } else {
        const transaction = IDBDatabase.prototype.transaction;
        let writes = 0;
        IDBDatabase.prototype.transaction = function (stores, mode, options) {
          if (mode === 'readwrite' && ++writes > 1) throw new DOMException('Full', 'QuotaExceededError');
          return transaction.call(this, stores, mode, options);
        };
        me.hp = 0;
      }
      return { id: me.id, gun: me.hands.id, time: state.region.time, chart: state.chart };
    }, failure);
    if (failure === 'no room') await expect(page.locator('.message')).toContainText('not enough room');
    await page.close();
    page = await context.newPage();
    await page.goto('./?here');
    await expect(page.locator('#continue-region')).toContainText('dead');
    await page.locator('#continue-region').click();
    await expect(page.locator('#another')).toBeVisible();
    expect(await page.evaluate((gun) => {
      const s = globalThis.gunfight.app.far.host.session;
      return { id: s.me.id, state: s.me.state, gun: s.world.items.get(gun).place.at, time: s.region.time, chart: s.chart };
    }, before.gun)).toEqual({ ...before, state: 'dead', gun: 'floor' });
    await page.locator('#another').click();
    await expect(page.locator('#pages')).toBeHidden();
    expect(await page.evaluate(() => globalThis.gunfight.app.session.me.id)).not.toBe(before.id);
  });
}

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
