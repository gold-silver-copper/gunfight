import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ITEMS, faults, ofKind } from '../../src/data/catalogue.js';
import { THEMES } from '../../src/data/themes.js';
import { PROPS } from '../../src/data/props.js';
import { MAT } from '../../src/sim/materials.js';
import { BUILDINGS, POOLS, THINGS } from '../../src/campaign/scenarios.js';
import { DAYS, cap, journey, order } from '../../src/campaign/journey.js';
import { Journey, answer, nightCost, pursuit } from '../../src/campaign/run.js';
import { keepJourney, openJourney } from '../../src/campaign/keep.js';
import { put } from '../../src/sim/items.js';
import { refused } from '../../src/sim/save.js';
import { fighting } from '../../src/sim/world.js';

const SEEDS = Array.from({ length: 300 }, (_, i) => i * 7919 + 1);

test('the catalogue has the whole range of kit', () => {
  const n = (kind) => ofKind(kind).length;
  assert.equal(n('gun'), 71);
  for (const [kind, count] of [['ammo', 41], ['magazine', 56], ['part', 33], ['medical', 8], ['grenade', 5]]) assert.equal(n(kind), count, kind);
  const mounts = new Set(ofKind('gun').flatMap((g) => Object.values(g.sockets)));
  for (const p of ofKind('part')) assert.ok(mounts.has(p.fits), `nothing takes ${p.id}`);
  assert.ok(ofKind('armour').length >= 34 && ofKind('carry').length === 20 && ofKind('clothing').length >= 77);
  assert.deepEqual(faults([...ITEMS.values()]), []);
  assert.ok(faults([{ id: 'x', name: 'x', kind: 'gun', kg: 1, cells: [1, 1], cartridge: 'none' }]).length > 0, 'a bad row is caught');
});

test('scenarios name themes, buildings and matter that exist', () => {
  assert.equal(POOLS.length, DAYS);
  assert.equal(POOLS.flat().length, 82);
  for (const s of POOLS.flat()) {
    if (s.building) assert.ok(BUILDINGS[s.building], s.building);
    else for (const k of s.sites.flat()) assert.ok(THEMES[k], `${s.title}: ${k}`);
    for (const a of s.asks) assert.ok(a.brief.length > 20 && a.brief.length <= 110, `${s.title}: ${a.brief.length} letters`);
    assert.ok(s.title.length <= 12 && s.place.length <= 34, s.title);
  }
  for (const [name, p] of Object.entries(PROPS)) for (const b of p.boxes) assert.ok(b[6] === 0 || MAT[b[6]], `${name}: ${b[6]}`);
});

test('every road obeys the laws of the road', () => {
  const ways = new Set();
  for (const seed of SEEDS) {
    const j = journey(seed);
    ways.add(j.way);
    assert.equal(j.days.length, DAYS);
    assert.deepEqual(new Set(j.days.map((d) => d.goal)), new Set(['clear', 'eliminate', 'recover', 'reach']));
    assert.ok(j.days.filter((d) => d.thing === 'pass').length <= 1);
    assert.ok(j.days.filter((d) => d.building).length <= 2);
    j.days.forEach((d, i) => {
      const last = j.days[i - 1];
      assert.ok(order(d).length > 5 && !d.brief.includes('{'));
      if (!last) return;
      if (last.number >= 4 && d.number <= 9) assert.notEqual(last.goal, d.goal);
      assert.equal(d.heading, last.leaves);
      if (d.sites && last.sites) assert.notEqual(d.sites.join(), last.sites.join());
      assert.notEqual((d.leaves + 2) & 3, j.bearing, 'never back along its bearing');
    });
    assert.deepEqual(journey(seed), j);
  }
  assert.equal(ways.size, 4);
});

test('the counts of people follow the day, the road and the pass', () => {
  const j = journey(5);
  assert.equal(cap(j.days[0]), 16);
  assert.equal(cap(j.days[0], { column: true }), 8);
  assert.equal(cap(j.days[9]), 1);
  for (const d of j.days.slice(0, 9)) {
    assert.ok(cap(d, { column: true, pass: true }) >= 2);
    assert.ok(cap(d, { pass: true }) <= cap(d));
  }
  assert.equal(pursuit(false, 0), 0);
  assert.equal(pursuit(false, 4), 2);
  assert.equal(pursuit(false, 40), 3);
  assert.equal(pursuit(true, 40), 2);
  assert.equal(answer(false, 5, 2), 3);
  assert.equal(nightCost(100, 2), 8);
  assert.equal(nightCost(21, 3), 0);
  assert.equal(nightCost(24, 3), 3);
});

const walk = (j, q) => {
  // Set down where the way out is: the walk itself is checked by the grid.
  j.me.x = q.x;
  j.me.y = q.y;
};

test('a journey can be walked to its end, carrying what it carries', () => {
  for (const seed of [3, 11]) {
    const j = new Journey(seed);
    for (let day = 1; day <= DAYS; day++) {
      assert.equal(j.day, day);
      const d = j.today, before = j.world.items.ownedBy(j.me).length;
      j.begin();
      j.step();
      const people = j.world.people.filter(fighting).length;
      assert.ok(people >= 1 && people <= cap(d, { pass: j.hasPass, floor: 0 }), `day ${day}: ${people}`);
      const top = () => { while (j.g.on) { walk(j, j.g.on); j.use(); } };
      if (d.goal === 'recover') {
        if (d.building) top();
        const item = [...j.world.items.list.values()].find((i) => i.def === THINGS[d.thing].item);
        assert.ok(item, 'the thing is there');
        put(item, { at: 'worn', in: j.me, slot: 'thing' });
      }
      if (d.goal === 'eliminate') { const who = j.world.people.find((p) => p.quarry); assert.ok(who.name); who.state = 'dead'; }
      if (d.goal === 'clear') for (const p of j.world.people) if (p.team === 'hostile') p.state = 'dead';
      while (d.building && j.floor > 0) { walk(j, j.g.back); j.use(); }
      assert.ok(j.isMet(), `day ${day}, ${d.goal}`);
      walk(j, d.building ? j.g.back : j.g.exit);
      assert.equal(j.at(), 'out');
      j.me.state = 'up';
      j.leave();
      if (day < DAYS) assert.ok(j.world.items.ownedBy(j.me).length >= before, 'nothing is lost overnight');
    }
    assert.equal(j.over, 'out');
    assert.equal(j.log.length, DAYS);
  }
});

test('a storey is as it was left', () => {
  const seed = SEEDS.find((s) => journey(s).days.some((d) => d.building));
  const n = journey(seed).days.findIndex((d) => d.building) + 1;
  const j = new Journey(seed, { practice: n });
  j.begin();
  const first = j.world, edits = first.vox.edits;
  walk(j, j.g.on);
  j.use();
  assert.notEqual(j.world, first);
  assert.equal(j.floor, 1);
  walk(j, j.g.back);
  j.use();
  assert.equal(j.world, first);
  assert.equal(j.world.vox.edits, edits);
  assert.equal(j.world.people.filter((p) => p.team === 'player').length, 1);
});

test('a kept journey goes on exactly as the one it was kept from', () => {
  const a = new Journey(21);
  a.begin();
  for (let k = 0; k < 120; k++) a.step();
  const b = openJourney(structuredClone(keepJourney(a)));
  assert.equal(b.world.digest(), a.world.digest());
  for (let k = 0; k < 240; k++) { a.step(); b.step(); }
  assert.equal(b.world.digest(), a.world.digest());
});

test('a save that cannot be right is refused and says why', () => {
  const good = keepJourney(new Journey(2, { practice: 6 }));
  assert.equal(refused(good), '');
  assert.match(refused(null), /no saved/);
  assert.match(refused({ ...good, format: 99 }), /another version/);
  assert.match(refused({ ...good, content: 1 }), /items/);
  assert.match(refused({ ...good, storeys: [] }), /damaged/);
});
