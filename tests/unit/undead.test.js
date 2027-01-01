// The dead who walk.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hurt } from '../../src/sim/health.js';
import { addUndead } from '../../src/sim/undead.js';
import { ofKind } from '../../src/data/catalogue.js';
import { Rng } from '../../src/core/rng.js';
import { hold } from '../../src/sim/items.js';
import { makeGun } from '../../src/sim/loadout.js';
import { World } from '../../src/sim/world.js';

const field = (kind, x = 30) => {
  const w = new World({ w: 80, h: 40, seed: 5 });
  w.ready();
  const me = w.add({ team: 'player', x: 20, y: 20, player: true }), z = addUndead(w, { x, y: 20, id: 5000, seed: 1, kind });
  return { w, me, z };
};
const run = (w, s, each = () => {}) => { for (let k = 0; k < s * 60; k++) { each(k); w.step(); } };

test('one of the dead sees somebody near, comes, and tears at them', () => {
  for (const kind of ['shambler', 'runner']) {
    const { w, me, z } = field(kind);
    z.face = Math.PI;
    let at = null;
    run(w, 15, (k) => { if (at === null && Math.hypot(z.x - me.x, z.y - me.y) < 1.2) at = k / 60; });
    assert.ok(at !== null, `${kind} never came`);
    assert.ok(kind === 'runner' ? at < 5 : at > 4, `${kind} came in ${at} s`);
    assert.ok(me.hp < 90 && me.wounds.length > 0, `${kind} did nothing to them: ${me.hp}`);
    assert.ok(w.finite());
  }
});

test('blows stop them by the head, by the body hardly, and nothing makes them bleed or afraid', () => {
  const { w, z } = field('shambler', 70);
  for (let k = 0; k < 3; k++) hurt(w, z, { damage: 35, part: 'torso' });
  assert.equal(z.state, 'up');
  assert.equal(z.wounds.length, 0);
  assert.equal(z.suppressed, 0);
  hurt(w, z, { damage: 45, part: 'head' });
  assert.equal(z.state, 'dead');
});

test('one bullet of any gun ends one of the dead, wherever it hits, unless a plate stops it', () => {
  for (const d of ofKind('gun')) for (const kind of ['shambler', 'runner']) {
    const { w, me, z } = field(kind, 24);
    z.mind = null;
    hold(w, me, makeGun(w, new Rng(2), d, 0.5).gun);
    Object.assign(me.intent, { aimX: z.x, aimY: z.y });
    run(w, 1);
    let hits = 0;
    for (let k = 0; k < 600 && hits === 0; k++) {
      me.intent.trigger = k % 40 < 2;
      w.step();
      hits += w.events.filter((e) => e.kind === 'wounded' && e.person === z.id).length;
    }
    assert.ok(hits > 0 && z.state === 'dead', `${d.name}, ${kind}: ${hits} hits, ${z.hp} left`);
  }
  for (const part of ['head', 'torso', 'pelvis', 'forearmL', 'footR']) for (const stopped of [false, true]) {
    const { w, z } = field('undead_soldier');
    hurt(w, z, { damage: 6, part, gun: 'gun', stopped });
    assert.equal(z.state === 'dead', !stopped, `${part}, ${stopped ? 'stopped' : 'through'}`);
  }
  // The living are not so easily ended.
  const { w, me } = field('shambler');
  hurt(w, me, { damage: 20, part: 'torso', gun: 'gun' });
  assert.equal(me.state, 'up');
});

test('a shot is gone after from far off, and one another is left alone', () => {
  const { w, me, z } = field('shambler', 70), y = addUndead(w, { x: 71, y: 20, id: 5001, seed: 1, kind: 'shambler' });
  me.x = 10;
  run(w, 2);
  const from = z.x;
  w.step();
  w.events.push({ kind: 'shot', x: 10, y: 20, z: 1.4, by: me.id, db: 160, step: w.steps });
  // As a step would tell of it.
  return import('../../src/sim/hearing.js').then(({ hear }) => {
    hear(w);
    run(w, 12);
    assert.ok(z.x < from - 8, `it went from ${from.toFixed(1)} to ${z.x.toFixed(1)}`);
    assert.ok(z.hp === 100 && y.hp === 100);
  });
});

test('one that was a soldier shoots, and comes on with its hands when it has nothing left to shoot', () => {
  const { w, me, z } = field('undead_soldier', 34);
  z.face = Math.PI;
  let shots = 0;
  run(w, 12, () => { Object.assign(me, { hp: 1e6, wounds: [], state: 'up' }); shots += w.events.filter((e) => e.kind === 'shot' && e.by === z.id).length; });
  assert.ok(shots > 2, `${shots} shots`);
  for (const i of w.items.ownedBy(z)) if (i.rounds) i.rounds = [];
  for (const i of w.items.ownedBy(z)) { if (i.chamber) i.chamber = null; if (i.def.startsWith('ammo.')) w.items.drop(i); }
  run(w, 25, () => { Object.assign(me, { hp: 1e6, wounds: [], state: 'up' }); });
  assert.ok(Math.hypot(z.x - me.x, z.y - me.y) < 1.6, `stands ${Math.hypot(z.x - me.x, z.y - me.y).toFixed(1)} m off`);
});
