// One rule for every pair of ears: six decibels a doubling of distance, less
// what the matter between takes by its mass.

import { apart } from '../core/math.js';
import { MATERIALS } from './materials.js';
import { VOX } from './voxels.js';
import { nearestDoor } from './doors.js';
import { heard, heeds } from './bots.js';

/** The loss through what stands between two points (dB). */
export function wallLoss(world, ax, ay, az, bx, by, bz) {
  const dx = bx - ax, dy = by - ay, dz = bz - az, l = Math.hypot(dx, dy, dz);
  if (l < 0.3) return 0;
  let kg = 0;
  world.vox.walk(ax, ay, az, dx / l, dy / l, dz / l, l, (m, a, b) => {
    const row = MATERIALS[m];
    kg += row.density * row.fill * (b - a);
    return kg > 4000;
  });
  const leaf = nearestDoor(world, ax, ay, Math.min(1.9, Math.max(0.1, az)), dx / l, dy / l, 0, l);
  if (leaf) kg += MATERIALS[leaf.m].density * leaf.door.thick * 0.7;
  return kg < VOX ? 0 : Math.max(0, 20 * Math.log10(500 * kg) - 47);
}

/** The least that is heard over the weather where someone stands (dB). */
export const noise = (world, p) => 30 + (world.sky.indoors || world.roofed(p.x, p.y) ? 2.2 : 10) * world.sky.rain;

const LEVEL = {
  struck: (e) => Math.min(112, 86 + 9 * Math.log10(Math.max(1, e.energy / 40))),
  broke: (e) => 72 + 8 * Math.log10(e.count) + (MATERIALS[e.m]?.breaks === 0 ? 10 : 0),
  handled: (e) => ({ bolt: 56, pin: 52, magIn: 50, magOut: 50, dry: 48, roundIn: 44, bandage: 44, selector: 38 })[e.what],
  nearMiss: (e) => (e.fast ? 98 : 76), ricochet: () => 86, died: () => 48, thud: (e) => Math.min(100, 62 + 9 * Math.log10(1 + e.mass)), cloth: () => 36,
  whoosh: () => 50, plate: () => 84, struckBody: () => 76, wounded: () => 0, down: () => 58, case: () => 40, settled: () => 0,
};

/** Takes this step's events to everyone who can hear them. */
export function hear(world) {
  world.sounds = [];
  const me = world.player;
  // A wall coming down is many small noises: only the loudest few are carried.
  const chips = [];
  const list = [];
  for (const e of world.events) {
    const db = e.db ?? LEVEL[e.kind]?.(e) ?? 0;
    if (db < 30 || e.x === undefined) continue;
    (e.kind === 'broke' || e.kind === 'struck' || e.kind === 'thud' || e.kind === 'ricochet' ? chips : list).push([e, db]);
  }
  chips.sort((a, b) => b[1] - a[1]).splice(5);
  // Of those the bots need only the two loudest.
  const small = new Set(chips.slice(2).map(([e]) => e));
  for (const [e, db] of list.concat(chips)) {
    if (me) {
      const d = Math.max(1, apart(e, me));
      const plain = db - 20 * Math.log10(d) - 0.0028 * d;
      const own = e.by === me.id && e.kind !== 'blast';
      if (own || plain > 26) {
        const loss = own ? 0 : wallLoss(world, me.x, me.y, 1.6, e.x, e.y, Math.max(0.2, e.z ?? 1));
        const level = plain - loss - me.deaf * 30;
        if (own || level > noise(world, me)) world.sounds.push({ e, level: own ? Math.min(db, 118) : level, loss, d, own });
      }
    }
    if (small.has(e) || e.kind === 'case' || e.kind === 'cloth' || e.kind === 'plate' || e.kind === 'whoosh') continue;
    for (const p of world.people) {
      if (!p.mind || p.state === 'dead' || p.id === e.by) continue;
      const d = Math.max(1, apart(e, p));
      const plain = db - 20 * Math.log10(d) - 0.0028 * d;
      // The cheap questions first: what stands between is the dear one.
      if (plain < 32 || !heeds(world, p, e, db)) continue;
      const floor = noise(world, p) + 2;
      // Ears that ring hear as little as the player's do.
      if (plain - p.deaf * 30 < floor) continue;
      if (plain - wallLoss(world, p.x, p.y, 1.6, e.x, e.y, Math.max(0.2, e.z ?? 1)) - p.deaf * 30 < floor) continue;
      heard(world, p, e, db);
    }
  }
}
