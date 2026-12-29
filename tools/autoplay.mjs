// A mind plays the player, for soak tests and measurements.

import { Days } from '../src/modes/days.js';
import { QuickFight } from '../src/modes/quick.js';
import { giveMind } from '../src/sim/bots.js';
import { fighting } from '../src/sim/world.js';

/** Sends the player's mind on: to the next foe, or to the way out. */
function lead(s, me) {
  const w = s.world, m = me.mind;
  if (m.foe || w.steps % 30 !== 0) return;
  const foes = w.people.filter(fighting).sort((a, b) => Math.hypot(a.x - me.x, a.y - me.y) - Math.hypot(b.x - me.x, b.y - me.y));
  const days = s.kind === 'days' ? s.j : null;
  const to = days?.met ? days.g.exit : foes[0];
  if (!to) return;
  m.posture = 'free';
  m.waitAt = 0;
  m.home = [to.x, to.y];
  m.goal = [to.x, to.y];
}

export function autoplay({ mode, seed, theme = null, day = 1, seconds = 60, column = false, watch = null }) {
  const made = performance.now();
  const s = mode === 'days' ? Days.start(seed, { practice: day, column }) : new QuickFight({ seed, theme });
  if (mode === 'days') s.j.begin();
  const makeMs = performance.now() - made;
  const me = s.me;
  giveMind(s.world, me, 'operator', { posture: 'free' });
  me.mind.hurry = true;
  const times = [], began = s.world.people.filter((p) => p.team === 'hostile').length;
  let theirs = 0, near = 0, worst = 0, worstWas = '', last = 0, stage = {}, finite = true, quiet = 0, longest = 0, shots = 0;
  const most = {};
  const probe = (name) => {
    const now = performance.now();
    stage[name] = now - last;
    if (!(most[name] >= stage[name])) most[name] = +stage[name].toFixed(2);
    last = now;
  };
  for (let k = 0; k < seconds * 60 && !s.over; k++) {
    lead(s, me);
    s.world.view = { x: me.x, y: me.y, hw: 16, hh: 10 };
    stage = {};
    s.world.probe = k > 60 ? probe : null;
    const t = (last = performance.now());
    s.step();
    const cost = performance.now() - t;
    times.push(cost);
    if (cost > worst && k > 60) {
      worst = cost;
      const [slowest] = Object.entries(stage).sort((a, b) => b[1] - a[1]);
      worstWas = `${slowest[0]} ${slowest[1].toFixed(1)} ms at ${k}: ${[...new Set(s.world.events.map((e) => e.kind))].join(' ')}`;
    }
    for (const e of s.world.events) {
      if (e.kind === 'shot' && e.by !== me.id) theirs++;
      if (e.kind === 'nearMiss' && e.person === me.id) near++;
    }
    if (s.world.shots > shots) { shots = s.world.shots; quiet = 0; } else longest = Math.max(longest, ++quiet / 60);
    if (k % 60 === 0 && !s.world.finite()) finite = false;
    watch?.(s, k);
    if (days(s)?.met && days(s).at() === 'out') days(s).leave();
  }
  const sorted = [...times].sort((a, b) => a - b), at = (q) => +(sorted[Math.floor(q * (sorted.length - 1))] ?? 0).toFixed(2);
  const w = s.world, foes = w.people.filter((p) => p.team === 'hostile');
  return {
    mode, seed, theme, day: mode === 'days' ? day : undefined, over: s.over, seconds: +(times.length / 60).toFixed(1), people: began, dead: foes.filter((p) => p.state === 'dead').length, gaveUp: foes.filter((p) => p.surrendered).length,
    hp: +me.hp.toFixed(1), shots: w.shots, theirs, near, worstWas, most, edits: w.vox.edits, finite, longestQuiet: +longest.toFixed(1), makeMs: Math.round(makeMs), stepMs: { median: at(0.5), p95: at(0.95), p99: at(0.99), worst: at(1) }, bricks: w.vox.used, digest: w.digest(),
  };
}

const days = (s) => (s.kind === 'days' ? s.j : null);
