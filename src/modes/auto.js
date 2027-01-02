// A mind at the player's keys: for soak tests, measurements and watching.

import { apart } from '../core/math.js';
import { giveMind } from '../sim/bots.js';
import { fighting } from '../sim/world.js';

export function adopt(s) {
  giveMind(s.world, s.me, 'operator', { posture: 'free' });
  s.me.mind.hurry = true;
}

/** Sends the player's mind on to where the session has it go, or the nearest foe, or to the way out when there is none. */
export function lead(s) {
  const me = s.me, w = s.world;
  if (!me.mind) adopt(s);
  if (me.mind.foe || w.steps % 30 !== 0) return;
  const [foe] = w.people.filter((p) => fighting(p) || (p.undead && p.state !== 'dead')).sort((a, b) => apart(a, me) - apart(b, me)), to = s.goal ?? foe ?? s.g.exit;
  if (to) Object.assign(me.mind, { posture: 'free', waitAt: 0, home: { x: to.x, y: to.y }, goal: { x: to.x, y: to.y } });
}
