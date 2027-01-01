// What became of a place nobody was left to mend. Harm comes in patches, and
// not evenly: whole at one end of a street, and at the other down to the floors.

import { Rng, hash } from '../core/rng.js';
import { Lay } from '../map/lay.js';
import { scatter } from '../map/sites.js';
import { GROUND } from '../sim/materials.js';
import { middle } from '../sim/things.js';
import { noise } from './relief.js';

/** From how much harm on walls are broken, and from how much there is hardly anything left, as shares of all there is. */
const TORN = 0.54, GONE = 0.63;
/** How wide a patch of it is (m), and how high a broken wall stands at most (bricks over the ground). */
const PATCH = 24, STANDS = 8;
/** For each way to go: what the ground turns to, and how many trees there are to a hundred square metres of it. */
const WAYS = { burnt: { ground: GROUND.ash, trees: 0 }, overgrown: { ground: GROUND.turf, trees: 3.5 } };
export const RUINS = Object.keys(WAYS);

/** How much harm came to each spot of a place, 0 to 1. */
export function harmOf(seed) {
  const at = noise(seed, 'harm', 2);
  return ({ x, y }) => at(x / PATCH, y / PATCH);
}

/** Lets a laid place go to ruin, before anything is put in it. */
export function ruin(world, seed, how) {
  const { vox } = world, harm = harmOf(seed), rng = new Rng(hash(seed, 'ruin')), floor = vox.ground / 8, { ground, trees } = WAYS[how];
  for (let b = 0; b < vox.by; b++) for (let a = 0; a < vox.bx; a++) {
    const h = harm({ x: a / 4, y: b / 4 });
    if (h < TORN) continue;
    // Higher where it is hardly torn, and ragged all over.
    const stands = h > GONE ? Math.floor(rng.next() * 1.6) : Math.round(((GONE - h) / (GONE - TORN)) * STANDS + rng.range(-1.5, 1.5));
    for (let z = floor + Math.max(0, stands); z < vox.bz; z++) { const i = vox.brickAt(a, b, z); if (vox.index[i] !== 0) vox.brick(i, 0, null); }
    for (const [u, v] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
      const i = a * 2 + u + world.gw * (b * 2 + v);
      world.roof[i] = 0;
      if (h > GONE - 0.03 + rng.next() * 0.06) world.ground[i] = ground;
    }
  }
  // What hung, stood or was kept where nothing is left is gone as well.
  const left = (q) => harm(q) < GONE, hangs = (q) => harm(q) < TORN;
  world.doors = world.doors.filter(hangs);
  world.lamps = world.lamps.filter(hangs);
  world.things = world.things.filter((t) => left(middle(t)));
  const kept = world.stores.filter((s) => left(s.place));
  for (const s of world.stores) if (!kept.includes(s)) world.items.drop(s);
  world.stores = kept;
  for (const [key, f] of world.fuel) if (!left(f)) world.fuel.delete(key);
  const L = new Lay(world.w, world.h);
  L.world = world;
  for (let k = Math.round((trees * world.w * world.h) / 100); k > 0; k--) {
    const q = { x: rng.range(2, world.w - 2), y: rng.range(2, world.h - 2) };
    if (harm(q) > GONE) scatter(L, rng, [q.x - 1.5, q.y - 1.5, q.x + 1.5, q.y + 1.5], 'tree', 1, 0.3);
  }
}
