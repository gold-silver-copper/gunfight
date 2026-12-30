// A mind at the player's keys: for soak tests, measurements and watching.

import { apart } from '../core/math.js';
import { giveMind } from '../sim/bots.js';
import { fighting } from '../sim/world.js';

export function adopt(s) {
  giveMind(s.world, s.me, 'operator', { posture: 'free' });
  s.me.mind.hurry = true;
}

/** Sends the player's mind on: to the next foe, the next hold, or the way out. */
export function lead(s) {
  const me = s.me, w = s.world, m = me.mind;
  if (!m) adopt(s);
  if (!me.mind || me.mind.foe || w.steps % 30 !== 0) return;
  const foes = w.people.filter(fighting).sort((a, b) => apart(a, me) - apart(b, me));
  const holds = s.g.holds?.filter((r) => !r.hold.taken).map((r) => r.hold).sort((a, b) => apart(a, me) - apart(b, me)) ?? [];
  // Through whoever is close, and on to the next hold.
  const to = s.met ? s.g.exit : holds[0] && !(foes[0] && apart(foes[0], me) < 14) ? holds[0] : foes[0];
  if (!to) return;
  me.mind.posture = 'free';
  me.mind.waitAt = 0;
  me.mind.home = [to.x, to.y];
  me.mind.goal = [to.x, to.y];
}
