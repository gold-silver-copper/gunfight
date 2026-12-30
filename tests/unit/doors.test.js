import assert from 'node:assert/strict';
import { test } from 'node:test';
import { keepJourney, openJourney } from '../../src/campaign/keep.js';
import { Days } from '../../src/modes/days.js';
import { handle, hang, hitDoor, tear } from '../../src/sim/doors.js';
import { die } from '../../src/sim/health.js';
import { hold } from '../../src/sim/items.js';
import { World } from '../../src/sim/world.js';

function start(id = 'grenade.frag') {
  const world = new World({ w: 20, h: 20, seed: 4 });
  const door = hang(world, { x: 7, y: 9.5, a: Math.PI / 2, length: 1 });
  world.ready();
  const me = world.add({ team: 'player', x: 6, y: 10, player: true });
  me.intent.aimX = 16;
  me.intent.aimY = 10;
  const item = world.items.make(id);
  hold(world, me, item);
  me.intent.act = { do: 'interact' };
  world.step();
  assert.equal(me.task.kind, 'rig');
  assert.ok(me.task.slow < 1);
  assert.ok(world.events.some((e) => e.db === 52));
  return { world, door, me, item };
}

function run(world, steps) {
  for (let i = 0; i < steps; i++) world.step();
}

function one({ world, item }) {
  assert.equal(world.items.list.size, 1);
  assert.equal(world.items.get(item.id), item);
  const places = [...world.people.map((p) => p.hands), ...world.doors.map((d) => d.grenade), ...world.thrown.map((t) => t.item)];
  if (item.place?.at === 'floor') places.push(item);
  assert.equal(places.filter((i) => i === item).length, 1);
}

function rig(id) {
  const room = start(id), { world, door, me, item } = room;
  run(world, 69);
  assert.equal(me.hands, item);
  one(room);
  run(world, 4);
  assert.equal(me.hands, null);
  assert.equal(door.grenade, item);
  assert.equal(item.place.in, door);
  one(room);
  return room;
}

test('moving away or a moving leaf breaks off the work without letting go', () => {
  for (const move of [true, false]) {
    const room = start(), { world, me, door, item } = room;
    if (move) me.x -= 0.5;
    else handle(world, me, door);
    run(world, 75);
    assert.equal(me.task, null);
    assert.equal(me.hands, item);
    one(room);
  }
});

test('death while rigging leaves the grenade on the ground', () => {
  const room = start(), { world, me, item } = room;
  die(world, me);
  assert.equal(item.place.at, 'floor');
  one(room);
});

test('a second use takes the same grenade back after a second, empty handed or with a gun', () => {
  for (const gun of [false, true]) {
    const room = rig(), { world, me, door, item } = room;
    run(world, 95);
    if (gun) hold(world, me, world.items.make('gun.maple_m4'));
    me.intent.act = { do: 'interact' };
    run(world, 58);
    assert.equal(me.task.kind, 'unrig');
    assert.equal(door.grenade, item);
    run(world, 4);
    assert.equal(door.grenade, null);
    assert.equal(me.hands, item);
    if (!gun) one(room);
  }
});

test('a swing before arming is safe and a torn leaf drops the grenade intact', () => {
  const room = rig(), { world, me, door, item } = room;
  handle(world, me, door);
  run(world, 85);
  assert.ok(Math.abs(door.swing) > 0.35);
  assert.equal(door.grenade, item);
  tear(world, door);
  assert.equal(item.place.at, 'floor');
  one(room);
});

for (const player of [true, false]) test(`opening a rigged door hurts the ${player ? 'player' : 'enemy'} who opens it, after the fuse`, () => {
  const room = rig(), { world, me, door, item } = room;
  run(world, 90);
  if (!player) me.x = 2;
  const opener = player ? me : world.add({ team: 'hostile', x: 8, y: 10 });
  handle(world, opener, door);
  for (let i = 0; i < 20 && !world.thrown.length; i++) world.step();
  assert.ok(world.events.some((e) => e.kind === 'clink' && e.db === 62));
  assert.equal(world.thrown[0].item, item);
  assert.ok(world.thrown[0].live);
  assert.ok(Math.abs(door.swing) > 0.35);
  one(room);
  run(world, 50);
  assert.equal(opener.hp, 100);
  one(room);
  run(world, 6);
  assert.ok(opener.hp < 100);
  assert.equal(world.items.get(item.id), null);
  assert.equal(world.thrown.length, 0);
});

test('shooting a patch away or tearing off the leaf trips a smoke grenade once', () => {
  for (const shot of [true, false]) {
    const room = rig('grenade.smoke'), { world, door, item } = room;
    run(world, 90);
    if (shot) {
      hitDoor(world, door, 16, 32, 1800);
      assert.equal(door.gone, false);
      assert.equal(world.thrown[0].item, item);
    }
    tear(world, door);
    assert.equal(world.thrown[0].fuse, 0.5);
    one(room);
    run(world, 32);
    assert.equal(world.smokes.length, 1);
    assert.equal(world.items.get(item.id), null);
  }
});

test('a journey keeps the hands at the door, then the grenade on it', () => {
  const days = new Days(12), room = start();
  days.g.world = room.world;
  const halfway = openJourney(keepJourney(days));
  assert.equal(halfway.me.task.door, room.door.id);
  assert.deepEqual(halfway.me.task.target, room.me.task.target);
  run(halfway.world, 75);
  const { world } = openJourney(keepJourney(halfway));
  const door = world.doors[0], item = world.items.get(room.item.id);
  assert.equal(door.grenade, item);
  assert.equal(item.place.in, door);
  one({ world, item });
  run(world, 90);
  tear(world, door);
  assert.equal(world.thrown[0].item, item);
  one({ world, item });
});

test('a rigged door is taken off only from the side it hangs on', () => {
  const { world, me, door, item } = rig();
  run(world, 95);
  // Round to the blind side, and facing it.
  Object.assign(me, { x: 7.8, face: Math.PI });
  Object.assign(me.intent, { aimX: 0, aimY: 10 });
  assert.equal(world.doorNear(me), door);
  me.intent.act = { do: 'interact' };
  world.step();
  assert.notEqual(me.task?.kind, 'unrig');
  run(world, 20);
  assert.ok(Math.abs(door.swing) > 0.35 && world.thrown.some((t) => t.item === item), 'it did not swing and set it off');
});

test('wherever a door can be reached from, it can be rigged from', () => {
  const world = new World({ w: 20, h: 20, seed: 4 });
  hang(world, { x: 7, y: 9.5, a: Math.PI / 2, length: 1 });
  world.ready();
  const me = world.add({ team: 'player', x: 6.5, y: 11.3, player: true, face: -1.2 });
  Object.assign(me.intent, { aimX: 7.2, aimY: 9.4 });
  hold(world, me, world.items.make('grenade.frag'));
  assert.ok(world.doorNear(me));
  me.intent.act = { do: 'interact' };
  run(world, 90);
  assert.ok(world.doors[0].grenade, 'begun and broken off');
});

test('creeping through a door is quiet wherever it is pushed, and running is not', () => {
  const loudest = (pace, y) => {
    const world = new World({ w: 20, h: 20, seed: 4 });
    world.vox.box(7, 0, 0, 7.2, y - 0.6, 2.7, 1);
    hang(world, { x: 7, y: 9.5, a: Math.PI / 2, length: 1 });
    world.ready();
    const me = world.add({ team: 'player', x: 6, y, player: true });
    Object.assign(me.intent, { aimX: 16, aimY: y, walkX: 1, pace });
    let db = 0;
    for (let k = 0; k < 150; k++) { world.step(); for (const e of world.events) if (e.kind === 'door') db = Math.max(db, e.db); }
    return db;
  };
  for (const y of [9.8, 10, 10.3]) assert.equal(loudest('creep', y), 42, `pushed at ${(y - 9.5).toFixed(1)} m`);
  assert.ok(loudest('run', 10) > 60);
});
