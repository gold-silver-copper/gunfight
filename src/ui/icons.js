// A picture of an item: the same boxes the world draws, seen from the side.

import { ITEMS } from '../data/catalogue.js';
import { gun, thing } from '../render/figures.js';

const made = new Map();
const SIDE = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };

export function icon(world, item) {
  const d = ITEMS.get(item.def);
  const parts = item.parts ? Object.values(item.parts).map((id) => world.items.get(id)?.def).join() : '';
  const mag = item.mag ? world.items.get(item.mag)?.def : '';
  const key = `${item.def}|${parts}|${mag}`;
  const had = made.get(key);
  if (had) return had;
  const boxes = [];
  const put = (at, half, _f, c) => boxes.push([at, half, c]);
  const top = d.kind !== 'gun' && d.kind !== 'melee';
  (d.kind === 'gun' ? gun : thing)(world, item, [0, 0, 0], SIDE, put, {});
  const v = top ? 1 : 2;
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const [a, h] of boxes) {
    x0 = Math.min(x0, a[0] - h[0]); x1 = Math.max(x1, a[0] + h[0]);
    y0 = Math.min(y0, a[v] - h[v]); y1 = Math.max(y1, a[v] + h[v]);
  }
  const w = d.cells[0] * 40, hh = d.cells[1] * 40;
  const canvas = document.createElement('canvas');
  canvas.width = w * 2;
  canvas.height = hh * 2;
  const g = canvas.getContext('2d');
  const k = Math.min((w * 2 - 14) / (x1 - x0), (hh * 2 - 20) / (y1 - y0), 900);
  const ox = w - ((x0 + x1) / 2) * k, oy = hh + ((y0 + y1) / 2) * k;
  for (const [a, h, c] of boxes.sort((p, q) => (top ? p[0][2] - q[0][2] : q[0][1] - p[0][1]))) {
    const rgb = c.map((n) => Math.round(255 * Math.min(1, n ** 0.75 * 0.95 + 0.07)));
    g.fillStyle = `rgb(${rgb})`;
    const px = ox + (a[0] - h[0]) * k, py = oy - (a[v] + h[v]) * k, pw = Math.max(2, h[0] * 2 * k), ph = Math.max(2, h[v] * 2 * k);
    g.fillRect(px, py, pw, ph);
    g.fillStyle = 'rgba(255,255,255,0.13)';
    g.fillRect(px, py, pw, Math.min(2, ph));
  }
  const url = canvas.toDataURL();
  made.set(key, url);
  return url;
}
