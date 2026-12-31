import { expect, test } from '@playwright/test';

test('a strip uploaded in pieces has the same pixels across both wraps', async ({ page }) => {
  await page.goto('./');
  const result = await page.evaluate(async () => {
    const { Renderer, HIGH } = await import('./src/render/renderer.js');
    const { Effects } = await import('./src/render/effects.js');
    const { World } = await import('./src/sim/world.js');
    const { MAT } = await import('./src/sim/materials.js');
    const { shut } = await import('./src/region/matter.js');
    const canvas = document.createElement('canvas');
    canvas.width = 256; canvas.height = 192;
    const r = new Renderer(canvas), gl = r.gl;
    const lay = (w) => {
      w.surface(59, 63, 68, 65, 3, 1);
      w.vox.box(62, 64, 0, 66, 64.1, 1.6, MAT.brick);
      w.vox.box(65, 62, 0, 65.1, 66, 0.6, MAT.wood);
    };
    const picture = (w) => {
      r.draw(w, new Effects(), { x: 64, y: 64, px: 1, dpr: 1, high: HIGH });
      const data = new Uint8Array(canvas.width * canvas.height * 4);
      gl.readPixels(0, 0, canvas.width, canvas.height, gl.RGBA, gl.UNSIGNED_BYTE, data);
      return data;
    };
    const mark = { x: 64, y: 63.75, kind: 'blood', r: 0.6 };
    const big = new World({ w: 128, h: 128, seed: 1 });
    lay(big);
    big.stains.push(mark);
    const a = picture(big);
    const w = new World({ x: 0, y: 32, w: 64, h: 64, seed: 1 });
    w.load({
      read(rect) {
        const tile = new World({ ...rect, seed: 1 });
        lay(tile);
        return { vox: shut(tile.vox), ground: tile.ground, roof: tile.roof };
      },
      write() {},
    });
    w.ready();
    r.adopt(w);
    if (!w.slide(32, 0)) throw new Error('Strip was refused');
    const times = [];
    while (!w.advance()) {
      const start = performance.now();
      r.follow(w);
      times.push(performance.now() - start);
    }
    r.marks.paint(mark);
    const b = picture(w);
    times.sort((x, y) => x - y);
    return { error: gl.getError(), colours: new Set(a).size, same: a.every((n, i) => n === b[i]), times: [times[times.length >> 1], times[Math.floor(times.length * 0.99)], times.at(-1)] };
  });
  console.log('Upload submission median p99 worst ms:', result.times);
  expect(result.error).toBe(0);
  expect(result.colours).toBeGreaterThan(8);
  expect(result.same).toBe(true);
});

test('at full zoom toward the edge the wrap disappears and unknown ground stays dark', async ({ page }) => {
  await page.goto('./');
  const result = await page.evaluate(async () => {
    const { Camera } = await import('./src/ui/camera.js');
    const { Renderer } = await import('./src/render/renderer.js');
    const { Effects } = await import('./src/render/effects.js');
    const { World } = await import('./src/sim/world.js');
    const { MAT } = await import('./src/sim/materials.js');
    const input = { mouse: { inside: true, x: innerWidth, y: innerHeight / 2 }, wheel: 30, down: (id) => id === 'look' };
    const camera = new Camera(input), me = { x: 206, y: 256 };
    camera.moveTo(me);
    camera.point = input.mouse;
    for (let i = 0; i < 180; i++) camera.follow({ player: me }, me, 1 / 60, { still: false, zooms: true });
    const canvas = document.createElement('canvas');
    canvas.width = innerWidth; canvas.height = innerHeight;
    const r = new Renderer(canvas), gl = r.gl;
    const picture = (rect) => {
      const w = new World({ ...rect, seed: 1 });
      w.surface(201, 253, 321, 259, 3, 1);
      w.vox.box(220, 256, 0, 278, 256.1, 1.6, MAT.brick);
      w.vox.box(256, 230, 0, 256.1, 270, 1.9, MAT.wood);
      w.stains.push({ x: 256, y: 255.5, kind: 'blood', r: 1.2 });
      r.draw(w, new Effects(), camera);
      const data = new Uint8Array(innerWidth * innerHeight * 4);
      gl.readPixels(0, 0, innerWidth, innerHeight, gl.RGBA, gl.UNSIGNED_BYTE, data);
      return data;
    };
    const wrapped = picture({ x: 128, y: 128, w: 256, h: 256 });
    const plain = picture({ x: 192, y: 192, w: 192, h: 192 });
    const short = picture({ x: 128, y: 192, w: 160, h: 128 });
    let beyond = 0, inside = 0;
    for (let i = 0; i < short.length; i += 4) {
      const x = i / 4 % innerWidth;
      if (x > innerWidth * 0.8) beyond = Math.max(beyond, short[i], short[i + 1], short[i + 2]);
      if (x < innerWidth / 2) inside = Math.max(inside, short[i], short[i + 1], short[i + 2]);
    }
    return { across: innerWidth / camera.ppc, ahead: camera.x - me.x, same: plain.every((n, i) => n === wrapped[i]), beyond, inside, error: gl.getError() };
  });
  expect(result.across).toBeCloseTo(130);
  expect(result.ahead).toBeGreaterThan(55);
  expect(result.error).toBe(0);
  expect(result.same).toBe(true);
  expect(result.beyond).toBeLessThan(20);
  expect(result.inside).toBeGreaterThan(50);
});
