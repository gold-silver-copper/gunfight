// Life off the window: who is on the roads, who meets whom, and that nobody is lost by it.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { along, lineOf } from '../../src/land/life.js';
import { crowd, numberOf } from '../../src/land/ground.js';
import { planLand } from '../../src/land/plan.js';
import { Walk } from '../../src/land/walk.js';

/** Everyone who is somewhere: awake, asleep, on a road, set down, or never yet met. */
function census(s) {
  const met = [...s.world.people, ...[...s.asleep.values()].flat().map((e) => e.p)].filter((p) => p !== s.me).map((p) => [p.id, p.state !== 'dead']);
  const off = [...s.waiting, ...[...s.life.placed.values()].flat()].map((e) => [e.ref.id, !e.dead]), road = s.life.away.flatMap((g) => g.of.map((r) => [r.id, true]));
  const never = s.land.places.flatMap((p) => crowd(p).map((k) => numberOf(p.n, k))).filter((id) => !s.life.gone.has(id)).map((id) => [id, true]);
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

test('the land goes on by itself: a few parties on the roads, some meet, and nobody is lost', (t) => {
  for (const seed of [3, 5, 8]) {
    const s = new Walk({ seed }), { life } = s, before = census(s), alive = before.filter(([, a]) => a).length, first = life.next;
    // Nobody is stepped here, so nobody may be in the window.
    for (const r of s.tiles()) s.retire(r);
    life.near = life.open = () => false;
    let fell = 0, least = 99, most = 0;
    const fall = life.fall.bind(life), been = new Set();
    life.fall = (...a) => { fell++; return fall(...a); };
    for (let k = 0; k < 12 * 3600 * 2; k++) {
      life.step(0.5);
      if (k % 600 !== 0) continue;
      least = Math.min(least, life.away.length);
      most = Math.max(most, life.away.length);
      for (const g of life.away) {
        been.add(g.trip.to);
        const { who } = s.land.places[g.trip.to];
        assert.ok(!who || who.team === g.of[0].team, 'on their way into a place where others live');
      }
      const now = census(s).map(([id]) => id);
      assert.equal(new Set(now).size, now.length, `someone is in two places, seed ${seed}`);
    }
    const after = census(s).filter(([, a]) => a).length;
    t.diagnostic(`LIFE ${seed}: twelve hours, ${alive} to ${after} alive, ${fell} fell, ${least} to ${most} parties, ${been.size} towns gone to`);
    assert.equal(after, alive - fell + life.next - first, `somebody vanished, seed ${seed}`);
    assert.ok(least > 2 && most <= 12 && been.size > 15 && alive < 2500);
  }
});

test('a party on the road walks in as people, and goes on out of sight again', () => {
  // A land where a road goes by where one sets out.
  let s, line, d;
  for (let seed = 1; !line && seed < 20; seed++) {
    s = new Walk({ seed });
    const inside = (q) => s.life.near(q);
    for (const r of s.land.roads) {
      const l = lineOf(r, r.a), on = Array.from({ length: Math.floor(r.metres) }, (_, k) => inside(along(l, k)));
      const a = on.indexOf(true), b = on.lastIndexOf(true);
      if (a > 30 && b - a > 60 && b < r.metres - 40) { line = l; d = a - 20; s.road = r; break; }
    }
  }
  assert.ok(line, 'no road goes by');
  const { life, world: w } = s, of = [0, 1, 2].map(() => ({ id: life.next++, team: 'others' }));
  life.away = [{ trip: { id: -9, n: s.road.a, to: s.road.b, d, line, stays: 50 }, of }];
  let came = 0, left = false;
  for (let k = 0; k < 15000 && !left; k++) {
    // Nobody but them: whoever they met might keep them.
    w.people = w.people.filter((p) => p === s.me || of.some((r) => r.id === p.id));
    Object.assign(s.me, { hp: 1e6, wounds: [], state: 'up' });
    s.step();
    if (k % 30 !== 0) continue;
    came = Math.max(came, of.filter((r) => w.person(r.id)).length);
    left = came === 3 && life.away.some((g) => g.trip.id === -9 && g.of.length === 3);
  }
  assert.equal(came, 3, 'not all of them walked in');
  assert.ok(left, 'they never went on');
  assert.ok(w.finite());
});
