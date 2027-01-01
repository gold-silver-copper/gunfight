// Draws lands side by side, to judge them by eye:
//   node tools/atlas.mjs out.png 1,2,3,4,5,6

import { writeFileSync } from 'node:fs';
import { crc32, deflateSync } from 'node:zlib';
import { apart } from '../src/core/math.js';
import { planLand } from '../src/land/plan.js';
import { CELL } from '../src/land/relief.js';

const [out, seeds = '1,2,3,4,5,6'] = process.argv.slice(2), lands = seeds.split(',').map((s) => planLand(+s));
/** Picture pixels to a metre, the gap between two lands, and how many are in a row. */
const K = 0.32, GAP = 14, ACROSS = 3;
const KINDS = { town: '#a9aca0', woods: '#35502f', open: '#8b9a58', farmhouse: '#b58a5a', marsh: '#4d5a50', roadblock: '#e0902a', quarry: '#b0aa98', camp: '#8a5a3a', railyard: '#56606e', ruin: '#6c5650', works: '#7d8790', shelter: '#d04a3a', compound: '#d04a3a' };
const rgb = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
const W = Math.round(lands[0].w * K), H = Math.round(lands[0].h * K), w = ACROSS * (W + GAP) + GAP, h = Math.ceil(lands.length / ACROSS) * (H + GAP) + GAP, px = new Uint8Array(w * h * 3).fill(20);

lands.forEach((land, n) => {
  const left = GAP + (n % ACROSS) * (W + GAP), top = GAP + Math.floor(n / ACROSS) * (H + GAP), { lie } = land;
  const dot = (x, y, c) => { const a = Math.floor(x * K), b = Math.floor((land.h - y) * K); if (a >= 0 && b >= 0 && a < W && b < H) px.set(c, 3 * ((top + b) * w + left + a)); };
  const box = (r, c) => { for (let y = r.y; y < r.y + r.h; y += 1 / K) for (let x = r.x; x < r.x + r.w; x += 1 / K) dot(x, y, c); };
  const stroke = ({ line, wide }, c) => { for (let k = 1; k < line.length; k++) { const p = line[k - 1], q = line[k], l = Math.ceil(apart(p, q)); for (let m = 0; m <= l; m++) for (let a = -wide / 2; a <= wide / 2; a++) for (let b = -wide / 2; b <= wide / 2; b++) dot(p.x + ((q.x - p.x) * m) / l + a, p.y + ((q.y - p.y) * m) / l + b, c); } };
  for (let b = 0; b < H; b++) for (let a = 0; a < W; a++) {
    const x = a / K, y = land.h - (b + 0.5) / K, i = Math.min(lie.rows - 1, Math.floor(y / CELL)) * lie.cols + Math.min(lie.cols - 1, Math.floor(x / CELL)), light = 0.62 + 0.55 * lie.high[i], wood = Math.max(0, lie.wood[i] - 0.5), damp = Math.max(0, lie.damp[i] - 0.8), forest = lie.wood[i] > 0.66 ? 0.62 : 1;
    dot(x, y, [(96 - 70 * wood - 120 * damp) * light * forest + 100 * Math.max(0, lie.risk[i] - 0.66), (108 - 40 * wood - 60 * damp) * light * (forest + 0.12 * (forest < 1)), (70 - 50 * wood + 80 * damp) * light * forest]);
  }
  for (const p of land.places) if (p.kind !== 'town') box(p, rgb(KINDS[p.kind]));
  for (const s of land.streams) stroke(s, [90, 145, 175]);
  for (const s of land.deeps) stroke({ ...s, wide: s.wide + 2 }, [25, 65, 95]);
  for (const s of land.ways) stroke({ ...s, wide: s.wide + 1 }, { asphalt: [34, 38, 41], gravel: [196, 188, 160], mud: [120, 98, 70] }[s.ground]);
  for (const p of land.places) if (p.kind === 'town') box(p, rgb(p.who?.trades ? '#e6d9a0' : KINDS.town));
});

const raw = Buffer.alloc(h * (w * 3 + 1));
for (let y = 0; y < h; y++) raw.set(px.subarray(y * w * 3, (y + 1) * w * 3), y * (w * 3 + 1) + 1);
const chunk = (name, data) => { const body = Buffer.concat([Buffer.from(name), data]), all = Buffer.alloc(body.length + 8); all.writeUInt32BE(data.length); body.copy(all, 4); all.writeUInt32BE(crc32(body), body.length + 4); return all; };
const head = Buffer.alloc(13);
head.writeUInt32BE(w); head.writeUInt32BE(h, 4); head.set([8, 2], 8);
writeFileSync(out, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]));
