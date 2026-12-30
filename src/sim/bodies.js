// Loose matter: pieces of the world that fell away. Each is a small voxel grid
// with a place, a turn and a spin. Pieces fall, knock about, and once they lie
// still they become part of the still matter again.

import { G, apart } from '../core/math.js';
import { MATERIALS } from './materials.js';
import { hurt } from './health.js';
import { RES, VOX } from './voxels.js';

/** At most this many pieces move at once; the oldest are laid down. */
const LIVE = 64;
/** A piece is cut into parts no wider than this many voxels. */
const WIDEST = 26;

/** A piece no bigger than this stays whole: a chair falls as a chair. */
const WHOLE = 9000;
/** Voxels turned into falling pieces in one step; the rest hang a moment. */
const A_STEP = 2500;

/** Lifts voxels out of the still matter, to fall as one or more pieces. */
export function looseFrom(world, voxels) {
  if (voxels.length <= WHOLE) {
    world.falling.push(voxels);
    return;
  }
  // Big things come apart along ragged lines, not on a grid.
  const parts = new Map(), salt = world.rng.int(0, 1e6);
  const rough = (x, y, z) => {
    const h = Math.imul((x >> 2) * 73856093 ^ (y >> 2) * 19349663 ^ (z >> 2) * 83492791 ^ salt, 1274126177);
    return ((h ^ (h >>> 15)) & 15) - 8;
  };
  for (const p of voxels) {
    const j = rough(p[0], p[1], p[2]);
    const key = Math.floor((p[0] + j) / WIDEST) + 512 * (Math.floor((p[1] - j) / WIDEST) + 512 * Math.floor((p[2] + j) / WIDEST));
    let part = parts.get(key);
    if (!part) parts.set(key, (part = []));
    part.push(p);
  }
  // From the bottom up, so it is seen to give way.
  world.falling.push(...[...parts.values()].sort((m, n) => m[0][2] - n[0][2]));
}

/** Lets go of what has been found hanging, a few thousand voxels a step. */
export function letGo(world) {
  const v = world.vox;
  let done = 0;
  while (world.falling.length > 0 && done < A_STEP) {
    const part = [];
    for (const [x, y, z] of world.falling.shift()) {
      const m = v.raw(x, y, z);
      if (m === 0) continue;
      part.push([x, y, z, m]);
      v.set(x, y, z, 0);
    }
    done += part.length;
    if (part.length === 0) continue;
    // A few crumbs are dust, not a body.
    if (part.length < 6) {
      const [x, y, z, m] = part[0];
      world.emit({ kind: 'crumbs', x: x * VOX, y: y * VOX, z: (z - v.ground) * VOX, m: m & 127, count: part.length });
    } else addPiece(world, part);
  }
  while (world.pieces.length > LIVE) settle(world, world.pieces.shift());
}

function addPiece(world, part) {
  let lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  let mass = 0;
  const c = [0, 0, 0];
  for (const p of part) {
    const row = MATERIALS[p[3] & 127];
    const kg = row.density * row.fill * VOX ** 3;
    mass += kg;
    for (let i = 0; i < 3; i++) {
      lo[i] = Math.min(lo[i], p[i]);
      hi[i] = Math.max(hi[i], p[i]);
      c[i] += (p[i] + 0.5) * kg;
    }
  }
  const mid = c.map((s) => s / mass);
  const cells = part.map((p) => [p[0] + 0.5 - mid[0], p[1] + 0.5 - mid[1], p[2] + 0.5 - mid[2], p[3]]);
  const size = hi.map((h, i) => (h - lo[i] + 1) * VOX);
  const rng = world.rng;
  const piece = {
    id: world.nextId++,
    x: mid[0] * VOX, y: mid[1] * VOX, z: (mid[2] - world.vox.ground) * VOX,
    vx: rng.range(-0.3, 0.3), vy: rng.range(-0.3, 0.3), vz: 0,
    q: [0, 0, 0, 1], w: [rng.range(-0.6, 0.6), rng.range(-0.6, 0.6), rng.range(-0.2, 0.2)],
    mass, cells, size,
    contacts: outer(cells), still: 0, age: 0, boxes: null, version: 0, struck: 0,
  };
  blow(world, piece);
  world.pieces.push(piece);
  return piece;
}

/** What a blast of a moment ago does to something loose: away and up. */
export function blow(world, p) {
  const b = world.gust;
  if (!b || world.time > b.until) return;
  const dx = p.x - b.x, dy = p.y - b.y, d = Math.max(0.4, Math.hypot(dx, dy));
  const v = (9 * b.size * Math.max(0, 1 - d / (5 * b.size))) / (1 + p.mass / 30);
  if (v < 0.2) return;
  p.vx += (dx / d) * v;
  p.vy += (dy / d) * v;
  p.vz += v * 0.45;
  p.still = 0;
  for (let k = 0; k < 3; k++) p.w[k] += world.rng.range(-1, 1) * v;
}

/** A spread of outermost cells, the points a piece touches the world with. */
function outer(cells) {
  const picks = new Map();
  for (let i = 0; i < 26; i++) {
    const h = 1 - (2 * (i + 0.5)) / 26, a = i * 2.399963, r = Math.sqrt(1 - h * h);
    const d = [r * Math.cos(a), r * Math.sin(a), h];
    let best = -Infinity, at = 0;
    for (let k = 0; k < cells.length; k++) {
      const s = cells[k][0] * d[0] + cells[k][1] * d[1] + cells[k][2] * d[2];
      if (s > best) { best = s; at = k; }
    }
    picks.set(at, cells[at]);
  }
  return [...picks.values()].map((c) => [c[0] * VOX, c[1] * VOX, c[2] * VOX]);
}

/** Runs of like cells along x, so a piece is drawn with fewer boxes. */
export function boxes(cells) {
  // Ordered by one number each, which is far quicker than comparing cells.
  let x0 = Infinity, y0 = Infinity, z0 = Infinity;
  for (const c of cells) { x0 = Math.min(x0, c[0]); y0 = Math.min(y0, c[1]); z0 = Math.min(z0, c[2]); }
  const order = new Float64Array(cells.length);
  for (let i = 0; i < cells.length; i++) {
    const c = cells[i];
    order[i] = ((Math.round(c[2] - z0) * 1024 + Math.round(c[1] - y0)) * 1024 + Math.round(c[0] - x0)) * 65536 + i;
  }
  order.sort();
  const out = [];
  let run = null;
  for (const key of order) {
    const c = cells[key % 65536];
    if (run && run.y === c[1] && run.z === c[2] && run.m === c[3] && Math.abs(c[0] - run.x1 - 1) < 1e-3) run.x1 = c[0];
    else out.push((run = { x0: c[0], x1: c[0], y: c[1], z: c[2], m: c[3] }));
  }
  return out.map((r) => ({
    x: ((r.x0 + r.x1) / 2) * VOX, y: r.y * VOX, z: r.z * VOX,
    sx: (r.x1 - r.x0 + 1) * VOX, sy: VOX, sz: VOX, m: r.m,
  }));
}

export function rotate(q, p) {
  const [x, y, z, w] = q;
  const tx = 2 * (y * p[2] - z * p[1]), ty = 2 * (z * p[0] - x * p[2]), tz = 2 * (x * p[1] - y * p[0]);
  return [p[0] + w * tx + y * tz - z * ty, p[1] + w * ty + z * tx - x * tz, p[2] + w * tz + x * ty - y * tx];
}

function spin(q, w, dt) {
  const [x, y, z, s] = q;
  const h = dt / 2;
  const n = [
    x + h * (w[0] * s + w[1] * z - w[2] * y), y + h * (w[1] * s + w[2] * x - w[0] * z),
    z + h * (w[2] * s + w[0] * y - w[1] * x), s - h * (w[0] * x + w[1] * y + w[2] * z),
  ];
  const l = Math.hypot(...n);
  return n.map((c) => c / l);
}

/** Moves every loose piece on by dt: it flies, bounces, tips flat and lies. */
export function pieces(world, dt) {
  for (let i = world.pieces.length - 1; i >= 0; i--) {
    const p = world.pieces[i];
    p.age += dt;
    p.vz -= G * dt;
    const ahead = Math.hypot(p.vx, p.vy);
    if (ahead > 0.3 && world.vox.at(p.x + (p.vx / ahead) * 0.12 + p.vx * dt, p.y + (p.vy / ahead) * 0.12 + p.vy * dt, Math.max(0.1, p.z)) !== 0) {
      p.vx *= -0.25;
      p.vy *= -0.25;
    }
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.z += p.vz * dt;
    p.q = spin(p.q, p.w, dt);
    let low = 0;
    for (const c of p.contacts) low = Math.min(low, rotate(p.q, c)[2]);
    const floor = under(world, p);
    const speed = Math.hypot(p.vx, p.vy, p.vz);
    if (speed > 2 && p.mass > 4 && p.struck < 6) crush(world, p, speed);
    const lands = p.z + low - VOX / 2 <= floor;
    if (lands) {
      p.z = floor - low + VOX / 2;
      if (p.vz < -1.4) {
        if (p.struck === 0) world.dust(p.x, p.y, p.cells[0][3] & 127, p.cells.length);
        if (p.struck++ < 3) world.emit({ kind: 'thud', x: p.x, y: p.y, z: floor, m: p.cells[0][3] & 127, mass: p.mass, speed: -p.vz });
        p.vz *= -0.22;
      } else p.vz = 0;
      const rub = Math.exp(-9 * dt);
      p.vx *= rub;
      p.vy *= rub;
      const off = flatten(p, dt);
      if (off < 0.05 && Math.hypot(p.vx, p.vy) < 0.15 && p.vz === 0) p.still += dt;
    }
    if (p.still > 0.08 || p.age > 5) {
      world.pieces.splice(i, 1);
      settle(world, p);
    }
  }
}

/** Turns a landed piece toward its nearest flat side; returns how far off it is. */
function flatten(p, dt) {
  let best = null, up = 0;
  for (const axis of [[1, 0, 0], [0, 1, 0], [0, 0, 1]]) {
    const a = rotate(p.q, axis);
    if (Math.abs(a[2]) > Math.abs(up)) { up = a[2]; best = a; }
  }
  const s = Math.sign(up) || 1, k = 11 * s;
  // The turn that carries that side's normal to upright, eased into.
  const ease = 1 - Math.exp(-14 * dt);
  p.w[0] += (best[1] * k - p.w[0]) * ease;
  p.w[1] += (-best[0] * k - p.w[1]) * ease;
  p.w[2] *= Math.exp(-7 * dt);
  return Math.hypot(best[0], best[1]);
}

/** The height of what lies under a piece's middle (m). */
function under(world, p) {
  const v = world.vox, x = Math.floor(p.x * RES), y = Math.floor(p.y * RES);
  for (let z = Math.min(v.nz - 1, Math.floor(p.z * RES) + v.ground); z >= 0; z--) if (v.raw(x, y, z) !== 0) return (z + 1 - v.ground) * VOX;
  return 0;
}

function crush(world, p, speed) {
  for (const who of world.people) {
    if (who.state === 'dead' || p.z > who.z + 1.8 || p.z < who.z) continue;
    const reach = Math.max(p.size[0], p.size[1]) / 2 + 0.2;
    if (apart(who, p) > reach) continue;
    p.struck = 99;
    hurt(world, who, { damage: Math.min(70, (p.mass * speed) / 6), part: 'head', x: p.x, y: p.y, z: p.z, cause: 'falling debris', bleed: 0.3 });
  }
}

/** How much of a heap is kept (m): rubble is walked over, never climbed. */
const HEAP = 0.24;

/** Lays a piece down as low rubble, just where and how it came to lie. */
export function settle(world, p) {
  const v = world.vox;
  const at = p.cells.map((c) => [rotate(p.q, [c[0] * VOX, c[1] * VOX, c[2] * VOX]), c[3]]);
  let low = Infinity;
  for (const [r] of at) low = Math.min(low, r[2]);
  const base = under(world, p);
  let laid = 0;
  for (const [r, m] of at) {
    const h = r[2] - low;
    if (h > HEAP) continue;
    const x = Math.floor((p.x + r[0]) * RES), y = Math.floor((p.y + r[1]) * RES), z = Math.floor((base + h) * RES + 0.25) + v.ground;
    if (z < v.ground || v.raw(x, y, z) !== 0) continue;
    v.set(x, y, z, m);
    laid++;
  }
  if (p.struck === 0) world.dust(p.x, p.y, p.cells[0][3] & 127, p.cells.length);
  world.emit({ kind: 'settled', x: p.x, y: p.y, z: p.z, m: p.cells[0][3] & 127, count: laid });
}
