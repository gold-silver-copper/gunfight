// The ground from above, small, for the map.

import { GROUND_COLOURS } from '../sim/materials.js';
import { LOW, SHUT } from '../sim/nav.js';
import { tint } from '../render/figures.js';
import { planLand } from '../land/plan.js';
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
  // The player, pointing the way they face.
  const point = (a, r) => [me.x * K + Math.cos(me.face + a) * r, (w.h - me.y) * K - Math.sin(me.face + a) * r];
  x.beginPath(); x.moveTo(...point(0, 13)); x.lineTo(...point(2.5, 10)); x.lineTo(...point(-2.5, 10)); x.closePath();
  x.lineWidth = 4; x.strokeStyle = '#14181a'; x.stroke(); x.fillStyle = '#7cc4d8'; x.fill();
  return c;
}

const COLOURS = { town: '#a9aca0', woods: '#3f5a38', open: '#75834f', farmhouse: '#a5825c', marsh: '#5d4e3e', roadblock: '#c98a3a' };

/** How wide that map is drawn (pixels). */
const WIDTH = 1075;

/** The whole land as a map has it: towns, roads and what stands between, and where one is. */
export function landscape({ options, me }) {
  const land = planLand(options.seed), K = WIDTH / land.w, c = h('canvas.ground', { width: land.w * K, height: land.h * K, role: 'img', 'aria-label': 'The land from above. You are marked on it.' });
  const x = c.getContext('2d'), box = (r, colour) => { x.fillStyle = colour; x.fillRect(r.x * K, (land.h - r.y - r.h) * K, r.w * K, r.h * K); };
  box({ x: 0, y: 0, w: land.w, h: land.h }, '#566240');
  for (const p of land.places) if (p.kind !== 'town') box(p, COLOURS[p.kind] ?? '#7b7b70');
  for (const r of land.roads) for (const s of r.strips) box(s, '#41464a');
  x.font = `600 ${land.places[0].w * K > 150 ? 20 : 15}px sans-serif`; x.textAlign = 'center';
  for (const p of land.places) if (p.kind === 'town') {
    box({ x: p.x + 8, y: p.y + 14, w: p.w - 16, h: p.h - 28 }, COLOURS.town);
    x.fillStyle = '#14181a'; x.fillText(p.name, (p.x + p.w / 2) * K, (land.h - p.y - p.h / 2) * K + 7);
  }
  const at = (a, r) => [me.x * K + Math.cos(me.face + a) * r, (land.h - me.y) * K - Math.sin(me.face + a) * r];
  x.beginPath(); x.moveTo(...at(0, 13)); x.lineTo(...at(2.5, 10)); x.lineTo(...at(-2.5, 10)); x.closePath();
  x.lineWidth = 4; x.strokeStyle = '#14181a'; x.stroke(); x.fillStyle = '#7cc4d8'; x.fill();
  return c;
}
