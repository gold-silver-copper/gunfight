// The ground from above, small, for the map.

import { GROUND, GROUND_COLOURS } from '../sim/materials.js';
import { LOW, SHUT } from '../sim/nav.js';
import { tint } from '../render/figures.js';
import { planLand } from '../land/plan.js';
import { CELL } from '../land/relief.js';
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

const COLOURS = { town: '#a9aca0', woods: '#3f5a38', open: '#75834f', farmhouse: '#a5825c', marsh: '#5d4e3e', roadblock: '#c98a3a' };

const RUINED = { burnt: '#77706a', overgrown: '#8b9a7c' };

/** How the land lies, under all that stands on it: dark where it is low, green where it is wooded, and red where people say it is bad. */
function relief(c, { h, lie }, K) {
  const x = c.getContext('2d'), img = x.createImageData(c.width, c.height), to = (v, most) => Math.min(most - 1, Math.floor(v / CELL));
  for (let i = 0; i < c.width * c.height; i++) {
    const k = to(h - (Math.floor(i / c.width) + 0.5) / K, lie.rows) * lie.cols + to(((i % c.width) + 0.5) / K, lie.cols), light = 0.66 + 0.5 * lie.high[k], wood = Math.max(0, lie.wood[k] - 0.5), damp = Math.max(0, lie.damp[k] - 0.8), bad = Math.max(0, lie.risk[k] - 0.66) * 3;
    img.data.set([(92 - 70 * wood - 110 * damp) * light + 34 * bad, (104 - 36 * wood - 50 * damp) * light, (68 - 50 * wood + 80 * damp) * light, 255], i * 4);
  }
  x.putImageData(img, 0, 0);
}

/** How wide that map is drawn (pixels). */
const WIDTH = 1075;

/** The whole land as a map has it: towns, roads and what stands between, and where one is. */
export function landscape({ options, me }) {
  const land = planLand(options.seed), K = WIDTH / land.w, c = h('canvas.ground', { width: land.w * K, height: land.h * K, role: 'img', 'aria-label': 'The land from above. You are marked on it.' });
  const x = c.getContext('2d'), box = (r, colour) => { x.fillStyle = colour; x.fillRect(r.x * K, (land.h - r.y - r.h) * K, r.w * K, r.h * K); };
  relief(c, land, K);
  const stroke = ({ line, wide }, colour) => { x.strokeStyle = colour; x.lineWidth = Math.max(1.2, wide * K); x.beginPath(); for (const q of line) x.lineTo(q.x * K, (land.h - q.y) * K); x.stroke(); };
  for (const s of land.streams) stroke(s, '#5b8aa3');
  for (const s of land.deeps) stroke({ ...s, wide: s.wide + 2 }, '#21465c');
  for (const p of land.places) if (p.kind !== 'town') box(p, COLOURS[p.kind] ?? '#7b7b70');
  for (const s of land.ways) stroke(s, GROUND_COLOURS[GROUND[s.ground]][s.ground === 'asphalt' ? 1 : 2]);
  x.font = `600 ${land.places[0].w * K > 150 ? 20 : 15}px sans-serif`; x.textAlign = 'center';
  for (const p of land.places) if (p.kind === 'town') {
    box({ x: p.x + 8, y: p.y + 14, w: p.w - 16, h: p.h - 28 }, RUINED[p.ruin] ?? COLOURS.town);
    x.fillStyle = '#14181a'; x.fillText(p.name, (p.x + p.w / 2) * K, (land.h - p.y - p.h / 2) * K + (p.who?.trades ? 0 : 7));
    if (p.who?.trades) { x.fillStyle = '#7a4a10'; x.fillText('TRADE', (p.x + p.w / 2) * K, (land.h - p.y - p.h / 2) * K + 18); }
  }
  arrow(x, me, me.x * K, (land.h - me.y) * K);
  return c;
}
