// Taking hold: of a body that cannot help itself, or of a loose piece of
// furniture. Both hands are on it, it has weight, and it comes along.

import { MAT } from './materials.js';
import { rearm } from './weapon.js';
import { apart, clamp } from '../core/math.js';
import { move } from './people.js';
import { STRONG } from './body.js';
import { LOW, RADIUS } from './nav.js';
import { RES, VOX } from './voxels.js';
import { slideDoors } from './doors.js';
import { letBe, shove, thingAt, thingById, weigh } from './things.js';

/** What anyone weighs with nothing on (kg). */
const BODY = 75;
/** How far ahead hands reach, how near to that a body must be, how far off it is held, and how far off it is lost (m). */
const AHEAD = 0.6, NEAR = 0.9, HELD = 0.55, LOST = 2.2;
/** A blow of so many hit points makes anyone let go. */
const HARD = 8;
/** What a body is held by, of its ragdoll's joints: the neck or a foot. */
const HOLDS = [1, 8, 10];

const helpless = (o) => o.state !== 'up' || o.surrendered;
/** The place a body is held by, or would be. */
const holdOf = (o, joint) => o.ragdoll?.at[joint] ?? [o.x, o.y, o.z + 0.5];

/** Heights (m) at which furniture is felt for: over its legs, and at its top. */
const FEELS = [0.39, 0.47, 0.73, 0.15];

/** The loose thing right ahead, if there is one that can be shifted. */
function thingBefore(world, p) {
  const c = Math.cos(p.face), s = Math.sin(p.face);
  let near = AHEAD + 0.35, t = null;
  for (const z of FEELS) {
    const h = world.vox.hit(p.x, p.y, p.z + z, c, s, 0, near);
    if (h) { near = h.t; t = thingAt(world, p.x + c * (h.t + 0.01), p.y + s * (h.t + 0.01)); }
  }
  if (!t || world.doorBetween(p.x, p.y, p.x + c * near, p.y + s * near) || world.people.some((q) => q !== p && q.grip?.thing === t.id)) return null;
  const kg = t.kg ?? weigh(world, t);
  return kg > 1 && kg < STRONG ? t : null;
}

/** What a person's hands would close on: { body, joint, kg } or { thing, kg }, or null. */
export function within(world, p) {
  if (p.state !== 'up') return null;
  const x = p.x + Math.cos(p.face) * AHEAD, y = p.y + Math.sin(p.face) * AHEAD;
  let best = null, far = NEAR;
  for (const o of world.people) {
    if (o === p || !helpless(o) || apart(o, p) > 2 || world.people.some((q) => q.grip?.body === o.id)) continue;
    for (const joint of o.ragdoll ? HOLDS : [0]) {
      const [a, b] = holdOf(o, joint), d = Math.hypot(a - x, b - y);
      if (d < far && world.clearLine(p.x, p.y, 0.9, a, b, 0.4)) { far = d; best = { body: o.id, joint, kg: BODY + o.load }; }
    }
  }
  if (best) return best;
  const t = thingBefore(world, p);
  return t && { thing: t.id, name: t.name, kg: t.kg };
}

export function take(world, p) {
  const got = within(world, p);
  if (!got) return;
  p.grip = { ...got, at: world.time };
  if (got.body !== undefined) return;
  const t = thingById(world, got.thing);
  // Weighed again: it may have been shot to pieces since. `x` and `y` are how far the hands are ahead of it (m).
  Object.assign(p.grip, { kg: weigh(world, t), x: 0, y: 0, yaw: p.face, from: { ...t } });
}

export function letGo(world, p) {
  if (!p.grip) return;
  const g = p.grip;
  p.grip = null;
  if (g.thing !== undefined) for (const box of [g.from, thingById(world, g.thing)]) if (box) letBe(world, box);
  // The gun comes back to hand by itself.
  if (p.state === 'up' && !p.task) rearm(world, p);
}

/** Whether someone with hold of a thing has room to go on a step along x or y. */
function roomFor(world, p, t, dx, dy) {
  const x = p.x + dx, y = p.y + dy, sx = Math.sign(dx), sy = Math.sign(dy), by = 4;
  for (const k of [-0.15, 0, 0.15]) {
    const a = x + sx * RADIUS + sy * k, b = y + sy * RADIUS + sx * k;
    const own = a * RES > t.x0 - by && a * RES < t.x1 + by && b * RES > t.y0 - by && b * RES < t.y1 + by;
    if (!own && world.nav.fineAt(a, b) >= LOW) return false;
  }
  if (world.people.some((o) => o !== p && o.state === 'up' && apart(o, { x, y }) < 0.42 && apart(o, { x, y }) < apart(o, p))) return false;
  const [a, b] = slideDoors(world, x, y, RADIUS, p);
  return (a - x) * sx + (b - y) * sy > -0.6 * Math.abs(dx + dy);
}

/** Moves a person and the thing they have hold of as one, along x and then y, as far as both have room. */
export function bring(world, p, dt) {
  const g = p.grip, t = thingById(world, g.thing);
  if (!t) return letGo(world, p);
  for (const [at, v] of [['x', 'vx'], ['y', 'vy']]) {
    const by = p[v] * dt, way = Math.sign(by);
    if (way === 0) continue;
    const along = at === 'x' ? [1, 0] : [0, 1];
    let goes = roomFor(world, p, t, along[0] * by, along[1] * by);
    // The thing goes by whole voxels, the hands on it a little before and after.
    if (goes && (g[at] + by) * way > VOX / 2) {
      goes = shove(world, t, along[0] * way, along[1] * way, p);
      if (goes) g[at] -= way * VOX;
    }
    if (!goes) { p[v] = 0; continue; }
    g[at] += by;
    p[at] += by;
  }
}

/** One step of having hold of something: whether it still is, and that it comes along. */
export function haul(world, p) {
  const g = p.grip;
  if (p.state !== 'up' || p.toppled > 0 || p.stagger > 0 || (p.struckAt > g.at && p.lastHit.damage > HARD)) return letGo(world, p);
  if (g.thing !== undefined) {
    const t = thingById(world, g.thing);
    if (!t) return letGo(world, p);
    if (p.speed > 0.1 && world.steps % 20 === 0) world.emit({ kind: 'shove', x: p.x, y: p.y, z: 0.1, by: p.id, m: t.m, db: 54 + 6 * Math.log10(1 + g.kg / 20) });
    return;
  }
  const o = world.person(g.body);
  if (!o || !helpless(o) || apart(o, p) > LOST) return letGo(world, p);
  const [x, y] = holdOf(o, g.joint), dx = x - p.x, dy = y - p.y, d = Math.hypot(dx, dy), k = Math.min(1, HELD / Math.max(1e-3, d));
  if (o.ragdoll) o.ragdoll.pull = [g.joint, p.x + dx * k, p.y + dy * k, p.z + 0.35];
  else if (k < 1) move(world, o, dx * (k - 1), dy * (k - 1));
  if (p.speed < 0.1 || world.steps % 12 !== 0) return;
  world.emit({ kind: 'shove', x: o.x, y: o.y, z: 0.1, by: p.id, m: MAT.cloth, db: 50 });
  // What still bleeds, or bled not long ago, leaves a smear, thinner and thinner.
  o.smeared = (o.smeared ?? 0) + 1;
  if (o.wounds.length === 0 || o.smeared > 40) return;
  world.stain(o.x, o.y, clamp(0.12 - o.smeared * 0.002, 0.04, 0.12), 'blood', { smear: Math.atan2(p.vy, p.vx) });
  world.trail(o);
}

/** What the grip key would do for a person now, in a word or two. */
export function grips(world, p) {
  if (p.grip) return 'LET GO';
  const got = p.task ? null : within(world, p);
  if (!got) return '';
  return got.name ? `SHOVE ${got.name.toUpperCase()}` : 'DRAG BODY';
}
