// Whether the key buildings matter, measured where they should: the same
// moments staged on many districts, with a player who is healed before every
// step, does not run dry, and is moved by the mind that plays in the tests.
//   node tools/stakes.mjs radio [seeds]   the radio alive against dead, the first two minutes of a fight in the streets
//   node tools/stakes.mjs stand [seeds]   the last stand, for each building it may be in
// `hurt` is an estimate: when 100 points of damage would have been taken by
// someone never treated. Runs that never came to it are counted, not averaged.
// It says how one place compares with another, and nothing of how people fare.

import { QuickFight } from '../src/modes/quick.js';
import { adopt, lead } from '../src/modes/auto.js';
import { addRound, count, hold } from '../src/sim/items.js';
import { hurt } from '../src/sim/health.js';
import { silence } from '../src/sim/squads.js';
import { feedOf, heldGun, spareFeed } from '../src/sim/weapon.js';
import { fighting } from '../src/sim/world.js';

const [what = 'stand', seeds = '1,2,3,4,5,6,7,8'] = process.argv.slice(2), numbers = seeds.split(',').map(Number);
const mean = (list) => list.reduce((a, b) => a + b, 0) / Math.max(1, list.length);

/** Plays on until `over` says so. What it cost, how many were upon the player, and for how long nobody was. */
function play(s, seconds, over = () => false, each = () => {}) {
  // Half way through a reload, the feed is the one about to go in.
  const { world: w, me } = s, own = heldGun(me) ?? me.slots.find(Boolean), load = (feedOf(own) ?? spareFeed(w, me, own)).rounds.at(-1)[0], began = w.time;
  const row = { blood: 0, killed: 0, hurt: null, shots: 0, calls: 0, near: 0, first: seconds, quiet: 0, worst: 0 }, shooters = new Set();
  let k = 0;
  for (; k < seconds * 60 && !over(); k++) {
    // Fear is left to them, so that they still duck.
    Object.assign(me, { hp: 100, wounds: [], shock: 0, stamina: 1, tired: 0, state: 'up' });
    const gun = heldGun(me), feed = gun && feedOf(gun);
    if (feed && count(feed) < 5) addRound(feed, load, 20);
    lead(s);
    each(w, me);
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
      if (e.done) row.calls++;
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

const tell = (name, rows) => console.log(`${name.padEnd(16)} ${['blood', 'killed', 'shots', 'shooters', 'near', 'first', 'quiet', 'calls', 'took', 'worst'].map((k) => `${k} ${mean(rows.map((r) => r[k])).toFixed(1).padStart(6)}`).join('  ')}  ${hurts(rows)}`);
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
    tell(others ? 'war' : 'no war', rows);
  }
  process.exit(0);
}

if (what === 'radio') {
  // `stopped` hits whoever calls, a second into it, if they are in the picture.
  const rows = { alive: [], stopped: [], dead: [] };
  const stop = (w, me) => {
    for (const p of w.people) if (p.task?.kind === 'radio' && p.task.t > 1 && Math.abs(p.x - me.x) < 16 && Math.abs(p.y - me.y) < 10) hurt(w, p, { damage: 20, part: 'torso', by: me.id, dx: 1, dy: 0 });
  };
  for (const seed of numbers) for (const state of ['alive', 'stopped', 'dead']) {
    const s = new QuickFight({ seed, weather: 'sun' });
    adopt(s);
    if (state === 'dead') silence(s.world);
    rows[state].push(play(s, 120, undefined, state === 'stopped' ? stop : undefined));
  }
  for (const [state, list] of Object.entries(rows)) tell(`STAKES ${state}`, list);
  console.log(`STAKES the radio dead costs less blood in ${rows.dead.filter((r, i) => r.blood < rows.alive[i].blood).length} of ${numbers.length}`);
} else {
  for (const role of ['radio', 'arms', 'aid']) {
    const rows = [], over = {};
    for (const seed of numbers) {
      const s = new QuickFight({ seed, weather: 'sun' }), { world: w, me } = s, r = s.g.holds.find((q) => q.hold.role === role);
      adopt(s);
      // The other two are taken and those who held them dead; so are those in this one.
      for (const q of s.g.holds) {
        if (q !== r) q.hold.taken = true;
        for (const p of w.people) if (p !== me && p.x > q.x0 && p.x < q.x1 && p.y > q.y0 && p.y < q.y1) p.surrendered = true;
      }
      if (role !== 'radio') silence(w);
      const [at] = [...r.open].filter((q) => q.inside).sort((a, b) => Math.hypot(a.x - r.hold.x, a.y - r.hold.y) - Math.hypot(b.x - r.hold.x, b.y - r.hold.y));
      Object.assign(me, { x: at.x, y: at.y });
      while (!s.stand && w.time < 60) {
        Object.assign(me, { hp: 100, wounds: [], state: 'up', x: at.x, y: at.y });
        for (const p of w.people) if (p !== me && p.x > r.x0 && p.x < r.x1 && p.y > r.y0 && p.y < r.y1) p.surrendered = true;
        s.step();
      }
      if (!s.stand) throw new Error(`no stand on seed ${seed}`);
      rows.push(play(s, 180, () => s.over === 'cleared'));
      const row = rows.at(-1), done = s.over === 'cleared', how = !done ? 'not done at 180 s' : row.killed > 0 ? 'done, killed outright on the way' : row.hurt === null ? 'done unhurt or nearly' : 'done, 100 points taken on the way';
      over[how] = (over[how] ?? 0) + 1;
    }
    tell(`STAKES ${role} last`, rows);
    console.log(`STAKES ${role} last: ${JSON.stringify(over)}`);
  }
}
