// The land, kept and opened again.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { keepLand, openLand } from '../../src/land/keep.js';
import { SMALL } from '../../src/land/plan.js';
import { Walk } from '../../src/land/walk.js';
import { dropAt } from '../../src/sim/items.js';
import { MAT } from '../../src/sim/materials.js';

const go = (s, n, x = 0) => {
  for (let k = 0, at = s.me.x; k < n; k++) {
    at += x;
    Object.assign(s.me, { hp: 1e6, wounds: [], state: 'up' });
    if (x) s.me.x = at;
    s.step();
  }
};
const people = (s) => [...s.world.people, ...[...s.asleep.values()].flat().map((e) => e.p)].map((p) => [p.id, p.x, p.y, p.state]).sort((a, b) => a[0] - b[0]);

test('a land kept half way through a step of the window goes on as if it never was', (t) => {
  const s = new Walk({ seed: 3 }), { x, y } = s.me, { vox } = s.world, way = x < s.land.w / 2 ? 0.1 : -0.1;
  vox.box(x + 2, y + 1, 0, x + 4, y + 1.3, 2, MAT.brick);
  vox.box(x + 2.8, y + 1, 0.5, x + 3.2, y + 1.3, 1.5, 0);
  const bag = s.world.items.make('pack.small');
  dropAt(s.world, bag, x + 2, y + 0.5);
  for (let k = 0; k < 40 && !s.world.sliding; k++) go(s, 30, way);
  assert.ok(s.world.sliding, 'the window never moved');
  const began = performance.now(), kept = structuredClone(keepLand(s)), took = performance.now() - began, o = openLand(kept);
  t.diagnostic(`KEEP ${took.toFixed(0)} ms, ${kept.tiles.size} tiles, ${([...kept.tiles.values()].reduce((n, q) => n + q.vox.index.byteLength + q.vox.store.byteLength + q.ground.byteLength + q.roof.byteLength, 0) / 1e6).toFixed(2)} MB of ground`);
  assert.equal(s.world.sliding, false);
  assert.deepEqual(people(o), people(s));
  assert.equal(o.me.id, s.me.id);
  assert.equal(o.world.vox.at(x + 3, y + 1.1, 1), 0, 'the hole is mended');
  assert.equal(o.world.vox.at(x + 2.3, y + 1.1, 1), MAT.brick, 'the wall is gone');
  assert.deepEqual({ ...o.world.items.get(bag.id).place }, { ...bag.place });
  for (let k = 0; k < 20; k++) {
    go(s, 30, way);
    go(o, 30, way);
    assert.deepEqual(people(o), people(s), `apart after ${(k + 1) * 30} steps`);
  }
  assert.equal(o.life.rng.s, s.life.rng.s);
  assert.equal(o.life.away.length, s.life.away.length);
});

test('who died stays dead, and another goes on in the same land', () => {
  const s = new Walk({ seed: 3 });
  go(s, 5);
  s.me.hp = 0;
  for (let k = 0; k < 60 && !s.over; k++) s.step();
  assert.equal(s.over, 'dead');
  const o = openLand(structuredClone(keepLand(s))), was = o.me.id;
  assert.equal(o.me.state, 'dead');
  o.another();
  assert.notEqual(o.me.id, was);
  assert.equal(o.over, null);
  assert.ok(o.clock < 1);
  go(o, 60);
  assert.ok(o.world.person(was), 'the dead one is gone');
  assert.equal(o.me.state, 'up');
});

test('a land kept before it grew, and before towns gathered themselves, still opens as it was', () => {
  const kept = structuredClone(keepLand(new Walk({ seed: 3, size: SMALL })));
  delete kept.life.gathered;
  delete kept.size;
  const o = openLand(kept);
  assert.equal(o.life.towns.length, 6);
  o.life.towns.forEach((q) => { q.at = 0; });
  go(o, 40);
  assert.ok(o.life.away.length > 0, 'nobody set out');
});

test('a land from another version is refused', () => {
  assert.throws(() => openLand({ format: 0 }), /another version/);
});
