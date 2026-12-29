// A mind at the player's keys: for soak tests, measurements and watching.

import { giveMind } from '../sim/bots.js';
import { fighting } from '../sim/world.js';

export function adopt(s) {
  giveMind(s.world, s.me, 'operator', { posture: 'free' });
  s.me.mind.hurry = true;
}

/** Sends the player's mind on: to the next foe, or to the way out. */
export function lead(s) {
  const me = s.me, w = s.world, m = me.mind;
  if (!m) adopt(s);
  if (!me.mind || me.mind.foe || w.steps % 30 !== 0) return;
  const foes = w.people.filter(fighting).sort((a, b) => Math.hypot(a.x - me.x, a.y - me.y) - Math.hypot(b.x - me.x, b.y - me.y));
  const to = s.kind === 'days' && s.j.met ? s.g.exit : foes[0];
  if (!to) return;
  me.mind.posture = 'free';
  me.mind.waitAt = 0;
  me.mind.home = [to.x, to.y];
  me.mind.goal = [to.x, to.y];
}
