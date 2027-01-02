// The ground from above, small, for the map.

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

export function plan({ g, world: w, me }) {
  const c = h('canvas.ground', { width: Math.round(w.w * K), height: Math.round(w.h * K), role: 'img', 'aria-label': 'The ground from above. You are marked on it, and the ways out.' });
  ground(c, w, 0, w.h, K);
  const x = c.getContext('2d');
  const disc = (q, colour, r) => { x.fillStyle = colour; x.beginPath(); x.arc(q.x * K, (w.h - q.y) * K, r, 0, 7); x.fill(); };
  for (const q of g.gates ?? []) { disc(q, '#14181a', 12); disc(q, '#e0b13e', 9); }
  arrow(x, me, me.x * K, (w.h - me.y) * K);
  return c;
}

/** The player at a place in the picture, pointing the way they face. */
function arrow(x, { face }, left, top) {
  const point = (a, r) => [left + Math.cos(face + a) * r, top - Math.sin(face + a) * r];
  x.beginPath(); x.moveTo(...point(0, 13)); x.lineTo(...point(2.5, 10)); x.lineTo(...point(-2.5, 10)); x.closePath();
  x.lineWidth = 4; x.strokeStyle = '#14181a'; x.stroke(); x.fillStyle = '#7cc4d8'; x.fill();
}
