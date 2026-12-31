// What a fight costs, on many districts, with a player who is healed before
// every step, does not run dry, and is moved by the mind that plays in the tests.
//   node tools/stakes.mjs fight [seeds]   the first two minutes in the streets
//   node tools/stakes.mjs war [seeds]     two minutes once the other band is there, and the same without it
// `hurt` is an estimate: when 100 points of damage would have been taken by
// someone never treated. Runs that never came to it are counted, not averaged.
// It says how one build compares with another, and nothing of how people fare.

import { QuickFight } from '../src/modes/quick.js';
import { adopt, lead } from '../src/modes/auto.js';
import { addRound, count, hold } from '../src/sim/items.js';
import { feedOf, heldGun, spareFeed } from '../src/sim/weapon.js';
import { fighting } from '../src/sim/world.js';

const [what = 'fight', seeds = '1,2,3,4,5,6,7,8'] = process.argv.slice(2), numbers = seeds.split(',').map(Number);
const mean = (list) => list.reduce((a, b) => a + b, 0) / Math.max(1, list.length);

/** Plays on. What it cost, how many were upon the player, and for how long nobody was. */
function play(s, seconds) {
  // Half way through a reload, the feed is the one about to go in.
  const { world: w, me } = s, own = heldGun(me) ?? me.slots.find(Boolean), load = (feedOf(own) ?? spareFeed(w, me, own)).rounds.at(-1)[0], began = w.time;
  const row = { blood: 0, killed: 0, hurt: null, shots: 0, near: 0, first: seconds, quiet: 0, worst: 0 }, shooters = new Set();
  let k = 0;
  for (; k < seconds * 60; k++) {
    // Fear is left to them, so that they still duck.
    Object.assign(me, { hp: 100, wounds: [], shock: 0, stamina: 1, tired: 0, state: 'up' });
    const gun = heldGun(me), feed = gun && feedOf(gun);
    if (feed && count(feed) < 5) addRound(feed, load, 20);
    lead(s);
    const t = performance.now();
    s.step();
    row.worst = Math.max(row.worst, performance.now() - t);
    row.blood += 100 - me.hp;
    // Healed before every step, they can still be killed outright within one. It is counted, and they go on.
    if (s.over === 'dead') {
      row.killed++;
      s.over = null;
      me.ragdoll = null;
      me.state = 'up';
      hold(w, me, own);
    }
    if (row.blood >= 100) row.hurt ??= k / 60;
    for (const e of w.events) {
      if (e.kind !== 'shot' || e.by === me.id) continue;
      row.shots++;
      shooters.add(e.by);
      row.first = Math.min(row.first, w.time - began);
    }
    if (k % 30 !== 0) continue;
    const near = w.people.filter((p) => fighting(p) && p.state === 'up' && Math.hypot(p.x - me.x, p.y - me.y) < 20).length;
    row.near = Math.max(row.near, near);
    if (near === 0) row.quiet += 0.5;
  }
  return { ...row, shooters: shooters.size, took: k / 60 };
}

const tell = (name, rows) => console.log(`${name.padEnd(16)} ${['blood', 'killed', 'shots', 'shooters', 'near', 'first', 'quiet', 'took', 'worst'].map((k) => `${k} ${mean(rows.map((r) => r[k])).toFixed(1).padStart(6)}`).join('  ')}  ${hurts(rows)}`);
/** The middle and the ends of when 100 points were reached, and how many never came to it. */
function hurts(rows) {
  const at = rows.map((r) => r.hurt).filter((v) => v !== null).sort((a, b) => a - b), f = (v) => v?.toFixed(0) ?? 'none';
  return `hurt least ${f(at[0])} middle ${f(at[at.length >> 1])} most ${f(at.at(-1))} never ${rows.length - at.length}`;
}

if (what === 'war') {
  // What the player pays once the other band is there, and in the same fights without it.
  for (const others of [true, false]) {
    const rows = numbers.map((seed) => {
      const s = new QuickFight({ seed, weather: 'sun', others });
      adopt(s);
      play(s, 90);
      return play(s, 120);
    });
    tell(others ? 'STAKES war' : 'STAKES no war', rows);
  }
} else {
  tell('STAKES fight', numbers.map((seed) => {
    const s = new QuickFight({ seed, weather: 'sun' });
    adopt(s);
    return play(s, 120);
  }));
}
