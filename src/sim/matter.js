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

/** The six ways on, down last: a stack takes the last first. */
const SIDES = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
/** The voxels a loose piece is looked for among before bricks are used. */
const SMALL = 2500;
/** The bricks one hanging piece is followed through before it counts as held. */
const LARGE = 6000;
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
  const out = [];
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
      out.push([vx, vy, vz]);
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
    world.loosened.push(...out);
  }
  return { count, left, m: main };
}

/**
 * A blast: every voxel `from` to `radius` metres off (reckoned by bricks) gets what reaches its face there,
 * thinning by the square of the way, and goes if that is more than its
 * material's price. What stands in front shelters what is behind it.
 */
export function burst(world, x, y, z, energy, from, radius) {
  const v = world.vox, g = v.ground;
  const cx = x * RES, cy = y * RES, cz = z * RES + g, r = radius * RES;
  const face = energy / (4 * Math.PI);
  const heard = new Map();
  let broken = 0;
  for (let bz = Math.max(g >> 3, Math.floor((cz - r) / 8)); bz <= Math.min(v.bz - 1, Math.floor((cz + r) / 8)); bz++) {
    for (let by = Math.max(0, Math.floor((cy - r) / 8)); by <= Math.min(v.by - 1, Math.floor((cy + r) / 8)); by++) {
      for (let bx = Math.max(0, Math.floor((cx - r) / 8)); bx <= Math.min(v.bx - 1, Math.floor((cx + r) / 8)); bx++) {
        const slot = v.index[v.brickAt(bx, by, bz)];
        if (slot === 0) continue;
        const mx = bx * 8 + 4 - cx, my = by * 8 + 4 - cy, mz = bz * 8 + 4 - cz, far = Math.max(1, Math.hypot(mx, my, mz));
        if (far > r + 7 || far < from * RES || (from === 0 && far >= r)) continue;
        // The most any voxel here can get; matter it cannot mark is passed over.
        const most = (face / Math.max(4, (far - 7) ** 2)) * 1.28;
        if (far > 7 && slot < 0 && most < HOLDS[-slot] * 0.35) continue;
        const free = v.walk(x, y, z, mx / far, my / far, mz / far, far * VOX, () => true);
        if (free < (far - 9) * VOX) continue;
        let count = 0, main = 0, fuel = false, own = slot > 0 ? slot : 0;
        for (let i = 0; i < 512; i++) {
          const a = bx * 8 + (i & 7), b = by * 8 + ((i >> 3) & 7), c = bz * 8 + (i >> 6);
          const raw = own === 0 ? -slot : v.store[own * 512 + i];
          if (raw === 0 || (far > 7 && most < HOLDS[raw & 127] * 0.35)) continue;
          const d2 = Math.max(4, (a + 0.5 - cx) ** 2 + (b + 0.5 - cy) ** 2 + (c + 0.5 - cz) ** 2);
          const m = raw & 127, h = Math.imul((a >> 1) * 73856093 ^ (b >> 1) * 19349663 ^ (c >> 1) * 83492791, 1274126177);
          const got = (face / d2) * (0.72 + 0.56 * (((h ^ (h >>> 15)) & 255) / 255));
          if (got >= HOLDS[m]) {
            if (own === 0) own = v.slotFor(v.brickAt(bx, by, bz));
            v.store[own * 512 + i] = 0;
            world.loosened.push([a, b, c]);
            count++;
            main = m;
            fuel ||= m === MAT.fuel;
          } else if (got > HOLDS[m] * 0.35 && !(raw & CRACK)) {
            if (own === 0) own = v.slotFor(v.brickAt(bx, by, bz));
            v.store[own * 512 + i] = m | CRACK;
          }
        }
        // The brick is told of once, not for every voxel in it.
        if (own > 0) v.touch(bx, by, bz, count);
        if (count === 0) continue;
        broken += count;
        // Told in lumps, so a wall coming down is a dozen sounds, not a thousand.
        const key = `${main},${bx >> 1},${by >> 1}`, e = heard.get(key);
        if (e) {
          e.count += count;
          e.fuel ||= fuel;
        }
        else heard.set(key, { kind: 'broke', x: (bx * 8 + 4) * VOX, y: (by * 8 + 4) * VOX, z: (bz * 8 + 4 - g) * VOX, m: main, count, fuel, push: [(mx / far) * 6, (my / far) * 6, 2] });
      }
    }
  }
  for (const e of [...heard.values()].sort((p, q) => q.count - p.count).slice(0, 14)) world.emit(e);
  return broken;
}

/** Voxels looked at in one step while asking what still stands. */
const LOOKS = 5000;

/**
 * Drops whatever breaking left without footing. A big break is worked through
 * over several steps, and not while an earlier one is still letting go: what
 * hangs would only be found again.
 */
export function collapse(world) {
  const seeds = world.loosened;
  if (seeds.length === 0 || world.falling.length > 0) return;
  const v = world.vox;
  const seen = new Set();
  const spent = { looks: 0 };
  let done = 0;
  for (; done < seeds.length && spent.looks < LOOKS; done++) {
    const [x, y, z] = seeds[done];
    spent.looks++;
    for (const [ox, oy, oz] of SIDES) {
      const a = x + ox, b = y + oy, c = z + oz;
      if (v.raw(a, b, c) === 0 || seen.has(a + v.nx * (b + v.ny * c))) continue;
      const piece = follow(v, a, b, c, seen, spent);
      if (piece) looseFrom(world, piece);
    }
  }
  world.loosened = done < seeds.length ? seeds.slice(done) : [];
}

/**
 * The voxels joined to a start that nothing holds up, or null if held. The
 * way down is always tried first, so what stands is found standing at once and
 * only what has really come away is walked through whole.
 */
function follow(v, x, y, z, seen, spent) {
  const { nx, ny } = v, layer = nx * ny;
  const start = x + nx * (y + ny * z);
  const mine = new Set([start]);
  const stack = [start];
  const list = [];
  while (stack.length > 0) {
    const at = stack.pop();
    spent.looks++;
    const c = Math.floor(at / layer), rest = at - c * layer, b = Math.floor(rest / nx), a = rest - b * nx;
    if (c < v.ground || seen.has(-at)) return mark(mine, seen);
    if (mine.size > SMALL) return followBricks(v, x, y, z, seen, mine, spent);
    list.push([a, b, c]);
    for (let s = 0; s < 6; s++) {
      const p = a + SIDES[s][0], q = b + SIDES[s][1], r = c + SIDES[s][2];
      if (v.raw(p, q, r) === 0) continue;
      const key = p + nx * (q + ny * r);
      if (mine.has(key)) continue;
      mine.add(key);
      stack.push(key);
    }
  }
  for (const key of mine) seen.add(key);
  return list;
}

/** Notes what is held, so the next question that reaches it is answered. */
function mark(mine, seen) {
  for (const key of mine) { seen.add(key); seen.add(-key); }
  return null;
}

/** The same question for a big piece, brick by brick. */
function followBricks(v, x, y, z, seen, mine, spent) {
  const { bx, by, bz } = v, layer = bx * by, footing = v.ground >> 3;
  const first = (x >> 3) + bx * ((y >> 3) + by * (z >> 3));
  const got = new Set([first]), stack = [first], list = [];
  while (stack.length > 0) {
    const at = stack.pop();
    spent.looks += 40;
    const c = Math.floor(at / layer), rest = at - c * layer, b = [rest % bx, Math.floor(rest / bx), c];
    if (c < footing || list.length > LARGE) return mark(mine, seen);
    list.push(b);
    for (let s = 0; s < 6; s++) {
      const n = [b[0] + SIDES[s][0], b[1] + SIDES[s][1], c + SIDES[s][2]];
      if (n[0] < 0 || n[1] < 0 || n[2] < 0 || n[0] >= bx || n[1] >= by || n[2] >= bz) continue;
      const k = n[0] + bx * (n[1] + by * n[2]);
      if (got.has(k) || v.index[k] === 0 || !joined(v, b, n, s)) continue;
      got.add(k);
      stack.push(k);
    }
  }
  const out = [];
  for (const [p0, q0, r0] of list) {
    for (let i = 0; i < 512; i++) {
      const p = p0 * 8 + (i & 7), q = q0 * 8 + ((i >> 3) & 7), r = r0 * 8 + (i >> 6);
      if (v.raw(p, q, r) !== 0) {
        out.push([p, q, r]);
        seen.add(p + v.nx * (q + v.ny * r));
      }
    }
  }
  return out;
}

/** Whether matter in brick b touches matter in its neighbour n on side s. */
function joined(v, b, n, s) {
  const axis = s >> 1, up = (s & 1) === 0;
  for (let i = 0; i < 8; i++) {
    for (let j = 0; j < 8; j++) {
      const p = [0, 0, 0];
      p[axis] = up ? 7 : 0;
      p[(axis + 1) % 3] = i;
      p[(axis + 2) % 3] = j;
      const q = [...p];
      q[axis] = up ? 0 : 7;
      if (v.raw(b[0] * 8 + p[0], b[1] * 8 + p[1], b[2] * 8 + p[2]) !== 0
        && v.raw(n[0] * 8 + q[0], n[1] * 8 + q[1], n[2] * 8 + q[2]) !== 0) return true;
    }
  }
  return false;
}
