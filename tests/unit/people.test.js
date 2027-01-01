import assert from 'node:assert/strict';
import { test } from 'node:test';
import { World } from '../../src/sim/world.js';
import { MAT } from '../../src/sim/materials.js';
import { hold, stow, refresh, count, move, put, split, room, wear } from '../../src/sim/items.js';
import { makeGun } from '../../src/sim/loadout.js';
import { armourMeets, bleeding, hurt } from '../../src/sim/health.js';
import { def, ofKind } from '../../src/data/catalogue.js';
import { loaded } from '../../src/sim/weapon.js';
import { hang } from '../../src/sim/doors.js';
import { explode } from '../../src/sim/blasts.js';
import { outlook, shows, sightOf } from '../../src/sim/sight.js';
import { Lay } from '../../src/map/lay.js';
import { giveMind } from '../../src/sim/bots.js';
import { noise, wallLoss } from '../../src/sim/hearing.js';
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

test('nobody squeezes in where they are too wide for, straight or along a wall, and so nobody is caught there', () => {
  for (const [wide, through] of [[0.375, false], [0.5, true]]) for (const aslant of [0, -0.3, -0.6, -1, -1.6]) for (const pace of ['walk', 'run']) {
    // A passage 2 m long, one wall of which begins before the other.
    const { w, me } = room1((q) => { q.vox.box(6, 0, 0, 10, 10, 2, MAT.brick); q.vox.box(8, 10 + wide, 0, 10, 20, 2, MAT.brick); });
    const l = Math.hypot(1, aslant), what = `${wide} m wide, aslant ${aslant}, at a ${pace}`;
    me.y = 10 + wide / 2;
    Object.assign(me.intent, { walkX: 1 / l, walkY: aslant / l, pace });
    run(w, 6);
    if (through) { assert.ok(me.x > 10, `${what}: at ${me.x.toFixed(2)}`); continue; }
    assert.ok(me.x < 8, `${what}: in it at ${me.x.toFixed(2)}`);
    Object.assign(me.intent, { walkX: -1, walkY: 0 });
    run(w, 1);
    assert.ok(me.x < 7.3, `${what}: caught in it`);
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
  wear(me, rig);
  const spare = w.items.make(feed.id);
  spare.rounds = [[ammo.id, feed.rounds]];
  assert.ok(stow(w, me, spare));
  gun.mode = def(gun.def).modes.indexOf('auto');
  const before = loaded(gun);
  me.intent.trigger = true;
  run(w, before * def(gun.def).every + 2);
  assert.equal(loaded(gun), 0);
  assert.equal(w.shots, before);
  me.intent.trigger = false;
  w.step();
  me.intent.act = { do: 'reload' };
  run(w, 3);
  assert.equal(loaded(gun), feed.rounds);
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
  wear(me, pack);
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
  wear(me, pack);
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
  wear(me, carrier);
  put(plate, { at: 'plate', in: carrier, n: 0 });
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
  for (const i of [pack, gun, pile]) put(i, { at: 'floor', x: 6.3, y: 10, a: 0 });
  assert.ok(move(w, me, pack, { at: 'worn' }).ok);
  assert.ok(!move(w, me, gun, { at: 'grid', in: pack, g: 0, x: 0, y: 0 }).ok);
  assert.equal(gun.place.at, 'floor');
  assert.ok(move(w, me, pile, { at: 'grid', in: pack, g: 0, x: 1, y: 1 }).ok);
  assert.ok(split(w, me, pile).ok);
  assert.equal(w.items.inGrid(pack).reduce((n, i) => n + i.n, 0), 40);
  assert.ok(!move(w, me, pack, { at: 'grid', in: pack, g: 0, x: 0, y: 0 }).ok, 'not into itself');
  const far = w.items.make('med.bandage');
  put(far, { at: 'floor', x: 20, y: 10, a: 0 });
  assert.equal(move(w, me, far, { at: 'any' }).why, 'out of reach');
  assert.ok(room(w.items, far, pack));
});

test('a heap in the hands is not split, and what is drawn after it stays in hand', () => {
  const { w, me } = room1();
  const pile = w.items.make('ammo.556_fmj', { n: 40 }), gun = w.items.make('gun.maple_m4');
  hold(w, me, pile);
  assert.ok(!split(w, me, pile).ok);
  assert.equal(pile.n, 40);
  assert.equal(me.hands, pile);
  put(pile, { at: 'floor', x: 6, y: 10, a: 0 });
  assert.equal(me.hands, null);
  hold(w, me, gun);
  w.items.drop(pile);
  assert.equal(me.hands, gun);
  assert.ok(me.held);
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
  for (let k = 0; k < 120; k++) { w.step(); for (const q of w.stains) seen.add(q.kind); }
  explode(w, { x: 20, y: 10, z: 0.2, charge: 0.25 });
  for (const q of w.stains) seen.add(q.kind);
  assert.deepEqual([...seen].sort(), ['blood', 'soot']);
});

test('a blast throws what lies about, and nothing is lost by it', () => {
  const { w } = room1();
  const near = w.items.make('gun.maple_m4');
  put(near, { at: 'floor', x: 15, y: 10, a: 0 });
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

test('a leg shot brings a man to a knee and a near blast knocks him flat; he gets up from both', () => {
  for (const [name, low, strike] of [
    ['a leg shot', 0.9, (w, p) => hurt(w, p, { damage: 34, part: 'thighL', dx: 1, dy: 0, bleed: 0 })],
    ['a blast', 1.5, (w, p) => explode(w, { x: p.x - 1.9, y: p.y, z: 0.3, charge: 0.25 })],
  ]) {
    const { w } = room1(), foe = w.add({ team: 'hostile', x: 14, y: 10 });
    foe.intent.aimX = 24;
    foe.intent.aimY = 10;
    run(w, 0.2);
    strike(w, foe);
    let most = 0;
    for (let k = 0; k < 60; k++) { w.step(); most = Math.max(most, foe.crouch); }
    assert.equal(foe.state, 'up', name);
    assert.ok(most > low, `${name}: only to ${most.toFixed(2)}`);
    run(w, 2.5);
    assert.ok(foe.crouch < 0.05, `${name}: still at ${foe.crouch.toFixed(2)}`);
  }
});

test('a hit rocks the body from its feet and lets it back, with no jump', () => {
  const { w } = room1();
  const foe = w.add({ team: 'hostile', x: 14, y: 10 });
  foe.intent.aimX = 24;
  foe.intent.aimY = 10;
  run(w, 0.2);
  const place = () => foe.parts[0].b[0] - foe.x, head = place(), from = foe.x;
  hurt(w, foe, { damage: 34, part: 'torso', dx: 1, dy: 0 });
  let last = place(), most = 0, far = 0;
  for (let k = 0; k < 60; k++) {
    w.step();
    const now = place();
    most = Math.max(most, Math.abs(now - last));
    far = Math.max(far, now - head);
    last = now;
  }
  assert.ok(far > 0.08 && far < 0.3, `the head goes ${far.toFixed(3)} m`);
  assert.ok(most < 0.12, `${most.toFixed(3)} m in one step`);
  assert.ok(foe.x - from > 0.1 && foe.x - from < 0.5, `driven back ${(foe.x - from).toFixed(2)} m`);
  assert.ok(Math.abs(last - head) < 0.02, `it comes back to within ${Math.abs(last - head).toFixed(3)} m`);
});

test('breaking into a run does not jerk the shoulders', () => {
  const { w, me } = room1();
  me.intent.walkX = 1;
  let last = null, most = 0;
  for (let k = 0; k < 120; k++) {
    me.intent.pace = k < 60 ? 'walk' : 'run';
    w.step();
    const ahead = me.parts[0].b[0] - me.x;
    if (last !== null) most = Math.max(most, Math.abs(ahead - last));
    last = ahead;
  }
  assert.ok(most < 0.03, `${most.toFixed(3)} m in one step`);
});

test('a kick shoves and staggers a man, and flings a shut door', () => {
  const { w, me } = room1();
  const foe = w.add({ team: 'hostile', x: 7, y: 10 });
  me.intent.act = { do: 'kick' };
  let staggered = false;
  for (let k = 0; k < 60; k++) { w.step(); staggered ||= foe.stagger > 0; }
  assert.ok(staggered);
  assert.ok(foe.x > 7.3, `he stands at ${foe.x.toFixed(2)}`);
  assert.ok(foe.hp < 100 && foe.hp > 85);

  const other = room1((q) => {
    q.vox.box(10, 0, 0, 10.2, 20, 2.6, MAT.brick);
    q.vox.box(10, 9.5, 0, 10.2, 10.5, 2.1, 0);
    hang(q, { x: 10.1, y: 9.5, a: Math.PI / 2, length: 1 });
  });
  other.me.x = 9.4;
  other.me.intent.act = { do: 'kick' };
  run(other.w, 1);
  assert.ok(Math.abs(other.w.doors[0].swing) > 0.6, `it swings ${other.w.doors[0].swing.toFixed(2)}`);
});

test('a bat hurts who is in reach and nobody else', () => {
  const { w, me } = room1();
  hold(w, me, w.items.make('melee.bat'));
  const near = w.add({ team: 'hostile', x: 7.1, y: 10 }), far = w.add({ team: 'hostile', x: 9, y: 10 });
  me.intent.act = { do: 'melee' };
  run(w, 0.6);
  assert.ok(near.hp < 70, `the near one has ${near.hp}`);
  assert.equal(far.hp, 100);
});

test('a lean looks round a corner that standing straight does not', () => {
  const { w, me } = room1((q) => q.vox.box(8, 0, 0, 8.3, 10.25, 2.7, MAT.concrete));
  me.x = 7.3;
  const foe = w.add({ team: 'hostile', x: 14, y: 10 });
  run(w, 0.3);
  assert.equal(shows(w, me, foe), 0);
  me.intent.lean = -1;
  run(w, 0.6);
  assert.ok(shows(w, me, foe) > 0, `leaning ${me.lean.toFixed(2)}`);
});

test('thrown smoke hides a man for a while and then does not', () => {
  const { w, me } = room1();
  const foe = w.add({ team: 'hostile', x: 22, y: 10 });
  hold(w, me, w.items.make('grenade.smoke'));
  me.intent.aimX = 14;
  run(w, 0.3);
  assert.ok(shows(w, me, foe) > 0);
  me.intent.trigger = true;
  run(w, 1);
  me.intent.trigger = false;
  run(w, 4);
  assert.equal(w.smokes.length, 1);
  assert.equal(shows(w, me, foe), 0);
  run(w, 24);
  assert.ok(shows(w, me, foe) > 0);
});

test('a drum of fuel shot open goes up', () => {
  const { w, me } = room1((q) => {
    const L = new Lay(30, 20);
    L.world = q;
    L.prop('drum', 14, 10);
  });
  arm(w, me);
  let fire = false;
  const watch = (seconds) => { for (let k = 0; k < seconds * 60; k++) { w.step(); fire ||= w.events.some((e) => e.kind === 'blast' && e.fuel); } };
  // Down at the drum, which stands lower than a gun is held.
  me.intent.aimX = 14;
  me.intent.aimZ = 0.45;
  watch(0.5);
  for (let shot = 0; shot < 4; shot++) {
    me.intent.trigger = true;
    watch(0.1);
    me.intent.trigger = false;
    watch(0.5);
  }
  assert.ok(fire);
});

test('dark and fog shorten sight, a torch gives some back, rain covers noise', () => {
  const { w, me } = room1();
  const day = sightOf(w, me).range, dry = noise(w, me);
  w.sky.fog = 0.95;
  assert.ok(sightOf(w, me).range < 15);
  w.sky.fog = 0;
  w.sky.daylight = 0;
  const night = sightOf(w, me).range;
  assert.ok(night < 6 && day > 60);
  me.torch = true;
  assert.ok(sightOf(w, me).range > night * 3);
  w.sky.rain = 1;
  assert.ok(noise(w, me) >= dry + 9);
});

test('concrete muffles more than board, and air not at all', () => {
  const loss = (m) => wallLoss(room1((q) => { if (m) q.vox.box(9, 0, 0, 9.1, 20, 2.7, MAT[m]); }).w, 6, 10, 1.6, 12, 10, 1);
  assert.equal(loss(null), 0);
  assert.ok(loss('drywall') > 5 && loss('concrete') > loss('drywall') + 15);
});

test('cornered, alone and out of rounds, a guard gives up his gun', () => {
  const { w, me } = room1((q) => {
    for (const b of [[3, 6, 10.7, 6.2], [3, 13.8, 10.7, 14], [3, 6, 3.2, 14], [10.5, 6, 10.7, 14]]) q.vox.box(b[0], b[1], 0, b[2], b[3], 2.7, MAT.concrete);
  });
  const foe = w.add({ team: 'hostile', x: 9, y: 10, face: Math.PI });
  const { gun } = arm(w, foe, 'gun.vireo9');
  gun.chamber = null;
  gun.mag.rounds = [];
  giveMind(w, foe, 'guard', { posture: 'guard' });
  run(w, 10);
  assert.ok(foe.surrendered);
  assert.equal(gun.place.at, 'floor');
  assert.equal(me.hp, 100);
});

test('an idle guard finds fresh blood and follows it', () => {
  // Whatever its number: each has its own turn to think.
  for (let extra = 0; extra < 4; extra++) {
    const { w } = room1((q) => q.vox.box(8, 0, 0, 8.3, 20, 2.7, MAT.concrete));
    for (let k = 0; k < extra; k++) w.nextId++;
    const foe = w.add({ team: 'hostile', x: 14, y: 10 });
    giveMind(w, foe, 'guard', { posture: 'guard' });
    [12.5, 14.5, 16.5].forEach((y, i) => w.trails.push({ x: 14, y, at: i * 0.1, of: 1, team: 'player' }));
    run(w, 11);
    assert.ok(foe.y > 14, `guard ${foe.id} is at ${foe.y.toFixed(1)}`);
  }
});

test('a grenade beside a drum of fuel sets it off', () => {
  const { w } = room1((q) => {
    const L = new Lay(30, 20);
    L.world = q;
    L.prop('drum', 18, 10);
  });
  explode(w, { x: 17.3, y: 10, z: 0.2, charge: 0.25, fragments: 800 });
  let fire = false;
  for (let k = 0; k < 90; k++) { w.step(); fire ||= w.events.some((e) => e.kind === 'blast' && e.fuel); }
  assert.ok(fire);
});
