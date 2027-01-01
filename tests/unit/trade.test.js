// Traders, and what it costs to wrong them.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { def } from '../../src/data/catalogue.js';
import { keepLand, openLand } from '../../src/land/keep.js';
import { layPlace, numberOf } from '../../src/land/ground.js';
import { planLand } from '../../src/land/plan.js';
import { Walk } from '../../src/land/walk.js';
import { against } from '../../src/sim/bots.js';
import { hurt } from '../../src/sim/health.js';
import { hold, move, put, room, stow } from '../../src/sim/items.js';
import { TRADES, asked, deal, dealer, given, owed } from '../../src/sim/trade.js';

const trading = (land, kind) => land.places.filter((p) => p.kind === kind && p.who?.trades), towns = (land) => trading(land, 'town');

test('every land has a food seller, a doctor and an arms dealer, each at a counter with goods and room to stand', () => {
  for (let seed = 0; seed < 12; seed++) {
    const land = planLand(seed), all = towns(land);
    assert.equal(all.length, 2);
    assert.deepEqual([...new Set(all.flatMap((p) => p.who.trades))].sort(), Object.keys(TRADES).sort());
    for (const p of all) {
      const { world: w, stands } = layPlace(p), shops = stands.stores.filter((s) => s.trade);
      assert.deepEqual(shops.map((s) => s.trade), p.who.trades);
      shops.forEach((s, k) => {
        const what = `${seed}, ${p.name}, ${s.trade}`, post = stands.posts[k];
        assert.equal(s.keeper, numberOf(p.n, k), what);
        assert.ok(Math.hypot(post.x - s.place.x, post.y - s.place.y) < 1, `${what}: nobody at it`);
        const goods = w.items.inGrid(s);
        assert.ok(goods.length >= 6, `${what}: ${goods.length} things`);
        for (const g of goods) assert.ok(asked(w.items, g) > 0 && given(w.items, s, g) < asked(w.items, g), `${what}: ${g.def} makes money from nothing`);
for (const g of goods) assert.ok(!def(g.def).family || def(g.def).kind !== 'gun' || g.mag, `${what}: nothing to feed ${g.def}`);
      });
    }
  }
});

test('some trade by themselves, on farms and in bunkers, far from one another and on no map', () => {
  const found = { farmhouse: 0, shelter: 0 };
  for (let seed = 0; seed < 30; seed++) {
    const land = planLand(seed), all = [...trading(land, 'farmhouse'), ...trading(land, 'shelter')];
    assert.ok(all.length >= 2, `${seed}: only ${all.length}`);
    for (const p of all) {
      found[p.kind]++;
      assert.ok(p.who.team === 'others' && p.who.size >= 1 && p.dead === 0 && p.n !== land.start, `${seed}, ${p.kind}`);
      for (const q of [...all, ...towns(land)]) if (q !== p) assert.ok(Math.hypot(p.x - q.x, p.y - q.y) > 150, `${seed}: two traders together`);
      if (seed > 5) continue;
      const { world: w, stands, x: left, y: low } = layPlace(p), [s] = stands.stores.filter((q) => q.trade), post = stands.posts[0];
      assert.ok(s && s.trade === p.who.trades[0] && s.keeper === numberOf(p.n, 0) && w.items.inGrid(s).length >= 6, `${seed}, ${p.kind}: no counter, or nothing on it`);
      assert.ok(Math.hypot(post.x - s.place.x, post.y - s.place.y) < 1, 'nobody at it');
      w.ready();
      const near = [-0.8, -1, -1.2].some((d) => w.nav.wayAt(s.place.x - left, s.place.y - low + d) === 0);
      assert.ok(near, `${seed}, ${p.kind}: no room before the counter`);
    }
  }
  assert.ok(found.farmhouse > 60 && found.shelter > 25, JSON.stringify(found));
});

/** A land with the player at the counter of whoever trades in this. */
function at(trade, seed = 3) {
  const s = new Walk({ seed }), p = towns(s.land).find((q) => q.who.trades.includes(trade)), { world: w, me } = s, to = { x: p.x + p.w / 2, y: p.y + p.h / 2 };
  // By the window's own way of following, a strip at a time.
  for (let k = 0; k < 20000 && !(Math.hypot(to.x - me.x, to.y - me.y) < 1 && Math.abs(w.x + w.w / 2 - to.x) < 33 && Math.abs(w.y + w.h / 2 - to.y) < 33 && s.waiting.length === 0 && !w.sliding); k++) {
    const d = Math.hypot(to.x - me.x, to.y - me.y);
    if (d > 1 && !w.sliding) { me.x += ((to.x - me.x) / d) * Math.min(d, 8); me.y += ((to.y - me.y) / d) * Math.min(d, 8); }
    s.follow();
    s.meet(9);
  }
  const shop = w.stores.find((q) => q.trade === trade);
  assert.ok(shop, 'never got there');
  const from = [-0.8, 0.8, -1, 1].map((y) => w.nav.near(shop.place.x, shop.place.y + y, 0.5)).find((q) => q && q.y < shop.place.y);
  assert.ok(from, 'no room before the counter');
  Object.assign(me, from);
  if (me.hands) move(w, me, me.hands, { at: 'floor' });
  return { s, w, me, shop, keeper: w.person(shop.keeper) };
}
const have = (w, me, id, more) => { const i = w.items.make(id, more); assert.ok(stow(w, me, i)); return i; };

test('goods are had for goods: what is put on a counter is owed, and is all that can be taken', () => {
  const { s, w, me, shop, keeper } = at('food');
  assert.equal(dealer(w, me, shop), keeper);
  assert.match(s.prompt(), /TRADE WITH THE FOOD SELLER/);
  const want = w.items.inGrid(shop)[0], price = asked(w.items, want);
  let r = deal(w, me, want, { at: 'any' });
  assert.ok(!r.ok && r.why.includes(`${price}`), r.why);
  let paid = 0;
  while (paid < price) {
    const i = have(w, me, 'med.medkit'), is = given(w.items, shop, i);
    assert.ok(is > 0);
    r = deal(w, me, i, { at: 'on', item: shop });
    assert.ok(r.ok, r.why);
    paid += is;
    assert.equal(owed(shop, me), paid);
  }
  assert.ok(deal(w, me, want, { at: 'any' }).ok);
  assert.equal(owed(shop, me), paid - price);
  assert.ok(!against(w, keeper, me));
  // A heap laid on one of theirs, or taken in part, counts for what of it went over.
  const before = owed(shop, me), mine = have(w, me, 'ammo.357_fmj', { n: 20 }), gives = given(w.items, shop, mine), theirs = w.items.make('ammo.357_fmj', { n: 30 }), free = room(w.items, theirs, shop);
  assert.ok(free);
  put(theirs, free);
  assert.ok(deal(w, me, mine, { ...free, at: 'grid' }).ok);
  assert.equal(theirs.n + mine.n, 50);
  assert.equal(owed(shop, me), before + gives - given(w.items, shop, mine));
  // Nobody deals with a gun in their face.
  const gun = w.items.make('gun.maple_m4');
  hold(w, me, gun);
  assert.match(deal(w, me, w.items.inGrid(shop)[0], { at: 'any' }).why, /gun/);
  assert.match(s.prompt(), /PUT YOUR GUN AWAY/);
});

test('whoever robs or hurts one of them has all of the town against them, for good', () => {
  for (const wrong of ['steal', 'hurt']) {
    const { s, w, me, shop, keeper } = at('arms'), people = () => w.people.filter((p) => p.home === keeper.home && p.team === 'others' && p.state === 'up');
    assert.ok(people().length >= 4);
    assert.ok(people().every((p) => !against(w, p, me)));
    if (wrong === 'hurt') {
      for (let k = 0; k < 60; k++) s.step();
      hurt(w, keeper, { damage: 5, part: 'torso', by: me.id });
      for (let k = 0; k < 60; k++) { me.hp = 100; s.step(); }
    } else {
      // They have turned from their counter, but somebody looks on.
      const spot = Array.from({ length: 24 }, (_, k) => w.nav.near(me.x + Math.cos(k * 0.26) * 5, me.y + Math.sin(k * 0.26) * 5, 1)).find((q) => q && Math.hypot(q.x - shop.place.x, q.y - shop.place.y) > 4 && w.clearLine(q.x, q.y, 1.5, me.x, me.y, 1));
      assert.ok(spot, 'nowhere to look on from');
      w.sky = { ...w.sky, daylight: 1 };
      me.torch = true;
      Object.assign(keeper, spot, { face: Math.atan2(me.y - spot.y, me.x - spot.x) });
      for (const p of people()) if (p !== keeper) Object.assign(p, spot, { face: keeper.face });
      const i = w.items.inGrid(shop)[0], take = () => deal(w, me, i, { at: 'any' });
      assert.match(take().why, /steal/);
      assert.ok(people().every((p) => !against(w, p, me)), 'blamed for a look');
      assert.match(deal(w, me, have(w, me, 'med.bandage'), { at: 'on', item: shop }).why, /nobody/);
      assert.ok(take().ok);
    }
    assert.ok(people().every((p) => against(w, p, me)), wrong);
    assert.equal(dealer(w, me, shop), null);
    const o = openLand(structuredClone(keepLand(s)));
    assert.ok(o.world.people.filter((p) => p.home === keeper.home && p.mind).every((p) => against(o.world, p, o.me)), `${wrong}: forgotten`);
    o.another();
    assert.ok(o.world.people.filter((p) => p.home === keeper.home && p.mind).every((p) => !against(o.world, p, o.me)), 'another is blamed for it');
  }
});

test('goods come each day and stay few, and none where the trader is dead', () => {
  const { s, w, shop, keeper } = at('food'), ids = () => w.items.inGrid(shop).map((i) => i.id).join();
  s.supply();
  const first = ids();
  s.supply();
  assert.equal(ids(), first);
  for (let k = 0; k < 30; k++) { w.time = shop.due; s.supply(); assert.ok(w.items.inGrid(shop).length <= 14); }
  assert.notEqual(ids(), first);
  const last = ids();
  keeper.state = 'dead';
  w.time = shop.due;
  s.supply();
  assert.equal(ids(), last);
});

test('one who comes to the counter with a gun in hand is told to put it away, and not shot', () => {
  const { s, w, me, keeper } = at('food'), said = new Set();
  w.sky = { ...w.sky, daylight: 1 };
  hold(w, me, w.items.make('gun.maple_m4'));
  for (let k = 0; k < 20 * 60; k++) {
    Object.assign(me.intent, { aimX: keeper.x, aimY: keeper.y });
    s.step();
    for (const e of w.events) if (e.kind === 'shout') said.add(e.what);
  }
  assert.ok(said.has('shop'), 'told nothing');
  assert.equal(me.hp, 100);
  assert.ok(!against(w, keeper, me));
});

test('a trader stays at the counter whatever is heard, and is back at it after a fright', () => {
  const { s, w, me, shop, keeper } = at('food');
  for (let k = 0; k < 40 * 60; k++) {
    Object.assign(me, { hp: 100, wounds: [], state: 'up' });
    if (k % 600 === 60) w.emit({ kind: 'shot', x: me.x - 12, y: me.y - 9, z: 1.4, dx: -1, dy: 0, by: me.id, db: 160 });
    s.step();
    if (k % 60 === 0) assert.ok(Math.hypot(keeper.x - shop.place.x, keeper.y - shop.place.y) < 3.5, `gone ${Math.hypot(keeper.x - shop.place.x, keeper.y - shop.place.y).toFixed(1)} m after ${k / 60} s`);
  }
  assert.ok(s.shop === shop);
});
