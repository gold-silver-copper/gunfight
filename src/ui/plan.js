// The ground from above, small: for a day's card, and for the map.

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

export function plan({ g, world: w, today, holds = [], begun, me }, leaves) {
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
  if (g.arrived) {
    dot(g.arrived, '#7cc4d8');
    dot(today.building ? g.on ?? g.back : g.exit, '#8fd07a');
  }
  for (const q of g.gates ?? []) dot(q, '#e0b13e', 9);
  if (g.post) dot(g.post, '#d9a441', 4);
  x.font = '600 17px sans-serif';
  x.textAlign = 'center';
  for (const q of holds) {
    dot(q, q.taken ? '#7e8a84' : '#e0b13e');
    x.lineWidth = 5; x.strokeStyle = '#14181a'; x.fillStyle = q.taken ? '#aab4ae' : '#f4e6bd';
    const words = q.taken ? `${q.title}, taken` : q.title, at = [q.x * K, (w.h - q.y) * K - 16];
    x.strokeText(words, ...at); x.fillText(words, ...at);
  }
  if (begun && me) {
    // The player, pointing the way they face.
    const point = (a, r) => [me.x * K + Math.cos(me.face + a) * r, (w.h - me.y) * K - Math.sin(me.face + a) * r];
    x.beginPath(); x.moveTo(...point(0, 13)); x.lineTo(...point(2.5, 10)); x.lineTo(...point(-2.5, 10)); x.closePath();
    x.lineWidth = 4; x.strokeStyle = '#14181a'; x.stroke(); x.fillStyle = '#7cc4d8'; x.fill();
  }
  return c;
}

/** This person's roads. North is up, as on the ground plan. */
export function roads({ names, here, links }) {
  const route = ({ a, b, minutes }) => `${names[a]} to ${names[b]}, ${minutes} min`;
  const c = h('canvas.ground', { width: 330, height: 180, role: 'img', 'aria-label': `Roads. ${links.map(route).join('. ')}` });
  const x = c.getContext('2d'), point = (n) => [45 + 120 * (n % 3), 132 - Math.floor(n / 3) * 110];
  x.lineWidth = 3; x.strokeStyle = '#e0b13e'; x.textAlign = 'center'; x.font = 'bold 15px sans-serif';
  for (const { a, b, minutes } of links) {
    const [u, v] = point(a), [s, t] = point(b);
    x.beginPath(); x.moveTo(u, v); x.lineTo(s, t); x.stroke();
    const i = (u + s) / 2, j = (v + t) / 2;
    x.fillStyle = '#14181a'; x.fillRect(i - 12, j - 10, 24, 20);
    x.fillStyle = '#e0b13e'; x.fillText(minutes, i, j + 5);
  }
  for (const [n, name] of Object.entries(names)) {
    const [u, v] = point(n);
    x.fillStyle = +n === here ? '#7cc4d8' : '#f4e6bd';
    x.beginPath(); x.arc(u, v, 8, 0, 7); x.fill();
    x.lineWidth = 5; x.strokeStyle = '#14181a'; x.strokeText(name, u, v + 25); x.fillText(name, u, v + 25);
  }
  return h('section', h('h2', 'Roads'), c, h('p.quiet', 'Gold marks the ways out. Read the signs there. Times in minutes.'));
}
