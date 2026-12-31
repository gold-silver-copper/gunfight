// One rule for every pair of ears: six decibels a doubling of distance, less
// what the matter between takes by its mass.

import { apart } from '../core/math.js';
import { MATERIALS } from './materials.js';
import { VOX } from './voxels.js';
import { nearestDoor } from './doors.js';
import { heard, heeds } from './bots.js';

/** The loss through what stands between two points (dB), stopping once mass exceeds `cap` kg/m2. */
export function wallLoss(world, ax, ay, az, bx, by, bz, cap = 4000) {
  const dx = bx - ax, dy = by - ay, dz = bz - az, l = Math.hypot(dx, dy, dz);
  if (l < 0.3) return 0;
  let kg = 0;
  world.vox.walk(ax, ay, az, dx / l, dy / l, dz / l, l, (m, a, b) => {
    const row = MATERIALS[m];
    kg += row.density * row.fill * (b - a);
    return kg > cap;
  });
  if (kg <= cap || cap >= 4000) {
    const leaf = nearestDoor(world, ax, ay, Math.min(1.9, Math.max(0.1, az)), dx / l, dy / l, 0, l);
    if (leaf) kg += MATERIALS[leaf.m].density * leaf.door.thick * 0.7;
  }
  return kg < VOX ? 0 : Math.max(0, 20 * Math.log10(500 * kg) - 47);
}

/** Quietest sound a pair of ears can make out in still air (dB). */
const STILL = 30;

/** The least that is heard over the weather where someone stands (dB). */
export const noise = (world, p) => STILL + (world.sky.rain > 0 ? (world.sky.indoors || world.roofed(p.x, p.y) ? 2.2 : 10) * world.sky.rain : 0);

const LEVEL = {
  struck: (e) => Math.min(112, 86 + 9 * Math.log10(Math.max(1, e.energy / 40))),
  broke: (e) => 72 + 8 * Math.log10(e.count) + (MATERIALS[e.m]?.breaks === 0 ? 10 : 0),
  handled: (e) => ({ bolt: 56, pin: 52, magIn: 50, magOut: 50, dry: 48, roundIn: 44, bandage: 44, selector: 38 })[e.what],
  nearMiss: (e) => (e.fast ? 98 : 76), ricochet: () => 86, died: () => 48, thud: (e) => Math.min(100, 62 + 9 * Math.log10(1 + e.mass)), cloth: () => 36,
  whoosh: () => 50, plate: () => 84, struckBody: () => 76, wounded: () => 0, down: () => 58, case: () => 40, settled: () => 0,
};

/** How loud an event is at one metre (dB), or 0 when silent. */
export const loudness = (e) => e.db ?? LEVEL[e.kind]?.(e) ?? 0;

/** What reaches a person's ears from an event: { e, level, loss, d, own }, or null if unheard. */
export function hears(world, p, e, db = loudness(e)) {
  if (db < STILL || e.x === undefined) return null;
  const d = Math.max(1, apart(e, p));
  const own = e.by === p.id && e.kind !== 'blast';
  if (own) return { e, level: Math.min(db, 118), loss: 0, d, own };
  const open = db - 20 * Math.log10(d) - 0.0028 * d - p.deaf * 30;
  // Cheap questions before the wall: no wall makes a sound louder.
  if (open <= STILL) return null;
  const floor = noise(world, p);
  const budget = open - floor;
  if (budget <= 0) return null;
  // Stop walking walls once enough mass is crossed to bury the sound below the floor.
  const cap = budget >= 79.1 ? 4000 : Math.min(4000, 10 ** ((budget + 47.01) / 20) / 500);
  const loss = wallLoss(world, p.x, p.y, 1.6, e.x, e.y, Math.max(0.2, e.z ?? 1), cap);
  const level = open - loss;
  return level > floor ? { e, level, loss, d, own } : null;
}

/** Takes this step's events to everyone who can hear them. */
export function hear(world) {
  world.sounds = [];
  const me = world.player;
  // A wall coming down is many small noises: only the loudest few are carried.
  const chips = [];
  const list = [];
  for (const e of world.events) {
    const db = loudness(e);
    if (db < STILL || e.x === undefined) continue;
    (e.kind === 'broke' || e.kind === 'struck' || e.kind === 'thud' || e.kind === 'ricochet' ? chips : list).push([e, db]);
  }
  chips.sort((a, b) => b[1] - a[1]).splice(5);
  for (const [e, db] of list.concat(chips)) {
    const far2 = 10 ** ((db - STILL) / 10);
    for (const p of world.people) {
      const player = p === me, mind = !!p.mind && p.state !== 'dead';
      if (!player && !mind) continue;
      if (e.by !== p.id && (e.x - p.x) ** 2 + (e.y - p.y) ** 2 >= far2) continue;
      if (!player && !heeds(world, p, e, db)) continue;
      const got = hears(world, p, e, db);
      if (!got) continue;
      if (player) world.sounds.push(got);
      if (mind && (!player || heeds(world, p, e, db))) heard(world, p, e, db);
    }
  }
}
