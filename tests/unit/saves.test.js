// Journeys kept by the build people have played, opened by this one, and the
// other way about. CI lays that build in `played/`; without it there is
// nothing to test.

import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { test } from 'node:test';
import { openJourney, keepJourney } from '../../src/campaign/keep.js';
import { adopt } from '../../src/modes/auto.js';
import { Days } from '../../src/modes/days.js';
import { explode } from '../../src/sim/blasts.js';
import { refused } from '../../src/sim/save.js';

const PLAYED = new URL('../../played/', import.meta.url);
const skip = existsSync(PLAYED) ? false : 'the played build is not here';
const load = (path) => import(new URL(path, PLAYED));

/** A fight under way in the played build: seed, day, steps, and what to do at the last. */
const CASES = {
  'day one, begun': [21, null, 120, () => {}],
  'a fight in the open': [4, 5, 900, () => {}],
  'a fight on day nine': [4, 9, 1500, () => {}],
  'the card, before a step': [2, 6, 0, () => {}],
  'half way through a reload': [21, null, 60, (j) => { j.me.intent.act = { do: 'reload', emergency: true }; for (let k = 0; k < 20; k++) j.step(); }],
  'drawing the other gun': [4, 5, 60, (j) => { j.me.intent.act = { do: 'putAway' }; for (let k = 0; k < 60; k++) j.step(); }],
  'a thing tossed, still in the air': [21, null, 60, (j) => { j.me.intent.act = { do: 'throw' }; for (let k = 0; k < 14; k++) j.step(); }],
  'moving a thing to a bag': [21, null, 60, (j) => {
    const bag = j.world.items.get(j.me.worn.pack ?? j.me.worn.rig), other = j.world.items.ownedBy(j.me).find((i) => i.place.at === 'grid');
    j.me.intent.act = { do: 'move', item: other.id, to: { at: 'on', item: bag.id } };
    for (let k = 0; k < 10; k++) j.step();
  }],
};

test('a journey kept by the played build opens here and goes on', { skip }, async (t) => {
  const { Journey } = await load('src/campaign/run.js'), keep = await load('src/campaign/keep.js');
  const { adopt } = await load('src/modes/auto.js');
  for (const [name, [seed, practice, steps, last]] of Object.entries(CASES)) await t.test(name, () => {
    const old = new Journey(seed, { practice });
    if (steps > 0) {
      old.begin();
      if (steps > 200) adopt(old);
      for (let k = 0; k < steps && !old.over; k++) old.step();
      last(old);
    }
    const data = structuredClone(keep.keepJourney(old));
    assert.equal(data.format, 2);
    assert.equal(refused(data), '');
    const now = openJourney(data);
    assert.equal(now.world.digest(), old.world.digest());
    assert.deepEqual(now.world.items.ownedBy(now.me).map((i) => i.def), old.world.items.ownedBy(old.me).map((i) => i.def));
    assert.equal(now.me.hands?.def, old.world.items.get(old.me.hands)?.def);
    // How a fight goes on is each build's own; that it goes on is asked of both.
    for (let k = 0; k < 300; k++) now.step();
    assert.ok(now.world.finite());
    // Back again: the played build opens what this one keeps, and so does this.
    const kept = structuredClone(keepJourney(now));
    for (const back of [keep.openJourney(structuredClone(kept)), openJourney(kept)]) {
      assert.equal(back.world.digest(), now.world.digest());
      for (let k = 0; k < 300; k++) back.step();
      assert.ok(back.world.finite());
    }
  });
});

test('what is kept here is what the played build would keep, field for field', { skip }, async () => {
  const { Journey } = await load('src/campaign/run.js'), keep = await load('src/campaign/keep.js');
  // The time of saving, and three facts of a ground's making that are not asked for again.
  const FREE = /^\.at$|^\.storeys\.\*\.(last|plan|wanted)$/;
  const lost = new Set();
  const compare = (a, b, path) => {
    if (FREE.test(path) || Object.is(a, b)) return;
    if (a === null || typeof a !== 'object' || b === null || typeof b !== 'object') return void lost.add(`${path}: ${a} became ${b}`);
    if (ArrayBuffer.isView(a) || a instanceof Set) return void assert.deepEqual(b, a, path);
    const [p, q] = [a, b].map((o) => (o instanceof Map ? o : new Map(Object.entries(o))));
    for (const k of new Set([...p.keys(), ...q.keys()])) if (p.get(k) !== undefined || q.get(k) !== undefined) compare(p.get(k), q.get(k), `${path}.${Number.isFinite(+k) ? '*' : k}`);
  };
  for (const practice of [1, 4, 5, 9]) {
    const old = new Journey(4, { practice });
    old.begin();
    for (let k = 0; k < 400; k++) old.step();
    const theirs = structuredClone(keep.keepJourney(old));
    compare(theirs, structuredClone(keepJourney(openJourney(theirs))), '');
  }
  assert.deepEqual([...lost].slice(0, 20), []);
});

test('a journey begun here opens in the played build and goes on', { skip }, async () => {
  const keep = await load('src/campaign/keep.js');
  for (const practice of [null, 1, 4, 5, 9]) {
    const now = new Days(4, { practice });
    now.begin();
    adopt(now);
    for (let k = 0; k < 900 && !now.over; k++) now.step();
    const old = keep.openJourney(structuredClone(keepJourney(now)));
    assert.equal(old.isMet(), now.met);
    assert.equal(old.world.digest(), now.world.digest(), `day ${practice}`);
    // That build's page says what its screen shows before every step; here nobody asks.
    Object.assign(old.world, { view: { x: old.me.x, y: old.me.y, hw: 16, hh: 10 }, fallback: { hw: 16, hh: 10 } });
    for (let k = 0; k < 600; k++) old.step();
    assert.ok(old.world.finite());
  }
});

test('every storey of a building kept by the played build comes with it', { skip }, async () => {
  const { Journey } = await load('src/campaign/run.js'), keep = await load('src/campaign/keep.js'), { journey } = await load('src/campaign/journey.js');
  let seed = 1;
  while (!journey(seed).days.some((d) => d.building)) seed++;
  const old = new Journey(seed, { practice: journey(seed).days.findIndex((d) => d.building) + 1 });
  old.begin();
  old.me.x = old.g.on.x;
  old.me.y = old.g.on.y;
  old.use();
  assert.equal(old.floor, 1);
  const now = openJourney(structuredClone(keep.keepJourney(old)));
  assert.equal(now.storeys.size, 2);
  now.me.x = now.g.back.x;
  now.me.y = now.g.back.y;
  const had = now.world.items.ownedBy(now.me).length;
  const back = keep.openJourney(structuredClone(keepJourney(now)));
  assert.equal(back.storeys.size, 2);
  assert.equal(back.isMet(), now.met);
  now.use();
  assert.equal(now.floor, 0);
  assert.equal(now.world.items.ownedBy(now.me).length, had);
});

test('a save made while a wall is coming down loses none of it, in either build', { skip }, async () => {
  const keep = await load('src/campaign/keep.js');
  const now = new Days(4, { practice: 5 });
  now.begin();
  const { r } = now.g.rooms[0].zones.find((z) => z.inside);
  explode(now.world, { x: r[0] + 0.6, y: (r[1] + r[3]) / 2, z: 0.3, charge: 0.5, fragments: 800 });
  let asked = false;
  for (let k = 0; k < 60 && !(asked = now.world.asking !== null); k++) now.step();
  assert.ok(asked, 'nothing came loose');
  const kept = keepJourney(now);
  for (const s of [openJourney(structuredClone(kept)), keep.openJourney(structuredClone(kept))]) {
    for (let k = 0; k < 600; k++) s.step();
    assert.ok(s.world.finite());
    assert.equal(s.world.falling.length, 0);
    assert.equal(s.world.loosened.size ?? s.world.loosened.length, 0);
  }
});

test('opening a save, or failing to, leaves the save as it was', { skip }, async () => {
  const { Journey } = await load('src/campaign/run.js'), keep = await load('src/campaign/keep.js');
  const data = structuredClone(keep.keepJourney(new Journey(3))), before = structuredClone(data);
  openJourney(data);
  assert.deepEqual(data, before);
  const broken = { ...data, floor: 7 };
  assert.throws(() => openJourney(broken));
  assert.deepEqual(data, before);
});
