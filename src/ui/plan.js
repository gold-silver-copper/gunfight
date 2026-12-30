// The day's ground from above, small, for its card.

import { GROUND_COLOURS } from '../sim/materials.js';
import { LOW, SHUT } from '../sim/nav.js';
import { tint } from '../render/figures.js';
import { h } from './dom.js';

/** Picture pixels to a metre. */
const K = 4;

/** Draws a patch of the walking grid, including any holes made in the fight. */
export function ground(c, w, left, top, scale) {
  const x = c.getContext('2d'), img = x.createImageData(c.width, c.height);
  for (let i = 0; i < c.width * c.height; i++) {
    const a = left + (i % c.width) / scale, b = top - Math.floor(i / c.width) / scale;
    if (a < 0 || b < 0 || a >= w.w || b > w.h) continue;
    const f = w.nav.fineAt(a, b);
    const col = f === SHUT ? [226, 219, 200] : f === LOW ? [150, 142, 122] : tint(GROUND_COLOURS[w.groundAt(a, b)][1]).map((v) => v * 158);
    img.data.set([...col, 255], i * 4);
  }
  x.putImageData(img, 0, 0);
}

export function plan({ g, world: w, today }, leaves) {
  const c = h('canvas.ground', { width: Math.round(w.w * K), height: Math.round(w.h * K), role: 'img', 'aria-label': `The ground from above. ${leaves}.` });
  ground(c, w, 0, w.h, K);
  const x = c.getContext('2d');
  const disc = (q, colour, r) => { x.fillStyle = colour; x.beginPath(); x.arc(q.x * K, (w.h - q.y) * K, r, 0, 7); x.fill(); };
  const dot = (q, colour, r = 7) => { disc(q, '#14181a', r + 3); disc(q, colour, r); };
  if (g.search) {
    const { x0, y0, x1, y1 } = g.search;
    x.strokeStyle = '#e0b13e'; x.lineWidth = 5; x.setLineDash([14, 9]);
    x.strokeRect(x0 * K, (w.h - y1) * K, (x1 - x0) * K, (y1 - y0) * K);
  }
  dot(g.arrived, '#7cc4d8');
  dot(today.building ? g.on ?? g.back : g.exit, '#8fd07a');
  if (g.post) dot(g.post, '#d9a441', 4);
  return c;
}
