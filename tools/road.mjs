// How hard each day of a journey is for a mind at the player's keys, who sets
// out on it fresh, with what the days before would likely have brought:
//   node tools/road.mjs 1,2,3 [whole]
// With `whole` it goes the road from its first day until it falls.

import { lead } from '../src/modes/auto.js';
import { Journey } from '../src/journey/run.js';
import { planRoad } from '../src/journey/road.js';
import { Rng, hash } from '../src/core/rng.js';
import { move } from '../src/sim/items.js';
import { issue } from '../src/sim/loadout.js';

const [seeds = '1,2,3,4,5,6', whole] = process.argv.slice(2), days = new Map(), ends = [];
/** What one is likely to have by then. */
const kitOf = (day) => (day < 6 ? null : 'rifleman');

function play(s) {
  const from = s.me.hp;
  let worst = 0;
  for (let k = 0; k < 360 * 60 && !s.over; k++) {
    lead(s);
    // They dress what bleeds and go by the way out as anyone would.
    const t = performance.now();
    s.step();
    worst = Math.max(worst, performance.now() - t);
    if (!s.met && s.g.case && Math.hypot(s.me.x - s.g.case.place.x, s.me.y - s.g.case.place.y) < 1.4) move(s.world, s.me, s.g.case, { at: 'any' });
    if (s.met && s.atExit && !s.over) s.leave();
  }
  return { over: s.over ?? 'late', clock: s.clock, hp: s.me.hp, from, worst, left: s.left };
}

for (const seed of seeds.split(',').map(Number)) {
  if (whole) {
    const s = new Journey({ seed });
    for (;;) { const r = play(s); if (r.over !== 'through') { ends.push(`${seed}: ${r.over} on day ${s.stop.day}, ${s.stop.title} (${s.stop.asks}), after ${r.clock.toFixed(0)} s, ${r.left} left`); break; } s.onward(); }
    continue;
  }
  planRoad(seed).forEach((stop, at) => {
    if (stop.camp) return;
    const s = new Journey({ seed, at }), kit = kitOf(stop.day);
    if (kit) { for (const i of s.world.items.ownedBy(s.me)) s.world.items.drop(i); Object.assign(s.me, { worn: {}, slots: [null, null, null], hands: null, held: null }); issue(s.world, s.me, kit, { rng: new Rng(hash(seed, stop.day)), boost: 0, band: 'armband.blue', marked: true }); }
    const key = `${String(stop.day).padStart(2)} ${stop.title}, ${stop.asks}`, q = days.get(key) ?? { n: 0, out: 0, late: 0, clock: 0, hp: 0, worst: 0 }, r = play(s), out = r.over === 'through' || r.over === 'won';
    q.n++; q.out += out; q.late += r.over === 'late'; q.clock += r.clock; q.hp += out ? r.hp : 0; q.worst = Math.max(q.worst, r.worst);
    days.set(key, q);
  });
}
for (const [key, q] of [...days].sort(([a], [b]) => (a < b ? -1 : 1))) console.log(`${key.padEnd(44)} out ${q.out} of ${q.n}${q.late ? `, ${q.late} not done in 6 minutes` : ''}, ${(q.clock / q.n).toFixed(0)} s, ${q.out ? `${(q.hp / q.out).toFixed(0)} hp left` : ''}  worst step ${q.worst.toFixed(0)} ms`);
console.log(ends.join('\n'));
