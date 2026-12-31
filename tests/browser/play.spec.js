// The page in a real browser, played with real keys and a real mouse.

import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdirSync } from 'node:fs';
import { expect, test } from '@playwright/test';

mkdirSync('artifacts', { recursive: true });
const status = (page) => page.evaluate(() => globalThis.gunfight.status());
const shot = (page, name) => page.screenshot({ path: `artifacts/${name}.png` });
const steps = async (page, n) => {
  const from = (await status(page)).steps;
  await expect.poll(async () => (await status(page)).steps, { timeout: 60_000 }).toBeGreaterThan(from + n);
};

/** Fails a test on any error the page throws or logs. */
function watch(page) {
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  return errors;
}

/** Past the first-time hint. */
const light = (page) => page.addInitScript(() => localStorage.setItem('gunfight', JSON.stringify({ seenHelp: true })));

test('the title opens a journey, and its first day is walked and shot in', async ({ page }) => {
  const errors = watch(page);
  await light(page);
  await page.goto('./');
  await expect(page.locator('#new-journey')).toContainText('New journey');
  await shot(page, 'title');
  await page.keyboard.press('Enter');
  await expect(page.locator('#go')).toBeVisible({ timeout: 60_000 });
  await shot(page, 'day-card');
  await page.keyboard.press('Enter');
  await steps(page, 10);
  const a = await status(page);
  expect(a.day).toBe(1);
  await page.mouse.move(900, 400);
  // The road is a new one each time, and something may stand on any one side.
  let far = 0;
  for (const key of ['KeyD', 'KeyW', 'KeyA', 'KeyS']) {
    const from = (await status(page)).me;
    await page.keyboard.down(key);
    await steps(page, 30);
    await page.keyboard.up(key);
    const to = (await status(page)).me;
    far = Math.max(far, Math.hypot(to.x - from.x, to.y - from.y));
  }
  expect(far).toBeGreaterThan(0.3);
  await page.mouse.down();
  await steps(page, 20);
  await page.mouse.up();
  const c = await status(page);
  expect(c.shots).toBeGreaterThan(0);
  expect(c.sounds).toBeGreaterThan(0);
  await shot(page, 'day-one');
  await page.keyboard.press('Tab');
  await expect(page.locator('.inv')).toBeVisible();
  await shot(page, 'kit');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Escape');
  await expect(page.locator('#resume')).toBeVisible();
  const held = (await status(page)).steps;
  await page.waitForTimeout(400);
  expect((await status(page)).steps).toBe(held);
  expect(errors).toEqual([]);
});

test('a journey is saved, and comes back after the page is opened again', async ({ page }) => {
  const errors = watch(page);
  await light(page);
  await page.goto('./?seed=12');
  await page.locator('#go').click({ timeout: 60_000 });
  await steps(page, 30);
  await page.keyboard.press('F5');
  await expect(page.locator('.notes')).toContainText('JOURNEY SAVED');
  const was = await status(page);
  const context = page.context();
  await page.close();
  page = await context.newPage();
  const reopened = watch(page);
  await page.goto('./');
  await page.locator('#continue').click();
  await expect.poll(async () => (await status(page)).kind).toBe('days');
  const now = await status(page);
  expect(Math.abs(now.me.x - was.me.x)).toBeLessThan(2);
  expect(now.gun).toBe(was.gun);
  expect(reopened).toEqual([]);
  expect(errors).toEqual([]);
});

test('a save that cannot be opened is set aside, not written over', async ({ page }) => {
  await page.goto('./');
  const kept = await page.evaluate(async () => {
    const { get, put } = await import(new URL('src/ui/store.js', document.baseURI).href);
    const { refused } = await import(new URL('src/sim/save.js', document.baseURI).href);
    const opens = (old) => !refused(old);
    const stranger = { format: 1, mine: 'yes' };
    await put('trial', stranger, opens);
    await put('trial', { format: 1, mine: 'again' }, opens);
    await put('trial', { format: 1, mine: 'last' }, () => { throw new Error('stopped'); }).catch(() => {});
    const all = await new Promise((done) => {
      const r = indexedDB.open('gunfight', 1);
      r.onsuccess = () => { const q = r.result.transaction('saves').objectStore('saves').getAllKeys(); q.onsuccess = () => done(q.result); };
    });
    const aside = all.find((k) => k.startsWith('trial.unopened.'));
    return { now: await get('trial'), aside: await get(aside) };
  });
  expect(kept.aside.mine).toBe('yes');
  // A write that fails leaves the save as it was.
  expect(kept.now.mine).toBe('again');
});

test('a journey that cannot be opened is told of, and kept', async ({ page }) => {
  await light(page);
  await page.goto('./');
  await page.evaluate(async () => {
    const { put } = await import(new URL('src/ui/store.js', document.baseURI).href);
    await put('journey', { format: 1, mine: 'yes' });
  });
  await page.reload();
  await expect(page.locator('.message')).toContainText('cannot be opened');
  await expect(page.locator('#continue')).toHaveCount(0);
  expect(await page.evaluate(async () => (await (await import(new URL('src/ui/store.js', document.baseURI).href)).get('journey')).mine)).toBe('yes');
});

test('a place on the screen and a place on the ground agree, lean and all', async ({ page }) => {
  await light(page);
  await page.goto('./?theme=cqb&seed=3');
  await steps(page, 5);
  for (const [x, y] of [[200, 150], [1100, 700], [640, 400]]) {
    await page.mouse.move(x, y);
    await page.waitForTimeout(300);
    const off = await page.evaluate(([mx, my]) => {
      const { app } = globalThis.gunfight, a = app.camera.aim(app.session.world), z = app.session.me.parts[8].a[2];
      const [sx, sy] = app.camera.toScreen(a.x, a.y, 1.38);
      return { off: Math.hypot(sx - mx, sy - my), z };
    }, [x, y]);
    expect(off.off).toBeLessThan(4);
  }
});

test('things are dragged from one place to another', async ({ page }) => {
  const errors = watch(page);
  await light(page);
  await page.goto('./?theme=home&seed=3');
  await steps(page, 10);
  await page.keyboard.press('Tab');
  const from = page.locator('.inv-carried .tile').first();
  const id = await from.getAttribute('data-item');
  const a = await from.boundingBox();
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(1150, 560, { steps: 6 });
  await page.mouse.move(1150, 600, { steps: 3 });
  await page.mouse.up();
  await expect(page.locator(`.inv-around [data-item="${id}"]`)).toBeVisible();
  await page.locator(`.inv-around [data-item="${id}"]`).click({ button: 'right' });
  await expect(page.locator(`.inv-carried [data-item="${id}"]`)).toBeVisible();
  expect(errors).toEqual([]);
});

test('the pages are reached, a key is bound afresh, and it works', async ({ page }) => {
  const errors = watch(page);
  await light(page);
  await page.goto('./');
  await page.locator('#sandbox').click();
  await shot(page, 'sandbox');
  await page.locator('#box-enemies').selectOption('0');
  await page.locator('#start-sandbox').click();
  await steps(page, 5);
  await page.keyboard.press('F1');
  await page.getByRole('button', { name: /^crouch:/ }).click();
  await page.keyboard.press('KeyO');
  await shot(page, 'controls');
  await page.keyboard.press('Escape');
  await steps(page, 5);
  await page.keyboard.press('KeyO');
  await steps(page, 10);
  expect((await status(page)).me.stance).toBe('crouch');
  expect(errors).toEqual([]);
});

test('the game opens with no connection once it has been seen', async ({ page, context, browserName }) => {
  await light(page);
  // Another app at the same address, whose shelf is there first.
  await page.addInitScript(() => caches.open('neighbour-1').then((c) => c.put('/neighbour', new Response('theirs'))));
  // Stop the server for WebKit: its emulated offline mode aborts the reload.
  const server = browserName === 'webkit' && spawn('python3', ['-u', '-m', 'http.server', '8081', '--bind', '127.0.0.1', '--directory', '_site']);
  const scope = server ? 'http://localhost:8081/gunfight/' : 'http://localhost:8080/gunfight/';
  try {
    if (server) await once(server.stdout, 'data');
    await page.goto(scope);
    await page.evaluate(() => navigator.serviceWorker.ready.then((r) => new Promise((done) => {
      if (r.active?.state === 'activated') return done();
      (r.active ?? r.installing).addEventListener('statechange', (e) => { if (e.target.state === 'activated') done(); });
    })));
    expect(await page.evaluate(async () => [(await navigator.serviceWorker.ready).scope, (await caches.keys()).sort()])).toEqual([scope, ['gunfight-1', 'neighbour-1']]);
  } finally {
    if (server && server.kill()) await once(server, 'exit');
  }
  if (!server) await context.setOffline(true);
  await page.reload();
  await expect(page.locator('#new-journey')).toBeVisible();
  await page.locator('#quick').click();
  await page.locator('#fight').click();
  await steps(page, 5);
});

for (const theme of ['open', 'cqb', 'office', 'home', 'warehouse', 'compound', 'market', 'base', 'woods', 'railyard', 'bridge']) {
  test(`${theme}, as it looks`, async ({ page }) => {
    const errors = watch(page);
    await page.addInitScript(() => localStorage.setItem('gunfight', JSON.stringify({ seenHelp: true })));
    await page.goto(`./?here&theme=${theme}&seed=4&room=1`);
    await expect.poll(async () => (await status(page)).kind, { timeout: 60_000 }).toBe('quick');
    // Stand in the middle of the first site, everything shown.
    await page.evaluate(() => {
      const s = globalThis.gunfight.app.far.host.session, r = s.g.rooms[0];
      const mid = [(r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2];
      const at = [...r.open].sort((a, b) => Math.hypot(a.x - mid[0], a.y - mid[1]) - Math.hypot(b.x - mid[0], b.y - mid[1]))[0];
      s.me.x = at.x;
      s.me.y = at.y;
    });
    await page.mouse.move(820, 330);
    await steps(page, 6);
    await shot(page, `site-${theme}`);
    await page.evaluate(() => { globalThis.gunfight.app.renderer.seeAll = true; });
    await steps(page, 2);
    await shot(page, `site-${theme}-all`);
    expect(errors).toEqual([]);
  });
}

test('people, close to: standing, on one knee, reloading, running and down', async ({ page }) => {
  test.setTimeout(200_000);
  const errors = watch(page);
  await light(page);
  await page.goto('./?here&theme=open&seed=2&weather=sun');
  await steps(page, 5);
  const close = async (name) => {
    const [x, y] = await page.evaluate(() => { const { app } = globalThis.gunfight, { me } = app.session; return app.camera.toScreen(me.x, me.y, 0.9); });
    await page.screenshot({ path: `artifacts/close-${name}.png`, clip: { x: Math.max(0, x - 75), y: Math.max(0, y - 75), width: 150, height: 150 } });
  };
  await page.evaluate(() => { const { me, world } = globalThis.gunfight.app.far.host.session; me.hp = 1e5; for (const p of world.people) if (p !== me) p.mind = null; me.hands.mag.rounds = []; });
  await page.mouse.move(900, 420);
  await steps(page, 30);
  await close('stand');
  await page.keyboard.press('KeyR');
  for (let k = 0; k < 6; k++) { await steps(page, 12); await close(`reload-${k}`); }
  await page.evaluate(() => { Object.assign(globalThis.gunfight.app.far.host.session.me, { state: 'down', hp: 12 }); });
  await steps(page, 80);
  await close('down');
  await page.evaluate(() => { Object.assign(globalThis.gunfight.app.far.host.session.me, { state: 'up', hp: 1e5 }); });
  await page.keyboard.press('KeyC');
  await steps(page, 80);
  await close('crouch');
  expect(errors).toEqual([]);
});

test('a look is chosen, kept, and worn into the fight', async ({ page }) => {
  const errors = watch(page);
  // Only once: a look is kept through a reload.
  await page.addInitScript(() => { localStorage.gunfight ??= JSON.stringify({ seenHelp: true }); });
  await page.goto('./?here');
  await page.locator('#character').click();
  await shot(page, 'character-anyone');
  await page.getByRole('button', { name: 'Skin: tone 2 of 12' }).click();
  await page.getByRole('button', { name: 'Eyes: blue' }).click();
  await page.getByRole('button', { name: 'Hair colour: pink' }).click();
  await page.getByRole('button', { name: 'Hair: long', exact: true }).click();
  await shot(page, 'character');
  for (const [k, style] of ['shaved', 'short', 'mohawk', 'ponytail', 'bun', 'curly', 'swept'].entries()) {
    await page.getByRole('button', { name: `Skin: tone ${[1, 4, 6, 8, 10, 11, 12][k]} of 12` }).click();
    await page.getByRole('button', { name: `Eyes: ${['green', 'hazel', 'amber', 'grey', 'brown', 'violet', 'blue'][k]}` }).click();
    await page.getByRole('button', { name: `Hair colour: ${['red', 'blond', 'teal', 'black', 'grey', 'purple', 'platinum'][k]}`, exact: true }).click();
    await page.getByRole('button', { name: `Beard: ${['beard', 'stubble', 'none', 'moustache', 'none', 'long beard', 'none'][k]}`, exact: true }).click();
    await page.getByRole('button', { name: `Hair: ${style}`, exact: true }).click();
    await page.locator('.portraits').screenshot({ path: `artifacts/look-${k}-${style}.png` });
  }
  const look = await page.evaluate(() => globalThis.gunfight.app.settings.look);
  expect(look).toMatchObject({ skin: '#3c281d', hair: '#f3ead2', style: 'swept', beard: 'none', eyes: '#3f7fd0' });
  await page.reload();
  await page.locator('#quick').click();
  await page.locator('#fight').click();
  await steps(page, 20);
  expect(await page.evaluate(() => globalThis.gunfight.app.session.me.look)).toEqual(look);
  // Bare-headed, to be seen.
  await page.evaluate(() => { const { me } = globalThis.gunfight.app.session; delete me.worn.head; delete me.worn.hat; });
  await steps(page, 3);
  const [x, y] = await page.evaluate(() => { const { app } = globalThis.gunfight, { me } = app.session; return app.camera.toScreen(me.x, me.y, 1.6); });
  await page.screenshot({ path: 'artifacts/look-worn.png', clip: { x: Math.max(0, x - 60), y: Math.max(0, y - 60), width: 120, height: 120 } });
  expect(errors).toEqual([]);
});

test('the map shows what is to be taken, and M opens and closes it', async ({ page }) => {
  const errors = watch(page);
  await light(page);
  await page.goto('./?here&weather=sun&seed=7');
  await steps(page, 20);
  await shot(page, 'district-hud');
  await expect(page.locator('#order')).toContainText('RADIO POST');
  await page.keyboard.press('KeyM');
  await expect(page.locator('canvas.ground')).toBeVisible();
  await shot(page, 'map');
  await page.keyboard.press('KeyM');
  await expect(page.locator('canvas.ground')).toHaveCount(0);
  await steps(page, 5);
  // Close to the set itself, to see that it reads as one.
  await page.evaluate(() => {
    const { world: w, me } = globalThis.gunfight.app.far.host.session, [x, y] = w.radio.points[30], near = w.nav.near(x, y, 4);
    Object.assign(me, { x: near[0], y: near[1], hp: 1e6 });
    for (const p of w.people) if (p !== me) p.mind = null;
  });
  await steps(page, 40);
  await shot(page, 'radio');
  expect(errors).toEqual([]);
});

for (const seed of [3, 4, 7]) {
  test(`district ${seed}, as it looks`, async ({ page }) => {
    test.setTimeout(200_000);
    const errors = watch(page);
    await light(page);
    await page.goto(`./?here&weather=sun&seed=${seed}`);
    await steps(page, 5);
    await shot(page, `district-${seed}-start`);
    // From above and whole: what was laid, not how it is played.
    await page.evaluate(async () => {
      const { app } = globalThis.gunfight, w = app.far.host.session.world, { plan } = await import(new URL('src/ui/plan.js', document.baseURI).href), s = app.far.host.session;
      const c = plan({ g: { arrived: s.g.start, exit: s.g.exit }, world: w, today: {} }, '');
      const x = c.getContext('2d');
      x.fillStyle = '#d5402f';
      for (const p of w.people) if (p !== w.player) x.fillRect(p.x * 4 - 2, (w.h - p.y) * 4 - 2, 5, 5);
      x.strokeStyle = '#e0b13e'; x.lineWidth = 3; x.font = '14px sans-serif'; x.fillStyle = '#fff';
      for (const r of s.g.rooms) { if (r.hold) x.strokeRect(r.x0 * 4, (w.h - r.y1) * 4, (r.x1 - r.x0) * 4, (r.y1 - r.y0) * 4); x.fillText(r.name, r.x0 * 4 + 6, (w.h - r.y1) * 4 + 16); }
      Object.assign(c.style, { position: 'fixed', inset: 0, zIndex: 99, background: '#000', maxWidth: '100vw', maxHeight: '100vh' });
      document.body.append(c);
    });
    await shot(page, `district-${seed}-plan`);
    expect(errors).toEqual([]);
  });
}

test('shots leave holes in the walls that show in the picture', async ({ page }) => {
  test.setTimeout(200_000);
  const errors = watch(page);
  await light(page);
  await page.goto('./?here&theme=home&seed=2&weather=sun');
  await steps(page, 5);
  await page.evaluate(() => {
    const s = globalThis.gunfight.app.far.host.session, z = s.g.rooms[0].zones.find((q) => q.name === 'living').r;
    s.me.hp = 1e5;
    s.me.x = (z[0] + z[2]) / 2 - 0.8;
    s.me.y = (z[1] + z[3]) / 2;
    s.world.people.filter((p) => p !== s.me).slice(0, 2).forEach((p, i) => { p.mind = null; p.x = s.me.x + 1.5 - i * 2.6; p.y = s.me.y + 1.3 - i * 0.4; });
  });
  await page.mouse.move(640, 60);
  await steps(page, 30);
  const whole = (await status(page)).edits;
  // Holes in the walls round about, by real shots.
  for (const [x, y] of [[620, 40], [700, 40], [1240, 420], [1240, 300], [560, 770]]) {
    await page.mouse.move(x, y);
    await steps(page, 14);
    await page.mouse.down();
    await steps(page, 3);
    await page.mouse.up();
  }
  await steps(page, 20);
  expect((await status(page)).edits).toBeGreaterThan(whole + 20);
  await shot(page, 'holes');
  expect(errors).toEqual([]);
});

test('the last fight plays on the dead page and stops on Again', async ({ page }) => {
  const errors = watch(page);
  await light(page);
  await page.goto('./?here');
  await expect(page.locator('#quick')).toBeVisible();
  await page.evaluate(async () => {
    const { app } = globalThis.gunfight;
    const { hurt } = await import(new URL('src/sim/health.js', document.baseURI).href);
    await app.begin('quick', { theme: 'home', seed: 2 });
    const { world, me, g } = app.far.host.session;
    const room = g.rooms[0].zones.find((q) => q.name === 'living').r;
    const [enemy, other] = world.people.filter((p) => p !== me);
    for (const p of world.people) p.mind = null;
    const x = (room[0] + room[2]) / 2, y = (room[1] + room[3]) / 2;
    world.probe = (stage) => {
      if (stage !== 'rounds') return;
      Object.assign(me, { x: x - 1, y: y + 1 - world.steps / 45, face: 0 });
      Object.assign(enemy, { x: x + 2, y: y - 1, face: Math.PI });
      Object.assign(other, { x: x + 1, y: y + 1.8, face: -2 });
      if (world.steps !== 45) return;
      world.probe = null;
      world.emit({ kind: 'shot', by: enemy.id, x: enemy.x, y: enemy.y, z: 1, dx: -0.95, dy: 0.32, voice: 'rifle', flash: 1 });
      world.emit({ kind: 'flew', x: enemy.x, y: enemy.y, z: 1, tx: me.x, ty: me.y, tz: 1 });
      hurt(world, me, { damage: 1000, by: enemy.id, gun: 'gun.maple_m4' });
    };
  });
  const canvas = page.locator('.replay canvas');
  await expect(canvas).toBeVisible();
  const sentence = 'Your killer was 3 metres away, in front of you.';
  await expect(canvas).toHaveAttribute('aria-label', sentence);
  await expect(page.locator('.replay figcaption')).toHaveText(sentence);
  await shot(page, 'death');
  // Drive two seconds from the next real frame, even on a slow display.
  const frames = await canvas.evaluate((picture) => new Promise((resolve) => {
    const { pages } = globalThis.gunfight.app, play = pages.playReplay;
    pages.playReplay = (dt) => {
      pages.playReplay = play;
      play(dt);
      const seen = new Set([picture.dataset.step]);
      for (let i = 0; i < 20; i++) {
        play(0.1);
        seen.add(picture.dataset.step);
      }
      resolve(seen.size);
    };
  }));
  expect(frames).toBeGreaterThan(1);
  await page.locator('#again').click();
  await expect(page.locator('#pages')).toBeHidden();
  await steps(page, 3);
  await expect(canvas).toHaveCount(0);
  expect(await page.evaluate(() => globalThis.gunfight.app.pages.playReplay)).toBeNull();
  expect(errors).toEqual([]);
});

test('a journey ends with a still picture when steady is on', async ({ page }) => {
  const errors = watch(page);
  await page.addInitScript(() => localStorage.setItem('gunfight', JSON.stringify({ steady: true, seenHelp: true })));
  await page.goto('./?here&seed=12');
  await page.locator('#go').click();
  await steps(page, 5);
  await page.evaluate(() => {
    const { me } = globalThis.gunfight.app.far.host.session;
    me.hp = 0.001;
    me.wounds.push({ part: 'torso', damage: 10, rate: 1, open: true });
  });
  await expect(page.locator('.replay canvas')).toHaveAttribute('aria-label', 'You bled to death.');
  expect(await page.evaluate(() => globalThis.gunfight.app.pages.playReplay)).toBeNull();
  await page.keyboard.press('KeyN');
  await expect(page.locator('#go')).toBeVisible();
  await expect(page.locator('.replay')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('brick dust spreads and thins after a blast', async ({ page }) => {
  const errors = watch(page);
  await page.addInitScript(() => localStorage.setItem('gunfight', JSON.stringify({ steady: true, seenHelp: true })));
  await page.goto('./?here&theme=open&seed=2&weather=sun');
  await steps(page, 5);
  await page.mouse.move(1020, 400);
  await page.evaluate(async () => {
    const { world, me } = globalThis.gunfight.app.far.host.session;
    const { explode } = await import(new URL('src/sim/blasts.js', document.baseURI).href);
    const { MAT } = await import(new URL('src/sim/materials.js', document.baseURI).href);
    for (const p of world.people) p.mind = null;
    // A clear look past the starting barricade. Hold the clock between pictures.
    globalThis.gunfight.app.due = () => {};
    const x = me.x + 5, y = me.y;
    world.vox.box(me.x + 0.5, y - 3, 0, x, y + 3, 3, 0);
    world.vox.box(x, y - 4, 0, x + 0.18, y + 4, 2.7, MAT.brick);
    explode(world, { x: x - 0.05, y, z: 1.3, charge: 0.25 });
  });
  for (const [i, count] of [8, 76, 122].entries()) {
    const target = await page.evaluate(async (count) => {
      const { app } = globalThis.gunfight;
      const { news } = await app.far.ask('go', { intents: Array(count).fill(null) });
      app.told.push(...news);
      return app.far.host.session.world.steps;
    }, count);
    await expect.poll(async () => (await status(page)).steps).toBe(target);
    expect(await page.evaluate(() => globalThis.gunfight.app.session.world.smokes.some((s) => s.dust))).toBe(true);
    await shot(page, `dust-${i}`);
  }
  expect(errors).toEqual([]);
});

test('F rigs a door and the grenade shows on the near side', async ({ page }) => {
  const errors = watch(page);
  await light(page);
  await page.goto('./?here&theme=open&seed=2&weather=sun');
  await steps(page, 5);
  await page.mouse.move(1020, 400);
  await page.evaluate(async () => {
    const { world, me } = globalThis.gunfight.app.far.host.session;
    const { hang } = await import(new URL('src/sim/doors.js', document.baseURI).href);
    const { hold, put } = await import(new URL('src/sim/items.js', document.baseURI).href);
    for (const p of world.people) p.mind = null;
    const x = me.x + 1.15, y = me.y;
    world.vox.box(me.x + 0.4, y - 1, 0, x + 0.4, y + 1, 3, 0);
    hang(world, { x, y: y - 0.65, a: Math.PI / 2, length: 1.3 });
    if (me.hands) put(me.hands, { at: 'floor', x: me.x - 2, y, a: 0 });
    hold(world, me, world.items.make('grenade.frag'));
  });
  await expect(page.locator('.prompt')).toHaveText('[F] RIG DOOR');
  await page.keyboard.press('KeyF');
  await expect(page.locator('.prompt')).toHaveText('[F] TAKE GRENADE OFF');
  await steps(page, 15);
  await shot(page, 'rigged');
  expect(errors).toEqual([]);
});

test('a lamp is aimed at with the mouse and shot out, and the room goes dark', async ({ page }) => {
  test.setTimeout(200_000);
  const errors = watch(page);
  await light(page);
  await page.goto('./?here&theme=office&seed=2&weather=night');
  await steps(page, 5);
  // Alone in a room with one lamp lit, some steps from it, with the torch off.
  const lamp = await page.evaluate(() => {
    const { world: w, me } = globalThis.gunfight.app.far.host.session;
    for (const p of w.people) if (p !== me) Object.assign(p, { mind: null, torch: false });
    for (const l of w.lamps) for (let a = 0; a < 6.2; a += 0.4) {
      const x = l.x + Math.cos(a) * 3, y = l.y + Math.sin(a) * 3;
      if (!l.on || !w.roofed(l.x, l.y) || !w.roofed(x, y) || w.nav.wayAt(x, y) !== 0 || !w.clearLine(x, y, 1.6, l.x, l.y, l.z) || !w.clearLine(x, y, 1.2, l.x, l.y, 1.2)) continue;
      for (const o of w.lamps) if (o !== l) o.on = false;
      Object.assign(me, { x, y, hp: 1e6, torch: false });
      return l.id;
    }
    return null;
  });
  expect(lamp).not.toBeNull();
  // The picture leans after the pointer, so it is followed until both rest.
  for (let k = 0; k < 10; k++) {
    const at = await page.evaluate((id) => {
      const { app } = globalThis.gunfight, l = app.session.world.lamps.find((q) => q.id === id);
      return app.camera.toScreen(l.x, l.y, l.z);
    }, lamp);
    await page.mouse.move(...at);
    await steps(page, 12);
  }
  const now = () => page.evaluate((id) => {
    const { app } = globalThis.gunfight, l = app.session.world.lamps.find((q) => q.id === id);
    return { on: l.on, aimed: app.camera.aimed.z === l.z, dark: app.session.dark };
  }, lamp);
  expect(await now()).toEqual({ on: true, aimed: true, dark: false });
  await shot(page, 'lamp-before');
  await page.mouse.down();
  await steps(page, 3);
  await page.mouse.up();
  await expect.poll(async () => (await now()).on).toBe(false);
  // Once the flash of the shot is forgotten.
  await expect.poll(async () => (await now()).dark).toBe(true);
  await shot(page, 'lamp-after');
  expect(errors).toEqual([]);
});

test('a crowd with torches at night is drawn without lights going missing, and what that costs', async ({ page }) => {
  test.setTimeout(200_000);
  const errors = watch(page);
  await light(page);
  await page.goto('./?here&weather=night&seed=7');
  await steps(page, 10);
  // Forty of them round the player with torches on, and a flash among them.
  await page.evaluate(() => {
    const { world: w, me } = globalThis.gunfight.app.far.host.session;
    me.hp = 1e6;
    w.people.filter((p) => p !== me).slice(0, 40).forEach((p, k) => {
      const at = w.nav.near(me.x + 3 + (k % 8) * 1.6, me.y - 5 + Math.floor(k / 8) * 2.2, 4) ?? [p.x, p.y];
      p.mind = null;
      Object.assign(p, { x: at[0], y: at[1], torch: true, face: Math.atan2(me.y - at[1], me.x - at[0]) });
    });
    w.addLamp(me.x + 1, me.y + 1, { kind: 'warm', on: true });
  });
  await steps(page, 20);
  const cost = await page.evaluate(() => {
    const { app } = globalThis.gunfight, { renderer: r, fx, camera, session: { world: w } } = app, times = [];
    fx.light(w.player.x + 2, w.player.y, 4, [1, 1, 1], 4, 9);
    let n = 0;
    for (let k = 0; k < 60; k++) { const t = performance.now(); n = r.shine(w, fx, camera); times.push(performance.now() - t); }
    const { data } = r.lights, me = w.player, near = (a, b) => Array.from({ length: n }, (_, i) => i * 12).some((i) => Math.hypot(data[i] - me.x - a, data[i + 1] - me.y - b) < 0.15);
    const flash = near(2, 0), lamp = near(1, 1);
    times.sort((a, b) => a - b);
    return { half: times[30], worst: times[59], n, flash, lamp, torches: w.people.filter((p) => p.torch).length };
  });
  console.log(`NIGHT ${cost.torches} torches: ${cost.n} lights worked out in ${cost.half.toFixed(2)} ms, worst ${cost.worst.toFixed(2)}`);
  await shot(page, 'night-crowd');
  expect(cost.flash).toBe(true);
  expect(cost.lamp).toBe(true);
  expect(cost.n).toBeGreaterThan(12);
  expect(cost.n).toBeLessThanOrEqual(40);
  expect(errors).toEqual([]);
});

test('the HUD hides exact rounds and hit points, and checking shows words', async ({ page }) => {
  test.setTimeout(120_000);
  const errors = watch(page);
  await light(page);
  await page.goto('./?here&theme=home&seed=2&weather=sun');
  await steps(page, 5);
  await page.evaluate(() => {
    const { world, me } = globalThis.gunfight.app.far.host.session;
    for (const p of world.people) if (p !== me) p.mind = null;
    me.hp = 100;
  });
  await steps(page, 3);
  await expect(page.locator('.hp, .ammo, .rounds, .wind')).toHaveCount(0);
  expect(await page.locator('.body').innerText()).not.toMatch(/\d/);
  await expect(page.locator('.gun-said')).toHaveText('');
  await page.keyboard.press('KeyY');
  await expect(page.locator('.gun-said')).toHaveText(/^(FULL|NEARLY FULL|ABOUT HALF|LIGHT|NEARLY EMPTY|EMPTY|\d+ OF \d+)/, { timeout: 30_000 });
  await page.evaluate(async () => {
    const { world, me } = globalThis.gunfight.app.far.host.session;
    const { hurt } = await import(new URL('src/sim/health.js', document.baseURI).href);
    world.probe = (stage) => {
      if (stage !== 'rounds') return;
      world.probe = null;
      hurt(world, me, { damage: 30, part: 'thighL', flat: true });
      me.hp = 100;
      me.shock = 0;
      me.suppressed = 0;
      me.tired = 0;
      me.limbs = { armL: 0, armR: 0, legL: 0, legR: 0, lung: 0 };
    };
  });
  await expect(page.locator('.state')).toContainText('HIT', { timeout: 20_000 });
  await expect(page.locator('.wounds')).toHaveText('');
  await page.keyboard.press('KeyU');
  await expect(page.locator('.wounds')).toContainText('LEFT THIGH: BAD', { timeout: 60_000 });
  await page.keyboard.press('Tab');
  await expect(page.locator('.inv')).toBeVisible();
  const mag = page.locator('.inv .k-magazine .n.feel').first();
  if (await mag.count() > 0) await expect(mag).toHaveText(/^(full|nearly full|about half|light|nearly empty|empty)$/i);
  await page.keyboard.press('Tab');
  expect(errors).toEqual([]);
});
