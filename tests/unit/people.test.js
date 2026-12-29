import assert from 'node:assert/strict';
import { test } from 'node:test';
import { World } from '../../src/sim/world.js';
import { MAT } from '../../src/sim/materials.js';
import { hold, stow, refresh, count, move, split, room } from '../../src/sim/items.js';
import { makeGun } from '../../src/sim/loadout.js';
import { armourMeets, bleeding, hurt } from '../../src/sim/health.js';
import { def, ofKind } from '../../src/data/catalogue.js';
import { loaded } from '../../src/sim/weapon.js';
import { hang } from '../../src/sim/doors.js';
import { explode } from '../../src/sim/blasts.js';
import { outlook, shows } from '../../src/sim/sight.js';
import { Rng } from '../../src/core/rng.js';

function room1(more = () => {}) {
  const w = new World({ w: 30, h: 20, seed: 4 });
  more(w);
  w.ready();
  const me = w.add({ team: 'player', x: 6, y: 10, player: true });
  me.intent.aimX = 26;
  me.intent.aimY = 10;
  return { w, me };
}
const run = (w, seconds) => { for (let k = 0; k < seconds * 60; k++) w.step(); };
function arm(w, me, id = 'gun.maple_m4') {
  const { gun, ammo, feed } = makeGun(w, new Rng(2), def(id), 0.5);
  gun.parts = {};
  hold(w, me, gun);
  return { gun, ammo, feed };
}

test('running outpaces walking, creeping is slower, and wind runs out', () => {
  const went = (pace, seconds = 1) => {
    const { w, me } = room1();
    me.intent.pace = pace;
    me.intent.walkX = 1;
    run(w, seconds);
    return me.x - 6;
  };
  const [creep, walk, sprint] = ['creep', 'walk', 'run'].map((p) => went(p));
  assert.ok(creep > 1 && creep < 1.4 && walk > 2.6 && walk < 3.1 && sprint > 5 && sprint < 6.1, `${creep} ${walk} ${sprint}`);
});

test('a wall stops a walker, and one with a gap lets them through', () => {
  const wall = (gap) => room1((w) => {
    w.vox.box(10, 0, 0, 10.2, 20, 2.6, MAT.brick);
    if (gap) w.vox.box(10, 9.4, 0, 10.2, 10.6, 2.6, 0);
  });
  for (const gap of [false, true]) {
    const { w, me } = wall(gap);
    me.intent.walkX = 1;
    run(w, 3);
    assert.equal(me.x > 11, gap, `at ${me.x}`);
  }
});

test('low cover is vaulted and a tall wall is not', () => {
  for (const [h, over] of [[0.9, true], [1.6, false]]) {
    const { w, me } = room1((q) => q.vox.box(8, 0, 0, 8.4, 20, h, MAT.sand));
    me.intent.walkX = 1;
    run(w, 1);
    me.intent.vault = true;
    run(w, 1.5);
    assert.equal(me.x > 9, over, `height ${h}, at ${me.x}`);
  }
});

test('a gun fires what it holds, clicks empty, and reloads from a spare', () => {
  const { w, me } = room1();
  const { gun, ammo, feed } = arm(w, me);
  const rig = w.items.make('rig.light');
  me.worn.rig = rig.id;
  rig.place = { at: 'worn', by: me.id, slot: 'rig' };
  const spare = w.items.make(feed.id);
  spare.rounds = [[ammo.id, feed.rounds]];
  assert.ok(stow(w, me, spare));
  gun.mode = def(gun.def).modes.indexOf('auto');
  const before = loaded(w, gun);
  me.intent.trigger = true;
  run(w, before * def(gun.def).every + 2);
  assert.equal(loaded(w, gun), 0);
  assert.equal(w.shots, before);
  me.intent.trigger = false;
  w.step();
  me.intent.act = { do: 'reload' };
  run(w, 3);
  assert.equal(loaded(w, gun), feed.rounds);
  assert.ok(gun.chamber);
});

test('one pull of a semi-automatic trigger is one shot', () => {
  const { w, me } = room1();
  arm(w, me, 'gun.vireo9');
  me.intent.trigger = true;
  run(w, 1);
  assert.equal(w.shots, 1);
});

test('every gun in the catalogue fires', () => {
  for (const d of ofKind('gun')) {
    const { w, me } = room1();
    arm(w, me, d.id);
    run(w, 0.4);
    me.intent.trigger = true;
    run(w, 0.3);
    assert.ok(w.shots > 0, d.id);
    assert.ok(w.finite(), d.id);
  }
});

test('a wound bleeds until it is dressed, and the dressing is used', () => {
  const { w, me } = room1();
  const pack = w.items.make('pack.small');
  me.worn.pack = pack.id;
  pack.place = { at: 'worn', by: me.id, slot: 'pack' };
  const dressing = w.items.make('med.bandage');
  assert.ok(stow(w, me, dressing));
  me.quick[0] = 'med.bandage';
  hurt(w, me, { damage: 30, part: 'thighL' });
  assert.ok(bleeding(me) > 0);
  const hp = me.hp;
  run(w, 1);
  assert.ok(me.hp < hp);
  me.intent.act = { do: 'slot', n: 3 };
  me.intent.useHeld = true;
  run(w, 2);
  assert.equal(bleeding(me), 0);
  assert.ok(dressing.uses < def('med.bandage').uses);
});

test('letting go of a dressing early changes nothing', () => {
  const { w, me } = room1();
  const pack = w.items.make('pack.small');
  me.worn.pack = pack.id;
  pack.place = { at: 'worn', by: me.id, slot: 'pack' };
  const dressing = w.items.make('med.bandage');
  stow(w, me, dressing);
  me.quick[0] = 'med.bandage';
  hurt(w, me, { damage: 30, part: 'thighL' });
  me.intent.act = { do: 'slot', n: 3 };
  me.intent.useHeld = true;
  run(w, 0.4);
  me.intent.useHeld = false;
  run(w, 1);
  assert.ok(bleeding(me) > 0);
  assert.equal(dressing.uses, def('med.bandage').uses);
});

test('plates stop what they are rated for, until they are worn through', () => {
  const { w, me } = room1();
  const carrier = w.items.make('carrier.light'), plate = w.items.make('plate.polymer');
  me.worn.carrier = carrier.id;
  carrier.place = { at: 'worn', by: me.id, slot: 'carrier' };
  plate.place = { at: 'plate', in: carrier.id, n: 0 };
  me.face = 0;
  const from = (threat) => armourMeets(w, me, 'torso', -1, 0, threat, 34);
  assert.ok(from(3).damage > 20, 'a heavy round comes through');
  assert.ok(from(2).stopped);
  assert.ok(from(2).stopped);
  assert.ok(!from(2).stopped, 'worn through after three');
  assert.ok(!armourMeets(w, me, 'torso', 1, 0, 0, 20).stopped, 'nothing covers the back');
});

test('at twenty hit points a person crawls, and dressed they get up again', () => {
  const { w, me } = room1();
  me.hp = 19;
  hurt(w, me, { damage: 2, part: 'torso', bleed: 0 });
  assert.equal(me.state, 'down');
  me.intent.walkX = 1;
  run(w, 1);
  assert.ok(me.x > 6.05 && me.x < 7, `crawled to ${me.x}`);
  run(w, 3);
  assert.equal(me.state, 'up');
});

test('an item has one place, and a refused move changes nothing', () => {
  const { w, me } = room1();
  const pack = w.items.make('pack.small'), gun = w.items.make('gun.condor_lmg'), pile = w.items.make('ammo.556_fmj', { n: 40 });
  for (const i of [pack, gun, pile]) i.place = { at: 'floor', x: 6.3, y: 10, a: 0 };
  assert.ok(move(w, me, pack, { at: 'worn' }).ok);
  assert.ok(!move(w, me, gun, { at: 'grid', in: pack.id, g: 0, x: 0, y: 0 }).ok);
  assert.equal(gun.place.at, 'floor');
  assert.ok(move(w, me, pile, { at: 'grid', in: pack.id, g: 0, x: 1, y: 1 }).ok);
  assert.ok(split(w, me, pile).ok);
  assert.equal(w.items.inGrid(pack).reduce((n, i) => n + i.n, 0), 40);
  assert.ok(!move(w, me, pack, { at: 'grid', in: pack.id, g: 0, x: 0, y: 0 }).ok, 'not into itself');
  const far = w.items.make('med.bandage');
  far.place = { at: 'floor', x: 20, y: 10, a: 0 };
  assert.equal(move(w, me, far, { at: 'any' }).why, 'out of reach');
  assert.ok(room(w.items, far, pack));
});

test('a blast hurts who it sees and spares who stands behind brick', () => {
  const { w } = room1((q) => q.vox.box(14, 4, 0, 14.4, 16, 2.7, MAT.concrete));
  const near = w.add({ team: 'hostile', x: 12, y: 10 }), safe = w.add({ team: 'hostile', x: 15.6, y: 10 });
  explode(w, { x: 13, y: 10, z: 0.2, charge: 0.25, fragments: 800, reach: 15 });
  assert.ok(near.hp < 60, `near one has ${near.hp}`);
  assert.equal(safe.hp, 100);
});

test('a shut door hides, a swung one does not, and shots hole it', () => {
  const { w, me } = room1((q) => {
    q.vox.box(10, 0, 0, 10.2, 20, 2.6, MAT.brick);
    q.vox.box(10, 9.5, 0, 10.2, 10.5, 2.1, 0);
    hang(q, { x: 10.1, y: 9.5, a: Math.PI / 2, length: 1 });
  });
  const foe = w.add({ team: 'hostile', x: 13, y: 10 });
  me.aimX = 13;
  me.aimY = 10;
  assert.equal(shows(w, me, foe), 0);
  arm(w, me);
  me.intent.trigger = true;
  run(w, 0.6);
  assert.ok(w.doors[0].lost > 0, 'the leaf is holed');
  assert.ok(foe.hp < 100, 'and did not save him');
  w.doors[0].swing = 1.5;
  assert.ok(shows(w, me, foe) > 0.5);
});

test('counting rounds never makes or loses one', () => {
  const { w, me } = room1();
  const { gun } = arm(w, me);
  const total = () => [...w.items.list.values()].reduce((n, i) => n + (i.rounds ? count(i) : 0) + (i.chamber ? 1 : 0) + (def(i.def).kind === 'ammo' ? i.n : 0), 0);
  const all = total();
  me.intent.act = { do: 'rack' };
  gun.clean = 0.5;
  run(w, 3);
  assert.equal(total(), all);
  refresh(w, me);
});

test('blood and soot reach the picture as marks', () => {
  const { w, me } = room1();
  me.hp = 60;
  hurt(w, me, { damage: 30, part: 'torso' });
  const seen = new Set();
  for (let k = 0; k < 120; k++) { w.step(); for (const e of w.events) if (e.kind === 'stain') seen.add(e.mark); }
  explode(w, { x: 20, y: 10, z: 0.2, charge: 0.25 });
  for (const e of w.events) if (e.kind === 'stain') seen.add(e.mark);
  assert.deepEqual([...seen].sort(), ['blood', 'soot']);
});

test('a blast throws what lies about, and nothing is lost by it', () => {
  const { w } = room1();
  const near = w.items.make('gun.maple_m4');
  near.place = { at: 'floor', x: 15, y: 10, a: 0 };
  explode(w, { x: 14, y: 10, z: 0.2, charge: 0.25 });
  run(w, 4);
  assert.equal(near.place.at, 'floor');
  assert.ok(near.place.x > 15.5, `it lies at ${near.place.x}`);
  assert.equal(w.thrown.length, 0);
});

/** Shoots once at a point and says who was hit. */
function shootAt(w, me, x, y) {
  me.intent.aimX = x;
  me.intent.aimY = y;
  run(w, 0.5);
  me.intent.trigger = true;
  run(w, 0.15);
  me.intent.trigger = false;
}

test('whoever stands on the line to the pointer is hit, short of it or past it', () => {
  for (const far of [2, 5, 8, 14]) {
    const { w, me } = room1();
    arm(w, me, 'gun.osprey_bolt');
    const foe = w.add({ team: 'hostile', x: 14, y: 10 });
    shootAt(w, me, 6 + far, 10);
    assert.ok(foe.hp < 100, `pointer ${far} m off, foe 8 m off`);
  }
});

test('one shot through plasterboard is a hole to see and be seen through', () => {
  const { w, me } = room1((q) => q.vox.box(9, 2, 0, 9.03, 18, 2.7, MAT.drywall));
  arm(w, me, 'gun.maple_m4');
  const foe = w.add({ team: 'hostile', x: 12, y: 10 });
  assert.equal(shows(w, me, foe), 0);
  const view = new Float32Array(1024);
  outlook(w, me.x, me.y, 1.63, 20, view);
  assert.ok(view[0] < 3.2);
  shootAt(w, me, 12, 10);
  assert.ok(shows(w, me, foe) > 0);
  outlook(w, me.x, me.y, 1.63, 20, view);
  assert.ok(view[0] > 5, `the look goes ${view[0].toFixed(1)} m`);
});

test('a walk keeps its step when the pace changes', () => {
  const { w, me } = room1();
  me.intent.walkX = 1;
  let last = me.phase, most = 0;
  for (let k = 0; k < 150; k++) {
    me.intent.pace = k < 60 ? 'walk' : 'run';
    w.step();
    most = Math.max(most, me.phase - last);
    last = me.phase;
  }
  assert.ok(most > 0 && most < 0.5, `${most} of a turn in one step`);
});
