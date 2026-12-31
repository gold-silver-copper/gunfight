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
  for (const seed of [3, 5, 8]) {
    const s = new Walk({ seed }), { life } = s, before = census(s), alive = before.filter(([, a]) => a).length, kinds = new Set();
    let most = 0, fell = 0;
    const falls = life.set.bind(life);
    life.set = (...a) => { if (a[3]) fell++; return falls(...a); };
    for (let k = 0; k < 4 * 3600 * 2; k++) {
      life.step(0.5);
      s.meet(Infinity);
      most = Math.max(most, life.away.length);
      for (const g of life.away) kinds.add(g.trip.kind);
      if (k % 600 !== 0) continue;
      const now = census(s).map(([id]) => id);
      assert.equal(new Set(now).size, now.length, `someone is in two places, seed ${seed}, ${k / 2} s`);
    }
    const after = census(s).filter(([, a]) => a).length, held = life.towns.map((q) => life.holder(q.n));
    t.diagnostic(`LIFE ${seed}: four hours, ${alive} to ${after} alive, ${fell} fell out of sight, ${most} parties at once, ${[...kinds].join(' ')}; held by ${s.holds.slice(0, 6).join(' ')}, then ${held.join(' ')}`);
    assert.ok(most > 1 && fell > 0, 'nothing went on');
    assert.ok(after > alive * 0.8 && after < alive * 1.1, `${alive} became ${after}`);
  }
});

test('parties walk in from the road as people, and out again', (t) => {
  let came = 0, went = 0;
  for (const seed of [3, 5]) {
    const s = new Walk({ seed }), { life, world: w } = s, lift = life.lift.bind(life);
    life.lift = (...a) => { went++; return lift(...a); };
    // Only those from the road are gathered to walk on.
    const gather = s.gather.bind(s);
    s.gather = (people, walks) => { if (walks) came += people.length; gather(people, walks); };
    for (let k = 0; k < 9000; k++) {
      Object.assign(s.me, { hp: 1e6, wounds: [], state: 'up' });
      s.step();
    }
    assert.ok(w.finite());
    const all = census(s).map(([id]) => id);
    assert.equal(new Set(all).size, all.length, 'someone is in two places');
  }
  t.diagnostic(`LIFE on foot, 2 lands of 150 s: ${came} came in by road, ${went} went out`);
  assert.ok(went > 0 && came > 0, `${came} came, ${went} went`);
});
