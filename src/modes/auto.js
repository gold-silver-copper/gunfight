// A mind at the player's keys: for soak tests, measurements and watching.

import { apart } from '../core/math.js';
import { giveMind } from '../sim/bots.js';
import { fighting } from '../sim/world.js';
import { inside } from './quick.js';

export function adopt(s) {
  giveMind(s.world, s.me, 'operator', { posture: 'free' });
  s.me.mind.hurry = true;
}

/** Sends the player's mind on: to the next foe, the next hold, or the way out. `first` puts the holds left in order; the nearest comes first without it. */
export function lead(s, first = (a, b) => apart(a, s.me) - apart(b, s.me)) {
  const me = s.me, w = s.world, m = me.mind;
  if (!m) adopt(s);
  if (!me.mind || me.mind.foe || w.steps % 30 !== 0) return;
  const foes = w.people.filter(fighting).sort((a, b) => apart(a, me) - apart(b, me));
  const holds = s.g.holds?.filter((r) => !r.hold.taken).map((r) => r.hold).sort(first) ?? [];
  if (s.stand) holds.unshift(s.stand.r.hold);
  // Through whoever is close, and on to the next hold.
  const next = holds[0] && !(foes[0] && apart(foes[0], me) < 14) ? holds[0] : foes[0], room = s.g.holds?.find((r) => r.hold === next && inside(r, me));
  // In a hold, whoever is left in it is looked for.
  const to = s.met ? s.g.exit : (room && foes.find((p) => inside(room, p))) ?? next;
  if (!to) return;
  me.mind.posture = 'free';
  me.mind.waitAt = 0;
  me.mind.home = [to.x, to.y];
  me.mind.goal = [to.x, to.y];
}
