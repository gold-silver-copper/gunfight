// The shape of the land before anybody lived on it: how high it lies, where
// the rain runs, and so where it is wet and where woods grew up. All is told
// as shares of the whole, so there is some of everything in every land.

import { smooth } from '../core/math.js';
import { hash } from '../core/rng.js';
import { Heap } from '../sim/nav.js';

/** One square of it (m). */
export const CELL = 8;
/** From the rain of how many squares on there is a stream, and how wide the least and the greatest are (m). */
const SPRING = 620, WIDTH = [2.2, 8.5];

/** Smooth noise about 0 to 1, in layers each twice as fine and half as strong. */
export function noise(seed, name, layers) {
  const key = hash(seed, name), at = (i, j, n) => {
    let h = Math.imul(key ^ Math.imul(i + 1013, 0x27d4eb2f) ^ Math.imul(j + 7919, 0x165667b1) ^ Math.imul(n + 1, 0xc2b2ae35), 0x85ebca6b);
    h = Math.imul(h ^ (h >>> 13), 0x2c1b3c6d);
    return ((h ^ (h >>> 16)) >>> 0) / 2 ** 32;
  };
  return (x, y) => {
    let sum = 0, all = 0;
    for (let n = 0, fine = 1, weight = 1; n < layers; n++, fine *= 2, weight /= 2) {
      const u = x * fine, v = y * fine, i = Math.floor(u), j = Math.floor(v), a = smooth(u - i), b = smooth(v - j);
      const top = at(i, j, n) * (1 - a) + at(i + 1, j, n) * a, low = at(i, j + 1, n) * (1 - a) + at(i + 1, j + 1, n) * a;
      sum += weight * (top * (1 - b) + low * b);
      all += weight;
    }
    return sum / all;
  };
}

/** Each value as the share of all that are less. */
function shares(values) {
  const sorted = Float32Array.from(values).sort();
  return values.map((v) => {
    let lo = 0, hi = sorted.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (sorted[mid] < v) lo = mid + 1; else hi = mid; }
    return lo / sorted.length;
  });
}

/**
 * { cols, rows, high, damp, wood, steep, risk, wet, streams }: a number from 0
 * to 1 for each square but `wet`, which is 1 where a stream runs. `risk` is how
 * bad a part of the country is: whole regions are quiet, and others are not. A stream is
 * { line, wide }, from its spring to where it joins another or leaves the land.
 */
export function relief(seed, w, h) {
  const cols = w / CELL, rows = h / CELL, size = cols * rows, hills = noise(seed, 'hills', 4), folds = noise(seed, 'folds', 2), rain = noise(seed, 'rain', 3), growth = noise(seed, 'growth', 3), rough = noise(seed, 'rough', 2), trouble = noise(seed, 'trouble', 2);
  const lean = (hash(seed, 'lean') / 2 ** 32) * Math.PI * 2, height = new Float32Array(size), each = (f) => { for (let i = 0; i < size; i++) f(i, i % cols, Math.floor(i / cols)); };
  each((i, x, y) => {
    // It falls away to one side, so that the streams have somewhere to go.
    const fall = ((x / cols - 0.5) * Math.cos(lean) + (y / rows - 0.5) * Math.sin(lean)) * 0.5;
    height[i] = hills(x / 46, y / 46) + 0.5 * Math.abs(folds(x / 34, y / 34) - 0.5) + fall + 0.05 * rough(x / 3, y / 3);
  });
  const beside = (i, f) => {
    const x = i % cols, y = (i - x) / cols;
    for (let b = Math.max(0, y - 1); b <= Math.min(rows - 1, y + 1); b++) for (let a = Math.max(0, x - 1); a <= Math.min(cols - 1, x + 1); a++) if (a !== x || b !== y) f(b * cols + a);
  };
  // Water rises from the land's edges inward, so each square learns where it drains to.
  const down = new Int32Array(size).fill(-1), met = new Uint8Array(size), order = [], open = new Heap();
  each((i, x, y) => { if (x === 0 || y === 0 || x === cols - 1 || y === rows - 1) { met[i] = 1; open.push(i, height[i]); } });
  const level = height.slice();
  while (open.size > 0) {
    const i = open.pop();
    order.push(i);
    beside(i, (j) => { if (met[j]) return; met[j] = 1; down[j] = i; level[j] = Math.max(height[j], level[i] + 1e-4); open.push(j, level[j] + 0.02 * rough(j % cols, j / cols)); });
  }
  const flow = new Float32Array(size);
  for (let k = order.length - 1; k >= 0; k--) { const i = order[k]; flow[i] += 0.4 + 1.2 * rain((i % cols) / 50, Math.floor(i / cols) / 50); if (down[i] >= 0) flow[down[i]] += flow[i]; }

  const wet = new Uint8Array(size), fed = new Uint8Array(size), most = flow.reduce((a, b) => Math.max(a, b), 0);
  each((i) => { if (flow[i] >= SPRING) { wet[i] = 1; if (down[i] >= 0) fed[down[i]] = 1; } });
  const bend = noise(seed, 'bend', 1), point = (i) => { const x = i % cols, y = Math.floor(i / cols); return { x: (x + 0.5 + 0.7 * (bend(x / 2, y / 2) - 0.5)) * CELL, y: (y + 0.5 + 0.7 * (bend(x / 2 + 99, y / 2) - 0.5)) * CELL }; };
  const streams = [], seen = new Uint8Array(size);
  each((i) => {
    if (!wet[i] || fed[i]) return;
    const line = [];
    let sum = 0, j = i;
    for (; j >= 0 && !seen[j]; j = down[j]) { seen[j] = 1; line.push(point(j)); sum += flow[j]; }
    if (j >= 0) line.push(point(j));
    else { const q = line.at(-1); line.push({ x: q.x < CELL ? 0 : q.x > w - CELL ? w : q.x, y: q.y < CELL ? 0 : q.y > h - CELL ? h : q.y }); }
    if (line.length > 3) streams.push({ line: rounded(line), wide: WIDTH[0] + (WIDTH[1] - WIDTH[0]) * Math.sqrt(sum / line.length / most) });
  });
  const near = spread(wet, cols, 10), steep = new Float32Array(size), damp = new Float32Array(size), wood = new Float32Array(size), risk = new Float32Array(size);
  each((i, x, y) => {
    steep[i] = Math.hypot(height[Math.min(size - 1, i + 1)] - height[Math.max(0, i - 1)], height[Math.min(size - 1, i + cols)] - height[Math.max(0, i - cols)]);
    damp[i] = 0.5 * rain(x / 50, y / 50) + 0.5 * (1 - near[i] / 10) - 0.5 * height[i] + 0.3 * (level[i] - height[i] > 0.01);
    wood[i] = growth(x / 20, y / 20) + 0.15 * height[i];
    risk[i] = trouble(x / 75, y / 75);
  });
  return { cols, rows, high: shares(height), damp: shares(damp), wood: shares(wood), steep: shares(steep), risk: shares(risk), wet, streams };
}

/** How many squares each is from the nearest that is marked, up to `most`. */
export function spread(marked, cols, most) {
  const far = new Uint8Array(marked.length).fill(most);
  let edge = [];
  marked.forEach((m, i) => { if (m) { far[i] = 0; edge.push(i); } });
  for (let d = 1; d < most; d++) {
    const next = [], to = (j) => { if (j >= 0 && j < far.length && far[j] > d) { far[j] = d; next.push(j); } };
    for (const i of edge) { if (i % cols > 0) to(i - 1); if (i % cols < cols - 1) to(i + 1); to(i - cols); to(i + cols); }
    edge = next;
  }
  return far;
}

/** Rounds the corners off a line. Its ends stay. */
export function rounded(line) {
  for (let k = 0; k < 2; k++) line = [line[0], ...line.slice(1).flatMap((q, n) => { const p = line[n]; return [{ x: p.x * 0.75 + q.x * 0.25, y: p.y * 0.75 + q.y * 0.25 }, { x: p.x * 0.25 + q.x * 0.75, y: p.y * 0.25 + q.y * 0.75 }]; }), line.at(-1)];
  return line;
}
