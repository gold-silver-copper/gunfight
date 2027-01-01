// What becomes of people over time nobody plays out.

import { giveMind } from './bots.js';
import { die } from './health.js';
import { idle } from './people.js';
import { pose } from './pose.js';
import { DT } from './world.js';

export const able = (p) => p.state === 'up' && !p.surrendered;

/** Someone known to have fallen lies where they are, with what they had. */
export function bury(w, p) {
  p.state = 'down';
  die(w, p);
}

/** The post and old grudges remain, not the orders or the unfinished action. */
export function calm(w, p) {
  if (p.state === 'dead') return;
  Object.assign(p, { task: null, vault: null, lean: 0, stance: 'stand', crouch: p.state === 'down' ? 1.6 : 0,
    vx: 0, vy: 0, speed: 0, kick: 0, melee: 0, stagger: 0, toppled: 0, flinch: 0, suppressed: 0, deaf: 0, pulled: false, intent: idle() });
  if (p.mind) {
    const { kind, grudges } = p.mind;
    giveMind(w, p, kind, p.mind);
    p.mind.grudges = grudges;
  }
  pose(w, p);
}

/** So much time goes by at once, and finds everyone quiet again. */
export function elapse(w, seconds) {
  w.steps = Math.round(seconds / DT);
  w.time = w.steps * DT;
  w.smokes = w.smokes.filter((s) => w.time - s.born < s.life);
  for (const p of w.people) calm(w, p);
  for (const q of w.squads) Object.assign(q, { news: null, plan: 'calm' });
}
