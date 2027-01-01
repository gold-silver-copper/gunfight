// The open land, walked: from one town to the next and back again.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Walk } from '../../src/land/walk.js';
import { dropAt } from '../../src/sim/items.js';
import { MAT } from '../../src/sim/materials.js';

/** Everybody there is, awake or not, by number. */
const everyone = (s) => [...s.world.people.map((p) => p.id), ...[...s.asleep.values()].flat().map(({ p }) => p.id), ...s.waiting.map((q) => q.ref.id), ...s.life.away.flatMap((g) => g.of.map((r) => r.id)), ...[...s.life.placed.values()].flat().map((e) => e.ref.id)].sort((a, b) => a - b);
const items = (s) => [...s.world.items.list.keys(), ...[...s.left.values()].flatMap((e) => e.items.map((i) => i.id)), ...[...s.asleep.values()].flat().flatMap(({ kit }) => kit.map((i) => i.id))];

/** The slowest steps of all, and what each part of them took. */
const slow = [];

/** Goes to a place at a run, through whatever is in the way, and tells how near the end of the ground was on the way. */
function run(s, to, each = () => {}) {
  // Its own count of where it has got to: what pushes back at a wall does not hold it up.
  const { me, world: w } = s, times = [], at = { x: me.x, y: me.y };
  let least = Infinity;
  for (let k = 0; k < 20000 && Math.hypot(to.x - at.x, to.y - at.y) > 0.2; k++) {
    const l = Math.hypot(to.x - at.x, to.y - at.y), step = Math.min(0.1, l);
    at.x += ((to.x - at.x) / l) * step;
    at.y += ((to.y - at.y) / l) * step;
    Object.assign(me, { x: at.x, y: at.y, hp: 1e6, wounds: [], state: 'up', toppled: 0 });
    // Laying is left out, as a page has a thread for it.
    const parts = { laid: 0 }, began = performance.now();
    s.timing = parts;
    s.step();
    const all = performance.now() - began - parts.laid;
    times.push(all);
    slow.push({ all, step: w.steps, ...parts });
    slow.sort((a, b) => b.all - a.all).splice(12);
    // Only the ends that are not the land's own.
    least = Math.min(least, ...[[me.x - w.x, w.x > 0], [w.right - me.x, w.right < s.land.w], [me.y - w.y, w.y > 0], [w.top - me.y, w.top < s.land.h]].filter(([, open]) => open).map(([d]) => d));
    each();
  }
  return { least, times: times.sort((a, b) => a - b) };
}

test('one runs to a far town and back, and finds all as it was left', (t) => {
  const began = performance.now(), s = new Walk({ seed: 3 }), made = performance.now() - began, { me, world: w, land } = s;
  assert.ok(w.people.every((p) => p === me || Math.hypot(p.x - me.x, p.y - me.y) > 40), 'somebody is on top of them');
  assert.ok(w.nav.wayAt(me.x, me.y) === 0, 'set down in a wall');
  // Timed from outside, so the game itself carries no clocks.
  const timed = (of, name) => {
    const f = of[name], as = name === 'take' ? 'laid' : of === w && name === 'step' ? 'world' : name;
    of[name] = function (...args) {
      const from = performance.now();
      try { return f.apply(this, args); } finally { if (s.timing) s.timing[as] = (s.timing[as] ?? 0) + performance.now() - from; }
    };
  };
  timed(s.ahead, 'take');
  for (const name of ['enter', 'retire', 'leave', 'write', 'follow']) timed(s, name);
  for (const name of ['step', 'advance']) timed(w, name);
  // To the nearest place out of sight where somebody lives, and back.
  const mid = (r) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 }), from = { x: me.x, y: me.y }, far = (p) => Math.hypot(mid(p).x - me.x, mid(p).y - me.y);
  const away = land.places.filter((p) => p.who && far(p) > 350).reduce((a, b) => (far(b) < far(a) ? b : a)), half = { x: (from.x + mid(away).x) / 2, y: (from.y + mid(away).y) / 2 };
  // A mark on the way out: a wall with a hole, and something dropped by it.
  const x = me.x + 2, y = me.y + 1;
  w.vox.box(x, y, 0, x + 2, y + 0.3, 2, MAT.brick);
  w.vox.box(x + 0.8, y, 0.5, x + 1.2, y + 0.3, 1.5, 0);
  const bag = w.items.make('pack.small');
  dropAt(w, bag, x, y - 0.5);
  const place = { ...bag.place };
  s.step();
  const there = run(s, half), on = run(s, mid(away)), met = new Set(w.people.map((p) => p.home));
  assert.ok(Math.min(there.least, on.least) > 80, `the end of the ground came to ${Math.min(there.least, on.least).toFixed(0)} m`);
  assert.ok(met.has(away.n), `nobody lives in ${away.n} ${away.name} ${JSON.stringify(away.who)}, ${Math.hypot(mid(away).x - me.x, mid(away).y - me.y).toFixed(0)} m off; about are ${JSON.stringify([...met])}, waiting ${s.waiting.length}`);
  assert.equal(w.items.get(bag.id), null, 'the bag came along');
  assert.ok(w.finite());
  const all = everyone(s), things = items(s);
  assert.equal(new Set(all).size, all.length, 'someone is in two places');
  assert.equal(new Set(things).size, things.length, 'something is in two places');
  const back = run(s, half), again = run(s, from);
  assert.deepEqual({ x: w.items.get(bag.id)?.place.x, y: w.items.get(bag.id)?.place.y }, { x: place.x, y: place.y });
  assert.equal(w.vox.at(x + 1, y + 0.1, 1), 0, 'the hole is mended');
  assert.equal(w.vox.at(x + 0.3, y + 0.1, 1), MAT.brick, 'the wall is gone');
  const now = everyone(s);
  assert.equal(new Set(now).size, now.length);
  assert.ok(all.every((id) => now.includes(id)), 'someone is lost');
  const times = [...there.times, ...on.times, ...back.times, ...again.times].sort((a, b) => a - b), at = (q) => times[Math.floor(q * (times.length - 1))].toFixed(1);
  t.diagnostic(`WALK made in ${made.toFixed(0)} ms; ${times.length} steps, ms half ${at(0.5)}, 99% ${at(0.99)}, worst ${at(1)}, over 16 ms ${times.filter((v) => v > 16).length}; ${w.people.length} awake of ${now.length}; ${s.changed.size} tiles changed`);
  for (const e of slow) t.diagnostic(`SLOW ${Object.entries(e).map(([k, v]) => `${k} ${k === 'step' ? v : v.toFixed(1)}`).join(', ')}`);
});

test('the same land and the same way through it are the same walk', () => {
  const walk = () => { const s = new Walk({ seed: 5 }); run(s, { x: s.me.x + (s.me.x < s.land.w / 2 ? 60 : -60), y: s.me.y }); return s.world.digest(); };
  assert.equal(walk(), walk());
});
