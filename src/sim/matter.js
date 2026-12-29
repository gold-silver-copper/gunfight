// What a blow does to the still matter: energy knocks voxels out, what is left
// strains them, and whatever loses its footing comes away as a loose body.

import { KNOCK, MATERIALS } from './materials.js';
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
 * first, each for its material's price; `wide` stretches how far a material
 * lets a blow spread. Returns what broke.
 */
export function strike(world, x, y, z, energy, push = [0, 0, 0], widest = 0.36, wide = 1) {
  const v = world.vox;
  const cx = Math.floor(x * RES), cy = Math.floor(y * RES), cz = Math.floor(z * RES) + v.ground;
  let left = energy, count = 0, main = 0;
  const out = [];
  for (const [ox, oy, oz, d] of NEAR) {
    if (left < 1 || d * VOX > widest) break;
    const vx = cx + ox, vy = cy + oy, vz = cz + oz;
    const raw = v.raw(vx, vy, vz);
    if (raw === 0) continue;
    const m = raw & 127;
    if (d * VOX > MATERIALS[m].reach * wide && d > 1) continue;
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
    world.emit({ kind: 'broke', x, y, z, m: main, count, push });
    world.loosened.push(...out);
  }
  return { count, left, m: main };
}

/**
 * Spreads a blast's energy through the matter within `radius` metres of its
 * middle, along `rays` rays, so that what stands in front shelters what is
 * behind. Enough of them and a thin wall opens in one piece, not in holes.
 */
export function burst(world, x, y, z, energy, radius, rays) {
  const v = world.vox;
  const share = energy / rays;
  let broken = 0;
  for (let i = 0; i < rays; i++) {
    const h = 1 - (2 * (i + 0.5)) / rays;
    const a = i * 2.399963;
    const r = Math.sqrt(1 - h * h);
    const dx = r * Math.cos(a), dy = r * Math.sin(a), dz = h;
    const hit = v.hit(x, y, z, dx, dy, dz, radius);
    if (!hit) continue;
    const fade = 1 / (1 + (hit.t / (radius * 0.35)) ** 2);
    const ex = (hit.x + 0.5) * VOX, ey = (hit.y + 0.5) * VOX, ez = (hit.z + 0.5 - v.ground) * VOX;
    broken += strike(world, ex, ey, ez, share * fade, [dx * 6, dy * 6, dz * 6 + 2], 0.38, 3).count;
  }
  return broken;
}

/** Drops whatever this step's breaking left without footing. */
export function collapse(world) {
  if (world.loosened.length === 0) return;
  const seeds = world.loosened;
  world.loosened = [];
  const v = world.vox;
  const seen = new Set();
  let checks = 0;
  for (const [x, y, z] of seeds) {
    for (const [ox, oy, oz] of SIDES) {
      const a = x + ox, b = y + oy, c = z + oz;
      if (v.raw(a, b, c) === 0) continue;
      const key = a + v.nx * (b + v.ny * c);
      if (seen.has(key)) continue;
      if (++checks > 60) {
        world.loosened.push([x, y, z]);
        break;
      }
      const piece = follow(v, a, b, c, seen);
      if (piece) looseFrom(world, piece);
    }
  }
}

/**
 * The voxels joined to a start that nothing holds up, or null if held. The
 * way down is always tried first, so what stands is found standing at once and
 * only what has really come away is walked through whole.
 */
function follow(v, x, y, z, seen) {
  const { nx, ny } = v, layer = nx * ny;
  const start = x + nx * (y + ny * z);
  const mine = new Set([start]);
  const stack = [start];
  const list = [];
  while (stack.length > 0) {
    const at = stack.pop();
    const c = Math.floor(at / layer), rest = at - c * layer, b = Math.floor(rest / nx), a = rest - b * nx;
    if (c < v.ground || seen.has(-at)) return mark(mine, seen);
    if (mine.size > SMALL) return followBricks(v, x, y, z, seen, mine);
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
function followBricks(v, x, y, z, seen, mine) {
  const { bx, by, bz } = v, layer = bx * by, footing = v.ground >> 3;
  const first = (x >> 3) + bx * ((y >> 3) + by * (z >> 3));
  const got = new Set([first]), stack = [first], list = [];
  while (stack.length > 0) {
    const at = stack.pop();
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
