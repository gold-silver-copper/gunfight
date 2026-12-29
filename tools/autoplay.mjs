// A mind plays the player, for soak tests and measurements.

import { Days } from '../src/modes/days.js';
import { QuickFight } from '../src/modes/quick.js';
import { adopt, lead } from '../src/modes/auto.js';

export function autoplay({ mode, seed, theme = null, day = 1, seconds = 60, column = false, alone = false, watch = null }) {
  const made = performance.now();
  const s = mode === 'days' ? new Days(seed, { practice: day, column }) : new QuickFight({ seed, theme });
  if (mode === 'days') s.begin();
  const makeMs = performance.now() - made;
  const me = s.me;
  adopt(s);
  // The same people without anyone to tell them what to do.
  if (alone) s.world.squads = [];
  let pressed = 0, sides = 0;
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
    lead(s);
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
    if (k % 15 === 0) {
      // From how many quarters those who know of the player are upon them.
      const near = s.world.people.filter((p) => p.team === 'hostile' && p.state === 'up' && p.mind?.foe && Math.hypot(p.x - me.x, p.y - me.y) < 22 && s.world.time - p.mind.foe.at < 6);
      if (near.length > 1) { pressed++; sides += new Set(near.map((p) => Math.floor(((Math.atan2(p.y - me.y, p.x - me.x) + Math.PI) / Math.PI) * 2) % 4)).size; }
    }
    if (k % 60 === 0 && !s.world.finite()) finite = false;
    watch?.(s, k);
    if (s.met && s.at() === 'out') s.leave();
  }
  const sorted = [...times].sort((a, b) => a - b), at = (q) => +(sorted[Math.floor(q * (sorted.length - 1))] ?? 0).toFixed(2);
  const w = s.world, foes = w.people.filter((p) => p.team === 'hostile');
  return {
    mode, seed, theme, day: mode === 'days' ? day : undefined, over: s.over, seconds: +(times.length / 60).toFixed(1), people: began, dead: foes.filter((p) => p.state === 'dead').length, gaveUp: foes.filter((p) => p.surrendered).length,
    hp: +me.hp.toFixed(1), shots: w.shots, theirs, near, pressed: +(pressed / 4).toFixed(0), sides: +(sides / Math.max(1, pressed)).toFixed(2), worstWas, most, edits: w.vox.edits, finite, longestQuiet: +longest.toFixed(1), makeMs: Math.round(makeMs), stepMs: { median: at(0.5), p95: at(0.95), p99: at(0.99), worst: at(1) }, bricks: w.vox.used, digest: w.digest(),
  };
}
