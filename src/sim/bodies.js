// Loose matter: pieces of the world that fell away. Each is a small voxel grid
// with a place, a turn and a spin. Pieces fall, knock about, and once they lie
// still they become part of the still matter again.

import { G } from '../core/math.js';
import { MATERIALS } from './materials.js';
import { RES, VOX } from './voxels.js';

/** At most this many pieces move at once; the oldest are laid down. */
const LIVE = 64;
/** A piece is cut into parts no wider than this many voxels. */
const WIDEST = 26;
const SUB = 3;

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
    inertia: Math.max(1e-4, (mass * (size[0] ** 2 + size[1] ** 2 + size[2] ** 2)) / 18),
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

/** Moves every loose piece on by dt. */
export function pieces(world, dt) {
  const v = world.vox;
  for (let i = world.pieces.length - 1; i >= 0; i--) {
    const p = world.pieces[i];
    p.age += dt;
    const h = dt / SUB;
    let touched = false;
    for (let s = 0; s < SUB; s++) {
      p.vz -= G * h;
      p.x += p.vx * h;
      p.y += p.vy * h;
      p.z += p.vz * h;
      p.q = spin(p.q, p.w, h);
      for (const c of p.contacts) {
        const r = rotate(p.q, c);
        const x = p.x + r[0], y = p.y + r[1], z = p.z + r[2];
        if (v.at(x, y, z) === 0) continue;
        touched = true;
        push(world, p, r, x, y, z);
      }
    }
    // Falling on someone hurts by its momentum.
    const fast = Math.hypot(p.vx, p.vy, p.vz);
    if (fast > 2 && p.mass > 4 && p.struck < 6) crush(world, p, fast);
    if (touched) {
      p.vx *= 0.97; p.vy *= 0.97;
      for (let k = 0; k < 3; k++) p.w[k] *= 0.94;
    }
    const slow = fast < 0.25 && Math.hypot(...p.w) < 0.6;
    p.still = touched && slow ? p.still + dt : 0;
    if (p.still > 0.35 || p.age > 8) {
      world.pieces.splice(i, 1);
      settle(world, p);
    }
  }
}

/** Pushes one touching point out of the matter, with friction. */
function push(world, p, r, x, y, z) {
  const v = world.vox;
  let nx = 0, ny = 0, nz = 0;
  const e = VOX * 1.5;
  if (v.at(x + e, y, z) === 0) nx += 1;
  if (v.at(x - e, y, z) === 0) nx -= 1;
  if (v.at(x, y + e, z) === 0) ny += 1;
  if (v.at(x, y - e, z) === 0) ny -= 1;
  if (v.at(x, y, z + e) === 0) nz += 1;
  if (v.at(x, y, z - e) === 0) nz -= 1;
  const l = Math.hypot(nx, ny, nz);
  if (l === 0) nz = 1;
  else { nx /= l; ny /= l; nz /= l; }
  const w = p.w;
  const cvx = p.vx + w[1] * r[2] - w[2] * r[1];
  const cvy = p.vy + w[2] * r[0] - w[0] * r[2];
  const cvz = p.vz + w[0] * r[1] - w[1] * r[0];
  const vn = cvx * nx + cvy * ny + cvz * nz;
  p.x += nx * VOX * 0.25;
  p.y += ny * VOX * 0.25;
  p.z += nz * VOX * 0.25;
  if (vn >= 0) return;
  const rn = [r[1] * nz - r[2] * ny, r[2] * nx - r[0] * nz, r[0] * ny - r[1] * nx];
  const k = 1 / p.mass + (rn[0] ** 2 + rn[1] ** 2 + rn[2] ** 2) / p.inertia;
  const j = (-(1 + (vn < -1 ? 0.2 : 0)) * vn) / k;
  let tx = cvx - vn * nx, ty = cvy - vn * ny, tz = cvz - vn * nz;
  const tl = Math.hypot(tx, ty, tz) || 1;
  const f = Math.min(0.6 * j, (tl / k) * 0.8) / tl;
  const jx = nx * j - tx * f, jy = ny * j - ty * f, jz = nz * j - tz * f;
  p.vx += jx / p.mass; p.vy += jy / p.mass; p.vz += jz / p.mass;
  w[0] += (r[1] * jz - r[2] * jy) / p.inertia;
  w[1] += (r[2] * jx - r[0] * jz) / p.inertia;
  w[2] += (r[0] * jy - r[1] * jx) / p.inertia;
  if (vn < -1.5 && p.struck < 12) {
    p.struck++;
    world.emit({ kind: 'thud', x, y, z, m: p.cells[0][3] & 127, mass: p.mass, speed: -vn });
  }
}

function crush(world, p, speed) {
  for (const who of world.people) {
    if (who.state === 'dead' || p.z > who.z + 1.8 || p.z < who.z) continue;
    const reach = Math.max(p.size[0], p.size[1]) / 2 + 0.2;
    if (Math.hypot(who.x - p.x, who.y - p.y) > reach) continue;
    p.struck = 99;
    world.hurt(who, { damage: Math.min(70, (p.mass * speed) / 6), part: 'head', x: p.x, y: p.y, z: p.z, cause: 'falling debris', bleed: 0.3 });
  }
}

/** Lays a piece down: its cells become still matter where they lie. */
export function settle(world, p) {
  const v = world.vox;
  let laid = 0;
  for (const c of p.cells) {
    // Broken things pack down: a third of a light piece is lost as dust.
    const r = rotate(p.q, [c[0] * VOX, c[1] * VOX, c[2] * VOX]);
    const x = Math.floor((p.x + r[0]) * RES), y = Math.floor((p.y + r[1]) * RES);
    const z = Math.floor((p.z + r[2]) * RES) + v.ground;
    if (z < v.ground || v.raw(x, y, z) !== 0) continue;
    v.set(x, y, z, c[3]);
    laid++;
  }
  world.emit({ kind: 'settled', x: p.x, y: p.y, z: p.z, m: p.cells[0][3] & 127, count: laid });
}
