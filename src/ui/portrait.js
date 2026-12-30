// A person's picture for the page: the same boxes the fight draws, looked at
// from any side, one ray to a pixel.

import { ofKind } from '../data/catalogue.js';
import { person } from '../render/figures.js';
import { makePerson } from '../sim/people.js';

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (v) => { const l = Math.hypot(...v); return v.map((n) => n / l); };
/** From in front and a little to one side; and from above, as large as it is in the fight. */
const VIEWS = {
  face: { size: 80, wide: 0.52, toward: unit([-0.86, 0.42, -0.26]), up: [0, 0, 1], low: 0.05, near: true },
  above: { size: 30, wide: 0.9, toward: [0, 0, -1], up: [1, 0, 0], low: 0, near: false },
};
const LIGHT = unit([0.5, -0.45, 0.75]);

/** Draws someone of a look into a new canvas. */
export function portrait(look, view) {
  const { size, wide, toward, up, low, near } = VIEWS[view];
  const p = makePerson({ nextId: 1, nav: { levelAt: () => 0 } }, { team: 'player', x: 0, y: 0, look });
  for (const slot of ['top', 'legs', 'feet']) p.worn[slot] = { id: slot, def: ofKind('clothing').find((c) => c.slot === slot && c.look === 'plain').id };
  const boxes = [];
  person(p, { q: p.parts, face: 0 }, (at, half, f, colour) => boxes.push({ at, half, axes: [f.x, f.y, f.z], colour }), { near });
  const right = unit([toward[1] * up[2] - toward[2] * up[1], toward[2] * up[0] - toward[0] * up[2], toward[0] * up[1] - toward[1] * up[0]]);
  const over = [right[1] * toward[2] - right[2] * toward[1], right[2] * toward[0] - right[0] * toward[2], right[0] * toward[1] - right[1] * toward[0]];
  const h = p.parts[0].b, mid = [h[0], h[1], h[2] - low], canvas = document.createElement('canvas'), g = canvas.getContext('2d');
  canvas.width = canvas.height = size;
  const img = g.createImageData(size, size);
  for (let i = 0; i < size * size; i++) {
    const a = (((i % size) + 0.5) / size - 0.5) * wide, b = (0.5 - (Math.floor(i / size) + 0.5) / size) * wide;
    const from = mid.map((v, k) => v + right[k] * a + over[k] * b - toward[k] * 4);
    let nearest = Infinity, hit = null, lit = 0;
    for (const { at, half, axes, colour } of boxes) {
      let t0 = 0, t1 = Infinity, side = 0, sign = 1;
      const off = [from[0] - at[0], from[1] - at[1], from[2] - at[2]];
      for (let k = 0; k < 3 && t0 <= t1; k++) {
        const o = dot(off, axes[k]), v = dot(toward, axes[k]);
        if (Math.abs(v) < 1e-6) { if (Math.abs(o) > half[k]) t1 = -1; continue; }
        const near0 = (-Math.sign(v) * half[k] - o) / v, far0 = (Math.sign(v) * half[k] - o) / v;
        if (near0 > t0) { t0 = near0; side = k; sign = -Math.sign(v); }
        t1 = Math.min(t1, far0);
      }
      if (t0 > t1 || t0 >= nearest) continue;
      nearest = t0;
      hit = colour;
      lit = 0.66 + 0.4 * Math.max(0, dot(axes[side], LIGHT) * sign);
    }
    if (hit) img.data.set([...hit.map((c) => 255 * Math.min(1, c * lit)), 255], i * 4);
  }
  g.putImageData(img, 0, 0);
  return canvas;
}
