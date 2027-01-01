// Two bands of equal kit and number on one ground, one of them changed: is it
// any better for it? Each seed is fought twice, the sides changed over.
//   node tools/duel.mjs [what] [seeds] [light]
// `what` is what only the one band has: traits of `src/data/minds.js`, as
// key=value with commas between, or `squad=8` for how many go together.

import { Rng } from '../src/core/rng.js';
import { ARCHETYPES } from '../src/data/minds.js';
import { SKIES, addHostile, makeGround } from '../src/map/ground.js';
import { muster } from '../src/sim/squads.js';
import { sendAfter } from '../src/sim/bots.js';

const [what = 'drilled', seeds = '1,2,3,4,5,6,7,8', light = 'sun'] = process.argv.slice(2);
const gift = Object.fromEntries(what.split(',').map((q) => { const [k, v = 'true'] = q.split('='); return [k, v === 'true' ? true : Number.isNaN(Number(v)) ? v : Number(v)]; }));
const TEAMS = ['hostile', 'yellow'], EACH = 8, MOST = 150;
const KINDS = ['rifleman', 'rifleman', 'guard', 'smg_rusher', 'rifleman', 'breacher', 'guard', 'rifleman', 'marksman', 'rifleman', 'smg_rusher', 'heavy'];
const PLACES = [['market', 'home', 'office'], ['home', 'compound', 'home'], ['office', 'market', 'warehouse']];
let won = 0, lost = 0, even = 0;
const margins = [];
for (const seed of seeds.split(',').map(Number)) for (const changed of TEAMS) {
  const g = makeGround({ seed, names: PLACES[seed % PLACES.length], shape: 'row' }), { world: w } = g, rng = new Rng(seed);
  w.sky = { ...SKIES[light][1] };
  const sides = TEAMS.map((team, n) => {
    const x = n === 0 ? 6 : w.w - 6, of = [];
    for (let k = 0; k < EACH; k++) {
      const [a, b] = w.nav.near(x + rng.range(-4, 4), (w.h * (k + 0.5)) / EACH, 8) ?? [x, w.h / 2];
      const p = addHostile(w, new Rng(seed * 100 + k), { x: a, y: b, team, kind: KINDS[k] });
      p.mind.a = { ...ARCHETYPES[KINDS[k]], ...(team === changed ? gift : {}) };
      of.push(p);
    }
    const size = (team === changed && gift.squad) || 4;
    for (let k = 0; k < EACH; k += size) muster(w, of.slice(k, k + size), { reach: Infinity });
    return of;
  });
  w.holder = null;
  const up = (of) => of.filter((p) => p.state === 'up' && !p.surrendered).length;
  let k = 0;
  for (; k < MOST * 60 && sides.every((of) => up(of) > 0); k++) {
    // Each is told now and then roughly where the others are, so it comes to a fight.
    if (k % 900 === 0) sides.forEach((of, n) => { const o = sides[1 - n].find((p) => p.state === 'up'); for (const p of of) if (p.state === 'up' && !p.mind.foe && o) sendAfter(w, p, { id: null, x: o.x, y: o.y }, 6); });
    w.step();
  }
  const mine = sides[TEAMS.indexOf(changed)], theirs = sides[1 - TEAMS.indexOf(changed)], by = up(mine) - up(theirs);
  margins.push(by);
  if (by > 0) won++; else if (by < 0) lost++; else even++;
  console.log(`seed ${String(seed).padStart(2)} ${changed.padEnd(7)} ${String(up(mine)).padStart(2)} to ${String(up(theirs)).padStart(2)} after ${(k / 60).toFixed(0)} s, ${w.shots} shots`);
}
const n = margins.length, mean = margins.reduce((a, b) => a + b, 0) / n, sd = Math.sqrt(margins.reduce((a, b) => a + (b - mean) ** 2, 0) / Math.max(1, n - 1));
console.log(`DUEL ${what}, ${light}: won ${won}, lost ${lost}, even ${even}; left over the others ${mean.toFixed(2)} ± ${((1.96 * sd) / Math.sqrt(n)).toFixed(2)} of ${EACH}`);
