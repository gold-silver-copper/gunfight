// What a blow does to the still matter: energy knocks voxels out, what is left
// strains them, and whatever loses its footing comes away as a loose body.

import { HOLDS, KNOCK, MAT, MATERIALS } from './materials.js';
import { CRACK, RES, VOX } from './voxels.js';
import { looseFrom } from './bodies.js';

/** Voxel offsets out to 12 voxels, nearest first. */
const NEAR = [];
for (let z = -12; z <= 12; z++) {
  for (let y = -12; y <= 12; y++) {
    for (let x = -12; x <= 12; x++) {
      const d = Math.hypot(x, y, z);
      if (d <= 12) NEAR.push([x, y, z, d]);
    }
  }
}
NEAR.sort((a, b) => a[3] - b[3] || a[2] - b[2] || a[1] - b[1] || a[0] - b[0]);

/** Strain is forgotten, oldest first, past this many strained voxels. */
const STRAINED = 60000;

/**
 * Leaves `energy` (J) in the matter at a point in metres. Voxels go nearest
 * first, each for its material's price. Returns what broke.
 */
export function strike(world, x, y, z, energy, push = [0, 0, 0], widest = 0.36) {
  const v = world.vox;
  const cx = Math.floor(x * RES), cy = Math.floor(y * RES), cz = Math.floor(z * RES) + v.ground;
  let left = energy, count = 0, main = 0, fuel = false, edge = widest;
  for (const [ox, oy, oz, d] of NEAR) {
    if (left < 1 || d * VOX > edge) break;
    const vx = cx + ox, vy = cy + oy, vz = cz + oz;
    const raw = v.raw(vx, vy, vz);
    if (raw === 0) continue;
    const m = raw & 127;
    // What was struck says how far to look: no further than it lets a blow go.
    if (edge === widest) edge = Math.min(widest, Math.max(d * VOX, MATERIALS[m].reach) + VOX);
    if (d * VOX > MATERIALS[m].reach && d > 1) continue;
    const key = vx + v.nx * (vy + v.ny * vz);
    const had = world.strain.get(key) || 0;
    const price = KNOCK[m] - had;
    if (left >= price) {
      left -= price;
      world.strain.delete(key);
      v.set(vx, vy, vz, 0);
      world.loosen(vx, vy, vz);
      count++;
      main = m;
      fuel ||= m === MAT.fuel;
    } else {
      world.strain.set(key, had + left);
      if (had + left > KNOCK[m] * 0.25 && !(raw & CRACK)) v.set(vx, vy, vz, m | CRACK);
      left = 0;
    }
  }
  if (world.strain.size > STRAINED) {
    for (const key of world.strain.keys()) {
      world.strain.delete(key);
      if (world.strain.size < STRAINED * 0.8) break;
    }
  }
  if (count > 0) {
    world.emit({ kind: 'broke', x, y, z, m: main, count, push, fuel });
  }
  return { count, left, m: main };
}

/** The bricks a blast at a place can reach into, nearest first. */
export function inReach(world, { x, y, z }, radius) {
  const v = world.vox, g = v.ground, cx = x * RES, cy = y * RES, cz = z * RES + g, r = radius * RES;
  const out = [];
  for (let bz = Math.max(g >> 3, Math.floor((cz - r) / 8)); bz <= Math.min(v.bz - 1, Math.floor((cz + r) / 8)); bz++) {
    for (let by = Math.max(0, Math.floor((cy - r) / 8)); by <= Math.min(v.by - 1, Math.floor((cy + r) / 8)); by++) {
      for (let bx = Math.max(0, Math.floor((cx - r) / 8)); bx <= Math.min(v.bx - 1, Math.floor((cx + r) / 8)); bx++) {
        const brick = v.brickAt(bx, by, bz), far = Math.hypot(bx * 8 + 4 - cx, by * 8 + 4 - cy, bz * 8 + 4 - cz);
        if (v.index[brick] !== 0 && far < r + 7) out.push([brick, far]);
      }
    }
  }
  return out.sort((a, b) => a[1] - b[1]).map(([brick]) => brick);
}

/**
 * A blast strikes the next `most` of its bricks: every voxel gets what reaches
 * its face there, thinning by the square of the way, and goes if that is more
 * than its material's price. What stands in front shelters what is behind it.
 */
export function burst(world, { x, y, z, todo }, energy, most) {
  const v = world.vox, g = v.ground;
  const cx = x * RES, cy = y * RES, cz = z * RES + g;
  const face = energy / (4 * Math.PI);
  const heard = new Map();
  for (const brick of todo.splice(0, most)) {
    const slot = v.index[brick];
    if (slot === 0) continue;
    const bx = brick % v.bx, by = Math.floor(brick / v.bx) % v.by, bz = Math.floor(brick / (v.bx * v.by));
    const mx = bx * 8 + 4 - cx, my = by * 8 + 4 - cy, mz = bz * 8 + 4 - cz, far = Math.max(1, Math.hypot(mx, my, mz));
    // The most any voxel here can get; matter it cannot mark is passed over.
    const best = (face / Math.max(4, (far - 7) ** 2)) * 1.28;
    if (far > 7 && slot < 0 && best < HOLDS[-slot] * 0.35) continue;
    const free = v.walk(x, y, z, mx / far, my / far, mz / far, far * VOX, () => true);
    if (free < (far - 9) * VOX) continue;
    let count = 0, main = 0, fuel = false, own = slot > 0 ? slot : 0;
    for (let i = 0; i < 512; i++) {
      const a = bx * 8 + (i & 7), b = by * 8 + ((i >> 3) & 7), c = bz * 8 + (i >> 6);
      const raw = own === 0 ? -slot : v.store[own * 512 + i];
      if (raw === 0 || (far > 7 && best < HOLDS[raw & 127] * 0.35)) continue;
      const d2 = Math.max(4, (a + 0.5 - cx) ** 2 + (b + 0.5 - cy) ** 2 + (c + 0.5 - cz) ** 2);
      const m = raw & 127, h = Math.imul((a >> 1) * 73856093 ^ (b >> 1) * 19349663 ^ (c >> 1) * 83492791, 1274126177);
      const got = (face / d2) * (0.72 + 0.56 * (((h ^ (h >>> 15)) & 255) / 255));
      if (got >= HOLDS[m]) {
        if (own === 0) own = v.slotFor(brick);
        v.store[own * 512 + i] = 0;
        count++;
        main = m;
        fuel ||= m === MAT.fuel;
      } else if (got > HOLDS[m] * 0.35 && !(raw & CRACK)) {
        if (own === 0) own = v.slotFor(brick);
        v.store[own * 512 + i] = m | CRACK;
      }
    }
    // The brick is told of once, not for every voxel in it.
    if (own > 0) v.touch(bx, by, bz, count);
    if (count === 0) continue;
    world.loosened.add(brick);
    // Told in lumps, so a wall coming down is a dozen sounds, not a thousand.
    const key = `${main},${bx >> 1},${by >> 1}`, e = heard.get(key);
    if (e) {
      e.count += count;
      e.fuel ||= fuel;
    }
    else heard.set(key, { kind: 'broke', x: (bx * 8 + 4) * VOX, y: (by * 8 + 4) * VOX, z: (bz * 8 + 4 - g) * VOX, m: main, count, fuel, push: [(mx / far) * 6, (my / far) * 6, 2] });
  }
  for (const e of [...heard.values()].sort((p, q) => q.count - p.count).slice(0, 8)) {
    world.emit(e);
    world.dust(e.x, e.y, e.m, e.count);
  }
}

/** Parts of bricks looked at in one step while asking what still stands. */
const LOOKS = 500;
/** A hanging piece followed through more parts than this counts as held. */
const LARGE = 6000;
/** For each way on, the 64 cells of a brick's face, and those of the next brick that they meet. */
const FACE = new Int16Array(384), MEETS = new Int16Array(384);
for (let s = 0, k = 0; s < 6; s++) {
  const step = 8 ** (s >> 1);
  for (let i = 0; i < 512; i++) {
    if (Math.floor(i / step) % 8 !== (s & 1 ? 0 : 7)) continue;
    FACE[k] = i;
    MEETS[k++] = s & 1 ? i + 7 * step : i - 7 * step;
  }
}
/** A brick's parts end with how many there are. */
const AIR = new Uint8Array(513), SOLID = new Uint8Array(513).fill(1);
const STACK = new Int16Array(512);

/** Which joined part of a brick each voxel is in, from 1; 0 is air. */
function partsOf(v, brick) {
  const slot = v.index[brick];
  if (slot <= 0) return slot === 0 ? AIR : SOLID;
  const out = new Uint8Array(513), m = v.store.subarray(slot * 512, slot * 512 + 512);
  let n = 0;
  for (let from = 0; from < 512; from++) {
    if (m[from] === 0 || out[from] !== 0) continue;
    if (n < 255) n++;
    let top = 1;
    STACK[0] = from;
    out[from] = n;
    while (top > 0) {
      const i = STACK[--top], x = i & 7, y = i & 56;
      if (x < 7 && m[i + 1] !== 0 && out[i + 1] === 0) { out[i + 1] = n; STACK[top++] = i + 1; }
      if (x > 0 && m[i - 1] !== 0 && out[i - 1] === 0) { out[i - 1] = n; STACK[top++] = i - 1; }
      if (y < 56 && m[i + 8] !== 0 && out[i + 8] === 0) { out[i + 8] = n; STACK[top++] = i + 8; }
      if (y > 0 && m[i - 8] !== 0 && out[i - 8] === 0) { out[i - 8] = n; STACK[top++] = i - 8; }
      if (i < 448 && m[i + 64] !== 0 && out[i + 64] === 0) { out[i + 64] = n; STACK[top++] = i + 64; }
      if (i > 63 && m[i - 64] !== 0 && out[i - 64] === 0) { out[i - 64] = n; STACK[top++] = i - 64; }
    }
  }
  out[512] = n;
  return out;
}

/**
 * Asks what still stands where matter was broken, and drops what does not. The
 * question is about whole bricks' joined parts, not voxels, and each is asked
 * once: `world.asking` keeps the answers between steps until a break is worked
 * through. A brick is remembered as it was first seen, so what breaks meanwhile
 * is left to the next question.
 */
export function collapse(world) {
  if (!world.asking) {
    if (world.loosened.size === 0 || world.falling.length > 0) return;
    world.asking = { bricks: [...world.loosened], parts: new Map(), seen: new Map(), search: 0, starts: [], stack: [], mine: [], loose: [] };
    world.loosened = new Set();
  }
  const v = world.vox, q = world.asking, layer = v.bx * v.by, footing = (v.ground >> 3) * layer;
  const parts = (brick) => {
    let p = q.parts.get(brick);
    if (!p) q.parts.set(brick, (p = partsOf(v, brick)));
    return p;
  };
  /** The brick on side `s` of another, or -1 off the grid. Down is last: a stack takes the last first. */
  const beside = (brick, s) => {
    const x = brick % v.bx, y = ((brick / v.bx) | 0) % v.by;
    switch (s) {
      case 0: return x + 1 < v.bx ? brick + 1 : -1;
      case 1: return x > 0 ? brick - 1 : -1;
      case 2: return y + 1 < v.by ? brick + v.bx : -1;
      case 3: return y > 0 ? brick - v.bx : -1;
      case 4: return brick + layer < v.index.length ? brick + layer : -1;
      default: return brick - layer;
    }
  };
  for (let looks = 0; looks < LOOKS; looks++) {
    if (q.stack.length === 0) {
      // Everything joined to the start has been seen and none of it is held.
      if (q.mine.length > 0) q.loose.push(q.mine);
      q.mine = [];
      if (q.starts.length === 0) {
        if (q.bricks.length === 0) return letFall(world, q);
        const brick = q.bricks.pop();
        for (let s = -1; s < 6; s++) {
          const b = s < 0 ? brick : beside(brick, s);
          if (b >= footing && v.index[b] !== 0) for (let n = parts(b)[512]; n > 0; n--) q.starts.push(b * 256 + n);
        }
        continue;
      }
      const start = q.starts.pop();
      if (q.seen.has(start)) continue;
      q.seen.set(start, ++q.search);
      q.stack.push(start);
    }
    const node = q.stack.pop(), brick = Math.floor(node / 256), part = node % 256, here = parts(brick);
    q.mine.push(node);
    let held = brick < footing || q.mine.length > LARGE;
    for (let s = 0; s < 6 && !held; s++) {
      const b = beside(brick, s);
      if (b < 0 || v.index[b] === 0) continue;
      const there = parts(b);
      let last = 0;
      for (let k = s * 64; k < s * 64 + 64; k++) {
        const n = there[MEETS[k]];
        if (n === 0 || n === last || here[FACE[k]] !== part) continue;
        last = n;
        const next = b * 256 + n, by = q.seen.get(next);
        if (by === undefined) {
          q.seen.set(next, q.search);
          q.stack.push(next);
        // Joined to what an earlier search found held.
        } else if (by !== q.search) held = true;
      }
    }
    if (held) {
      q.mine = [];
      q.stack = [];
    }
  }
}

/** Lets go of what a question found hanging. */
function letFall(world, q) {
  const v = world.vox;
  world.asking = null;
  for (const piece of q.loose) {
    const voxels = [];
    for (const node of piece) {
      const brick = Math.floor(node / 256), part = node % 256, p = q.parts.get(brick);
      const x = (brick % v.bx) * 8, y = (Math.floor(brick / v.bx) % v.by) * 8, z = Math.floor(brick / (v.bx * v.by)) * 8;
      for (let i = 0; i < 512; i++) if (p[i] === part) voxels.push([x + (i & 7), y + ((i >> 3) & 7), z + (i >> 6)]);
    }
    looseFrom(world, voxels);
  }
}
