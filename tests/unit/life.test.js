// Life off the window: who is on the roads, who meets whom, and that nobody is lost by it.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { along, lineOf, numberOf } from '../../src/land/life.js';
import { crowd } from '../../src/land/ground.js';
import { planLand } from '../../src/land/plan.js';
import { Walk } from '../../src/land/walk.js';

/** Everyone who is somewhere: awake, asleep, on a road, set down, or never yet met. */
function census(s) {
  const met = [...s.world.people, ...[...s.asleep.values()].flat().map((e) => e.p)].filter((p) => p !== s.me).map((p) => [p.id, p.state !== 'dead']);
  const off = [...s.waiting, ...[...s.life.placed.values()].flat()].map((e) => [e.ref.id, !e.dead]), road = s.life.away.flatMap((g) => g.of.map((r) => [r.id, true]));
  const never = s.land.places.flatMap((p) => Array.from({ length: crowd(p) }, (_, k) => numberOf(p.n, k))).filter((id) => !s.life.gone.has(id)).map((id) => [id, true]);
  return [...met, ...off, ...road, ...never];
}

test('a road is a line from town to town, either way', () => {
  for (let seed = 0; seed < 50; seed++) {
    const land = planLand(seed);
    for (const r of land.roads) {
      const inside = (n, q) => { const p = land.places[n]; return Math.abs(p.x + p.w / 2 - q.x) < 1 && Math.abs(p.y + p.h / 2 - q.y) < 1; };
      const line = lineOf(r, r.a), back = lineOf(r, r.b);
      assert.ok(inside(r.a, line[0]) && inside(r.b, line[3]), `road ${r.a} to ${r.b} in ${seed}`);
      assert.ok(inside(r.b, back[0]) && inside(r.a, back[3]));
      for (let d = 0; d < r.metres; d += 5) {
        const q = along(line, d);
        assert.ok(r.strips.some((s) => q.x >= s.x && q.x <= s.x + s.w && q.y >= s.y && q.y <= s.y + s.h), 'off the road');
      }
    }
  }
});

test('while one stands still the land goes on, and nobody is lost or in two places', (t) => {
  let changes = 0;
  for (const seed of [3, 5, 8]) {
    const s = new Walk({ seed }), { life } = s, before = census(s), alive = before.filter(([, a]) => a).length;
    // Nobody is stepped here, so nobody may be in the window: whoever walked in would stand there for good.
    for (const r of s.tiles()) s.retire(r);
    life.near = life.open = () => false;
    const sent = {}, push = life.send.bind(life);
    life.send = (q) => { const n = life.away.length; push(q); for (const g of life.away.slice(n)) sent[g.trip.kind] = (sent[g.trip.kind] ?? 0) + 1; };
    let most = 0, fell = 0, turned = 0, holds = life.towns.map((q) => life.holder(q.n));
    const least = {};
    let full = 0;
    const falls = life.set.bind(life);
    life.set = (...a) => { if (a[3]) fell++; return falls(...a); };
    for (let k = 0; k < 6 * 3600 * 2; k++) {
      life.step(0.5);
      s.meet(Infinity);
      most = Math.max(most, life.away.length);
      if (k % 600 !== 0) continue;
      const by = life.towns.map((q) => life.holder(q.n));
      turned += by.filter((team, n) => team && team !== holds[n]).length;
      holds = by.map((team, n) => team ?? holds[n]);
      full = Math.max(full, ...life.towns.map((q) => life.strength(q.n)));
      for (const team of ['hostile', 'others', 'yellow']) least[team] = Math.min(least[team] ?? 99, by.filter((q) => q === team).length);
      const now = census(s).map(([id]) => id);
      assert.equal(new Set(now).size, now.length, `someone is in two places, seed ${seed}, ${k / 2} s`);
    }
    const after = census(s).filter(([, a]) => a).length, held = life.towns.map((q) => life.holder(q.n));
    t.diagnostic(`LIFE ${seed}: six hours, ${alive} to ${after} alive, ${fell} fell out of sight, ${most} parties at once, sent ${JSON.stringify(sent)}; ${turned} towns changed hands, fewest held ${JSON.stringify(least)}; strongest ever ${full}, now ${life.towns.map((q) => life.strength(q.n)).join(' ')}; held by ${s.holds.slice(0, life.towns.length).join(' ')}, then ${held.join(' ')}`);
    changes += turned;
    assert.ok(full <= 80, `${full} in one town`);
    assert.ok(most > 1 && fell > 0, 'nothing went on');
    // None of them were stepped in the window, so every loss was counted.
    assert.equal(after, alive - fell + life.next - 100000, `somebody vanished, seed ${seed}`);
    assert.ok(after > alive * 0.6 && after < alive * 1.1, `${alive} became ${after}`);
  }
  assert.ok(changes > 0, 'no town ever changed hands');
});

test('a party walks out by road and another in, each to where it was going', () => {
  const s = new Walk({ seed: 3 }), { life, world: w } = s, home = s.holds.indexOf('others'), here = life.towns[home];
  // Friends live down the road, so nothing but distance is in the way.
  const { to, line } = here.roads.find((r) => s.holds[r.to] === 'others'), back = life.towns[to].roads.find((r) => r.to === home).line;
  for (const t of life.towns) t.at = Infinity;
  const q = w.squads.find((o) => o.of.length > 2 && o.of.every((id) => w.person(id).home === home)), out = [...q.of];
  q.walks = true;
  for (const id of out) life.trips.set(id, { id: -1, kind: 'visit', n: home, to, d: 0, line });
  const off = life.there(to).slice(0, 3);
  assert.equal(off.length, 3);
  for (const e of off) e.take();
  life.away.push({ trip: { id: -2, kind: 'visit', n: to, to: home, d: 0, line: back }, of: off.map((e) => e.ref) });
  let left = 0, came = 0;
  const done = () => { const at = new Set(life.there(to).map((e) => e.ref.id)); return out.every((id) => at.has(id)) && off.every((e) => w.person(e.ref.id)?.home === home); };
  for (let k = 0; k < 30000 && (k % 600 !== 0 || !done()); k++) {
    Object.assign(s.me, { hp: 1e6, wounds: [], state: 'up' });
    s.step();
    if (k % 60 !== 0) continue;
    left = Math.max(left, out.filter((id) => life.away.some((g) => g.of.some((r) => r.id === id))).length);
    came = Math.max(came, off.filter((e) => w.person(e.ref.id)).length);
  }
  const all = census(s).map(([id]) => id);
  assert.equal(new Set(all).size, all.length, 'someone is in two places');
  assert.ok(w.finite());
  assert.equal(left, out.length, 'not all who set out went off by the road');
  assert.equal(came, 3, 'not all who were on their way walked in');
  const there = new Set(life.there(to).map((e) => e.ref.id));
  assert.ok(out.every((id) => there.has(id)), 'they never got there');
  for (const e of off) assert.equal(w.person(e.ref.id)?.home, home, 'they came, but not to stay');
});
