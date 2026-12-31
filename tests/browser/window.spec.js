import { expect, test } from '@playwright/test';

test('the same pixels on both sides of a wrap', async ({ page }) => {
  await page.goto('./');
  const result = await page.evaluate(async () => {
    const { Renderer } = await import('./src/render/renderer.js');
    const { Effects } = await import('./src/render/effects.js');
    const { World } = await import('./src/sim/world.js');
    const { MAT } = await import('./src/sim/materials.js');
    const canvas = document.createElement('canvas');
    canvas.width = 256; canvas.height = 192;
    const r = new Renderer(canvas), gl = r.gl;
    const picture = (x, n) => {
      const w = new World({ x, y: x, w: n, h: n, seed: 1 });
      w.surface(27, 31, 36, 33, 3, 1);
      w.vox.box(30, 32, 0, 34, 32.1, 1.6, MAT.brick);
      w.stains.push({ x: 32, y: 31.75, kind: 'blood', r: 0.6 });
      r.draw(w, new Effects(), { x: 32, y: 32, px: 1 });
      const data = new Uint8Array(canvas.width * canvas.height * 4);
      gl.readPixels(0, 0, canvas.width, canvas.height, gl.RGBA, gl.UNSIGNED_BYTE, data);
      return data;
    };
    const a = picture(16, 32), b = picture(0, 64);
    return [gl.getError(), new Set(a).size, a.every((n, i) => n === b[i])];
  });
  expect(result[0]).toBe(0);
  expect(result[1]).toBeGreaterThan(8);
  expect(result[2]).toBe(true);
});
