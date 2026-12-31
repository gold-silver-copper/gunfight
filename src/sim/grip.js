// Taking hold: of a body that cannot help itself, or of a loose piece of
// furniture. Both hands are on it, it has weight, and it comes along.

import { MAT } from './materials.js';
import { rearm } from './weapon.js';
import { apart, clamp } from '../core/math.js';
import { move } from './people.js';

/** What anyone weighs with nothing on (kg). */
const BODY = 75;
/** How far ahead hands reach, how near to that a body must be, how far off it is held, and how far off it is lost (m). */
const AHEAD = 0.6, NEAR = 0.8, HELD = 0.55, LOST = 1.9;
/** A blow of so many hit points makes anyone let go. */
const HARD = 8;
/** What a body is held by, of its ragdoll's joints: neck, hands and feet. */
const HOLDS = [1, 4, 6, 8, 10];

const helpless = (o) => o.state !== 'up' || o.surrendered;
/** The place a body is held by, or would be. */
const holdOf = (o, joint) => o.ragdoll?.at[joint] ?? [o.x, o.y, o.z + 0.5];

/** What a person's hands would close on: { body, joint, kg }, or null. */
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
  return best;
}

export function take(world, p) {
  const got = within(world, p);
  if (got) p.grip = { ...got, at: world.time };
}

export function letGo(world, p) {
  if (!p.grip) return;
  p.grip = null;
  // The gun comes back to hand by itself.
  if (p.state === 'up' && !p.task) rearm(world, p);
}

/** One step of having hold of something: whether it still is, and that it comes along. */
export function haul(world, p) {
  const g = p.grip, o = world.person(g.body);
  if (p.state !== 'up' || p.toppled > 0 || p.stagger > 0 || (p.struckAt > g.at && p.lastHit.damage > HARD) || !o || !helpless(o) || apart(o, p) > LOST) return letGo(world, p);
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
  return !p.task && within(world, p) ? 'DRAG BODY' : '';
}
