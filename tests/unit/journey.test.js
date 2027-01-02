// The journey: ten days on one road.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { groundOf } from '../../src/journey/grounds.js';
import { Journey } from '../../src/journey/run.js';
import { DAYS, planRoad } from '../../src/journey/road.js';
import { die, hurt } from '../../src/sim/health.js';
import { move } from '../../src/sim/items.js';
import { asked, deal, given } from '../../src/sim/trade.js';

const apart = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
/** Puts somebody at a place and presses F there. */
const press = (s, at) => { Object.assign(s.me, { x: at.x, y: at.y, state: 'up', vault: null, task: null }); s.world.onInteract(s.me); };

test('a road is ten days and three nights in company, the same for a seed, never the same order twice where there is a choice, and always worse', () => {
  const titles = new Set();
  for (let seed = 0; seed < 300; seed++) {
    const road = planRoad(seed), days = road.filter((s) => !s.camp);
    assert.deepEqual(road, planRoad(seed));
    assert.deepEqual(days.map((d) => d.day), Array.from({ length: DAYS }, (_, k) => k + 1));
    assert.equal(road.length - days.length, 3);
    assert.ok(days.at(-1).last && days.at(-1).asks === 'hold');
    for (let k = 1; k < days.length; k++) assert.ok(days[k].boost > days[k - 1].boost);
    for (const d of days) { titles.add(d.title); assert.ok(d.living + d.dead > 0, d.title); }
    const weight = (d) => d.living * 3 + d.dead;
    assert.ok(weight(days[8]) > weight(days[0]) * 2);
  }
  assert.ok(titles.size >= 18);
});

test('every kind of day can be laid: nobody is on top of one, and the way out and what is wanted can be walked to', (t) => {
  const done = new Map();
  let worst = 0;
  for (let seed = 0; done.size < 32 && seed < 400; seed++) for (const stop of planRoad(seed)) {
    const key = `${stop.title}, ${stop.asks}`;
    if (done.has(key)) continue;
    const began = performance.now(), g = groundOf(stop), { world: w } = g, what = `${key}, seed ${seed}`;
    worst = Math.max(worst, performance.now() - began);
    done.set(key, true);
    const reach = w.nav.flood(g.start.x, g.start.y);
    assert.ok(w.nav.reached(reach, g.exit.x, g.exit.y), `${what}: no way out`);
    if (stop.asks === 'take') assert.ok(w.nav.reached(reach, g.case.place.x, g.case.place.y) && apart(g.case.place, g.start) > 15, `${what}: the case`);
    const living = w.people.filter((p) => p.team === 'hostile').length, dead = w.people.filter((p) => p.undead).length;
    assert.ok(living >= stop.living * 0.7, `${what}: ${living} of ${stop.living}`);
    if (stop.asks !== 'hold') assert.ok(dead >= stop.dead * 0.7, `${what}: ${dead} of ${stop.dead} dead`);
    for (const p of w.people) if (p.team !== 'others') assert.ok(apart(p, g.start) > 12, `${what}: somebody ${apart(p, g.start).toFixed(0)} m off`);
  }
  t.diagnostic(`GROUNDS ${done.size} kinds of day, the slowest made in ${worst.toFixed(0)} ms`);
  assert.ok(done.size >= 25);
});

test('the crossing is got over by its bridge, or not at all', () => {
  const stop = { seed: 7, day: 5, asks: 'clear', names: ['roadblock', 'bridge'], living: 8, dead: 0, boost: 0.3, sky: 'sun' }, { world: w, start, exit } = groundOf(stop);
  const reach = w.nav.flood(start.x, start.y);
  assert.ok(w.nav.reached(reach, exit.x, exit.y));
  let deep = 0, over = Infinity;
  for (let x = 0.5; x < w.w; x++) {
    let open = 0;
    for (let y = 0.5; y < w.h; y += 0.5) { if (w.groundAt(x, y) === 12) deep++; if (w.nav.reached(reach, x, y)) open++; }
    if (x > w.w / 2) over = Math.min(over, open * 0.5);
  }
  assert.ok(deep > 200 && over < 13, `${deep} of deep water, and ${over} m across at the narrowest`);
});

/** Plays on until a day's order is carried out by other means. */
function finish(s) {
  const { stop, world: w, me } = s;
  me.hp = 100;
  if (stop.asks === 'clear') for (const p of w.people) if (p !== me) die(w, p, { by: me.id });
  if (stop.asks === 'take') { Object.assign(me, { x: s.g.case.place.x, y: s.g.case.place.y }); for (const i of w.items.ownedBy(me)) if (i.place.at === 'hands') move(w, me, i, { at: 'floor' }); assert.ok(move(w, me, s.g.case, { at: 'any' }).ok || move(w, me, s.g.case, { at: 'hands' }).ok, 'no room for the case'); }
  if (stop.asks === 'hold') s.clock = 200;
  s.goOn();
}

test('ten days are gone through one after another, and what one had is there the next morning', () => {
  const s = new Journey({ seed: 4 });
  let stops = 0;
  for (; s.over !== 'won' && stops < 20; stops++) {
    const { stop, world: w, me } = s, what = `${stop.title}, ${stop.asks}`;
    for (let k = 0; k < 20; k++) { me.hp = Math.max(me.hp, 90); s.step(); }
    if (!s.met) { press(s, s.g.exit); assert.equal(s.over, null, `${what}: left with nothing done`); }
    press(s, s.g.start);
    assert.equal(s.over, null, 'out by the way in');
    finish(s);
    assert.ok(s.met, `${what}: done, and not noticed`);
    const had = w.items.ownedBy(me).map((i) => i.def).sort(), wore = [me.hands?.def, ...me.slots.map((i) => i?.def), ...Object.entries(me.worn).map(([k, i]) => `${k} ${i.def}`).sort()];
    press(s, s.g.exit);
    assert.equal(s.over, stop.last ? 'won' : 'through', what);
    if (stop.last) break;
    const kept = structuredClone(s.keep());
    s.onward();
    assert.deepEqual(s.world.items.ownedBy(s.me).map((i) => i.def).sort(), had, `${what}: something was lost or made`);
    const held = (p) => [p.hands?.def, ...p.slots.map((i) => i?.def), ...Object.entries(p.worn).map(([k, i]) => `${k} ${i.def}`).sort()];
    assert.deepEqual(held(s.me), wore, `${what}: what was in hand or worn is not`);
    assert.ok(!s.me.hands || s.me.held, 'a gun in hand that nobody holds');
    const again = new Journey(kept);
    assert.equal(again.stop.title, s.stop.title);
    assert.deepEqual(again.world.items.ownedBy(again.me).map((i) => i.def).sort(), had, 'not what was kept');
    assert.equal(again.world.digest(), s.world.digest(), 'another ground than the one that was kept');
  }
  assert.equal(stops, 12);
  assert.equal(s.keep(), null);
  assert.equal(s.card().day, 10);
});

test('a night mends much and not all, a wound left open costs, and the dead are not kept', () => {
  const at = (open) => {
    const s = new Journey({ seed: 5 }), { me, world: w } = s;
    me.hp = 60;
    hurt(w, me, { damage: 12, part: 'thighL', bleed: 1 });
    if (!open) for (const q of me.wounds) q.open = false;
    me.limbs.legL = 0.8;
    const was = me.hp;
    finish(s);
    me.hp = was;
    press(s, s.g.exit);
    return [was, s.kept.body];
  };
  const [was, dressed] = at(false), [, left] = at(true);
  assert.ok(dressed.hp > was + 25 && dressed.hp < 100 && left.hp < dressed.hp && left.hp > 5);
  assert.ok(dressed.limbs.legL > 0.1 && dressed.limbs.legL < 0.4 && dressed.wounds.length === 0);
  const s = new Journey({ seed: 5 });
  die(s.world, s.me);
  s.step();
  assert.equal(s.over, 'dead');
  assert.equal(s.keep(), null);
});

test('at a camp goods are had for goods, with a doctor and somebody who sells guns', () => {
  for (let seed = 1; seed < 6; seed++) {
    const road = planRoad(seed), s = new Journey({ seed, at: road.findIndex((r) => r.camp) }), { world: w, me } = s, shops = w.stores.filter((q) => q.trade);
    assert.deepEqual(shops.map((q) => q.trade).sort(), ['arms', 'doctor']);
    for (const shop of shops) {
      assert.ok(w.items.inGrid(shop).length >= 6, `${seed}, ${shop.trade}: ${w.items.inGrid(shop).length} things`);
      const from = [-0.8, -1, -1.2].map((d) => w.nav.near(shop.place.x, shop.place.y + d, 0.4)).find((q) => q && q.y < shop.place.y);
      assert.ok(from, 'no room before the counter');
      Object.assign(me, from);
      for (const i of w.items.ownedBy(me)) if (i.place.at === 'hands') move(w, me, i, { at: 'floor' });
      assert.equal(s.shop, shop, `${seed}, ${shop.trade}: nobody at it`);
      assert.match(s.prompt(), /TRADE WITH/);
      const want = w.items.inGrid(shop).reduce((a, b) => (asked(w.items, b) < asked(w.items, a) ? b : a));
      assert.ok(!deal(w, me, want, { at: 'any' }).ok);
      const mine = w.items.ownedBy(me).filter((i) => i.place.at === 'grid');
      let owed = 0;
      for (const i of mine) { const is = given(w.items, shop, i); if (deal(w, me, i, { at: 'on', item: shop }).ok) owed += is; }
      assert.equal(shop.owed ?? 0, owed);
    }
    for (let k = 0; k < 300; k++) s.step();
    assert.equal(me.hp, 100, 'set upon at a camp');
    press(s, s.g.exit);
    assert.equal(s.over, 'through');
  }
});

test('one who has to hold out is come for, more and more, and the way opens in the end', () => {
  const road = planRoad(3), s = new Journey({ seed: 3, at: road.findIndex((r) => r.last) }), { world: w, me } = s;
  const many = [];
  for (let k = 0; k < 155 * 60; k++) {
    Object.assign(me, { hp: 1e6, wounds: [], state: 'up' });
    s.step();
    if (k % 1800 === 0) many.push(w.people.filter((p) => p.undead).length);
  }
  assert.ok(many[0] === 0 && many.at(-1) > 25, many.join());
  assert.ok(many.every((n, k) => k === 0 || n >= many[k - 1]));
  assert.ok(s.met && w.finite());
});
