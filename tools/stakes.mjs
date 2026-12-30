// Whether the order of the key buildings matters: the same districts, with the
// radio post taken first and taken last, by a player who cannot
// die and does not run dry:
//   node tools/stakes.mjs first|last [seeds] [seconds]
// Tells what each cost in blood, how many calls were answered, and how the last
// stand went.

import { QuickFight } from '../src/modes/quick.js';
import { adopt, lead } from '../src/modes/auto.js';
import { addRound, count } from '../src/sim/items.js';
import { feedOf, heldGun } from '../src/sim/weapon.js';

const [when = 'first', seeds = '1,2,3,4,5,6', seconds = '600'] = process.argv.slice(2);
const mean = (list) => (list.length === 0 ? 0 : list.reduce((a, b) => a + b, 0) / list.length), rows = [];
for (const seed of seeds.split(',').map(Number)) {
  const s = new QuickFight({ seed, weather: 'sun' }), { world: w, me } = s, far = (h) => Math.hypot(h.x - me.x, h.y - me.y);
  adopt(s);
  const place = (h) => (h.role === 'radio' ? (when === 'first' ? 0 : 2) : 1), order = (a, b) => place(a) - place(b) || far(a) - far(b);
  const row = { seed, blood: 0, stood: 0, calls: 0, theirs: 0, took: [], over: null, at: 0 };
  const load = feedOf(heldGun(me)).rounds.at(-1)[0];
  let worst = 0;
  for (let k = 0; k < seconds * 60 && s.over !== 'cleared'; k++) {
    Object.assign(me, { hp: 100, wounds: [], shock: 0, stamina: 1, state: 'up' });
    s.over = null;
    const gun = heldGun(me), feed = gun && feedOf(gun);
    if (feed && count(feed) < 5) addRound(feed, load, 20);
    lead(s, order);
    w.view = { x: me.x, y: me.y, hw: 16, hh: 10 };
    const began = performance.now();
    s.step();
    worst = Math.max(worst, performance.now() - began);
    row[s.stand ? 'stood' : 'blood'] += 100 - me.hp;
    for (const e of w.events) {
      if (e.kind === 'radio') row.calls++;
      if (e.kind === 'shot' && e.by !== me.id) row.theirs++;
    }
    const taken = s.g.holds.filter((r) => r.hold.taken).length;
    if (taken > row.took.length) row.took.push(Math.round(k / 60));
  }
  Object.assign(row, { over: s.over, at: Math.round(w.time), waves: s.stand?.sent ?? 0 });
  rows.push(row);
  console.log(`radio ${when}  seed ${seed}  ${row.over ?? 'not done'} at ${row.at} s  taken at ${row.took.join(', ') || 'none'}  blood ${row.blood.toFixed(0)}, in the stand ${row.stood.toFixed(0)}  calls ${row.calls}  shots ${row.theirs}  waves ${row.waves}  worst step ${worst.toFixed(1)} ms`);
}
const done = rows.filter((r) => r.over === 'cleared');
console.log(`RADIO ${when.toUpperCase()}  ${done.length} of ${rows.length} done  in ${mean(done.map((r) => r.at)).toFixed(0)} s  blood ${mean(rows.map((r) => r.blood)).toFixed(0)}  in the stand ${mean(done.map((r) => r.stood)).toFixed(0)}  calls ${mean(rows.map((r) => r.calls)).toFixed(1)}`);
