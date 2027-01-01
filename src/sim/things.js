// Loose things: furniture and what else is not built in. Each is a box of the
// one voxel grid, noted where it was laid; whatever matter is in the box, with
// its holes and cracks, is the thing. It is shoved by whole voxels.

import { MATERIALS } from './materials.js';
import { RES, VOX } from './voxels.js';
import { put } from './items.js';
import { along } from './doors.js';
import { STRONG } from './body.js';

/** Half a person's width, and how deep a hole under its edge stops a thing (m). */
const WIDE = 0.22, HOLE = -0.15;
/** What weighs no more than this (kg) gives way to someone leaning on a door it stands behind. */
export const LEANS = 120;
/** How far the hardest kick sends the lightest thing (voxels). */
const BOOT = 6;
const KG = Float64Array.from({ length: 128 }, (_, m) => (MATERIALS[m] ? MATERIALS[m].density * MATERIALS[m].fill * VOX ** 3 : 0));

/** A thing keeps its number when others leave the ground. */
export const thingById = (world, id) => world.things.find((t) => t.id === id);

/** The middle of a thing on the ground (m). */
export const middle = (t) => ({ x: (t.x0 + t.x1) / 2 / RES, y: (t.y0 + t.y1) / 2 / RES });

/** The thing at a place on the ground (m), or null. */
export const thingAt = (world, x, y) => world.things.find((t) => x * RES >= t.x0 && x * RES < t.x1 && y * RES >= t.y0 && y * RES < t.y1) ?? null;

/** What there is of a thing now weighs so much (kg), most of it of one matter. */
export function weigh(world, t) {
  const by = new Float64Array(128);
  for (const m of world.vox.read(t.x0, t.y0, world.vox.ground, t.x1, t.y1, t.z1)) by[m & 127] += KG[m & 127];
  t.kg = by.reduce((a, b) => a + b, 0);
  t.m = by.indexOf(Math.max(...by));
  return t.kg;
}

/** Whether the strip of ground a thing would come onto is free of matter, holes, leaves and people. */
function free(world, t, [x0, y0, x1, y1], by) {
  const { vox: v, nav } = world, [a, b, c, d] = [x0 / RES, y0 / RES, x1 / RES, y1 / RES];
  if (x0 < v.x0 + 8 || y0 < v.y0 + 8 || x1 > v.x1 - 8 || y1 > v.y1 - 8 || v.any(x0, y0, v.ground, x1, y1, t.z1)) return false;
  for (const k of [0.05, 0.5, 0.95]) if (nav.levelAt(a + (c - a) * k, b + (d - b) * k) < HOLE) return false;
  const inside = (x, y, r) => x > a - r && x < c + r && y > b - r && y < d + r;
  for (const o of world.people) if (o !== by && (o.ragdoll ? o.parts.some((q) => inside(q.a[0], q.a[1], 0)) : inside(o.x, o.y, WIDE))) return false;
  for (const l of world.doors) {
    if (l.gone || Math.abs(l.x - (a + c) / 2) > 4 || Math.abs(l.y - (b + d) / 2) > 4) continue;
    for (let k = 0; k <= 10; k++) { const q = along(l, k / 10); if (inside(q.x, q.y, VOX)) return false; }
  }
  return true;
}

/**
 * Moves a thing along x or y by so many voxels, with all that is in it and on
 * it, if there is room. `by` is whoever has hold of it. Returns whether it went.
 */
export function shove(world, t, dx, dy, by = null) {
  const v = world.vox, g = v.ground;
  // What has come to lie on it goes with it.
  while (t.z1 < v.nz && v.any(t.x0, t.y0, t.z1, t.x1, t.y1, t.z1 + 1)) t.z1++;
  const strip = dx > 0 ? [t.x1, t.y0, t.x1 + dx, t.y1] : dx < 0 ? [t.x0 + dx, t.y0, t.x0, t.y1] : dy > 0 ? [t.x0, t.y1, t.x1, t.y1 + dy] : [t.x0, t.y0 + dy, t.x1, t.y0];
  if (!free(world, t, strip, by)) return false;
  const inside = (x, y) => x * RES >= t.x0 && x * RES < t.x1 && y * RES >= t.y0 && y * RES < t.y1, X = dx * VOX, Y = dy * VOX;
  for (const i of world.items.list.values()) {
    const { place } = i;
    if ((place?.at === 'fixture' || place?.at === 'floor') && inside(place.x, place.y)) put(i, { ...place, x: place.x + X, y: place.y + Y });
  }
  for (const f of world.fuel.values()) if (inside(f.x, f.y)) { f.x += X; f.y += Y; }
  // The strain in what is cracked goes along with it.
  const key = (x, y, z) => world.strainKey(x, y, z), strained = [];
  v.shift(t.x0, t.y0, g, t.x1, t.y1, t.z1, dx, dy, (x, y, z) => {
    const had = world.strain.get(key(x, y, z));
    if (had === undefined) return;
    world.strain.delete(key(x, y, z));
    strained.push([key(x + dx, y + dy, z), had]);
  });
  for (const [k, had] of strained) world.strain.set(k, had);
  t.x0 += dx; t.x1 += dx; t.y0 += dy; t.y1 += dy;
  t.moved = true;
  return true;
}

/** A kick sends a loose thing off along (c, s), the lighter the further. */
export function boot(world, t, c, s) {
  if (!t) return;
  const kg = weigh(world, t), level = Math.abs(c) > Math.abs(s), way = Math.sign(level ? c : s);
  for (let n = Math.round(BOOT * (1 - kg / STRONG)); n > 0; n--) if (shove(world, t, level ? n * way : 0, level ? 0 : n * way)) return;
}

/** Once a thing is let be, what leaned on it is asked whether it still stands. */
export function letBe(world, { x0, y0, x1, y1, z1 }) {
  const v = world.vox;
  for (let z = v.ground; z < z1; z += 8) for (let y = y0 - 1; y < y1 + 8; y += 8) for (let x = x0 - 1; x < x1 + 8; x += 8) world.loosen(x, y, z);
}
