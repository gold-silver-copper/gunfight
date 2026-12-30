// Light and dark: lamps shot out, and who shows from how far.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { World } from '../../src/sim/world.js';
import { hang } from '../../src/sim/doors.js';
import { MAT } from '../../src/sim/materials.js';
import { hold } from '../../src/sim/items.js';
import { makeGun } from '../../src/sim/loadout.js';
import { BEAM, HALF_BEAM, LAMPLIGHT, hidden, lights, outline, shows, sightOf, torchAt, torchesFor } from '../../src/sim/sight.js';
import { def } from '../../src/data/catalogue.js';
import { Rng } from '../../src/core/rng.js';
import { SKIES } from '../../src/map/ground.js';
import { QuickFight } from '../../src/modes/quick.js';
import { adopt, lead } from '../../src/modes/auto.js';
import { Host } from '../../src/link/host.js';
import { Camera } from '../../src/ui/camera.js';

const FAR = 25;
const run = (w, seconds) => { for (let k = 0; k < seconds * 60; k++) w.step(); };

/** Open ground under a sky, the player under a lamp of their own, and a foe `far` metres off who looks back. */
function ground(sky, { far = FAR, lamps = [], more = () => {} } = {}) {
  const w = new World({ w: 200, h: 20, seed: 4 });
  more(w);
  w.ready();
  w.sky = { ...SKIES[sky][1] };
  const me = w.add({ team: 'player', x: 6, y: 10, player: true }), foe = w.add({ team: 'hostile', x: 6 + far, y: 10, face: Math.PI });
  for (const [p, o] of [[me, foe], [foe, me]]) Object.assign(p.intent, { aimX: o.x, aimY: o.y });
  for (const x of lamps) w.addLamp(x, 10);
  return { w, me, foe };
}
function arm(w, p) {
  const { gun } = makeGun(w, new Rng(2), def('gun.maple_m4'), 0.5);
  gun.parts = {};
  hold(w, p, gun);
}
function pull(w, p) {
  p.intent.trigger = true;
  run(w, 0.05);
  p.intent.trigger = false;
}

test('a shot at a lamp puts it out, and a level one passes under it', () => {
  for (const far of [3, 6, 15]) for (const stance of ['stand', 'crouch']) {
    const { w, me } = ground('night', { far: 60, lamps: [6 + far] }), [lamp] = w.lamps, how = `${far} m off, ${stance}`;
    arm(w, me);
    me.intent.aimX = lamp.x;
    me.intent.stance = stance;
    run(w, 1);
    pull(w, me);
    run(w, 0.5);
    assert.ok(w.shots === 1 && lamp.on, `${how}: a level shot`);
    me.intent.aimZ = lamp.z;
    run(w, 1);
    me.intent.trigger = true;
    let glass = null;
    for (let k = 0; k < 12; k++) {
      w.step();
      me.intent.trigger = false;
      glass ??= w.events.find((e) => e.kind === 'broke' && e.m === MAT.glass);
    }
    assert.ok(!lamp.on && lamp.broken && glass?.lit, `${how}: a shot at it`);
  }
});

test('the pointer right on a lit lamp aims at it, unless a person or fuel is under it', () => {
  Object.assign(globalThis, { innerWidth: 1280, innerHeight: 800 });
  const { w, me, foe } = ground('night', { far: 12, lamps: [12] }), [lamp] = w.lamps;
  const camera = new Camera({ mouse: { inside: true, x: 0, y: 0 }, pad: null });
  camera.moveTo(me);
  const point = (x, y, z, by = 0) => {
    const [sx, sy] = camera.toScreen(x, y, z);
    Object.assign(camera.input.mouse, { x: sx, y: sy + by * camera.ppc });
    return camera.aim(w);
  };
  foe.y = 3;
  assert.deepEqual(point(lamp.x, lamp.y, lamp.z), { x: lamp.x, y: lamp.y, z: lamp.z });
  assert.equal(point(lamp.x, lamp.y, lamp.z, 0.4).z, null, 'beside it');
  // On the line to it, seen.
  Object.assign(foe, { y: 10, vis: 1 });
  const at = point(lamp.x, lamp.y, lamp.z);
  assert.ok(at.z !== null && at.z < 1.5 && at.x !== lamp.x, `at the person, ${at.z}`);
  foe.y = 3;
  w.fuel.set('drum', { x: lamp.x, y: lamp.y, r: 0.6, gone: false, lit: 0 });
  assert.equal(point(lamp.x, lamp.y, lamp.z).z, 0.5, 'at the fuel');
  w.fuel.clear();
  w.vox.box(9, 0, 0, 9.2, 20, 2.7, MAT.brick);
  assert.equal(point(lamp.x, lamp.y, lamp.z).z, null, 'behind a wall');
  w.vox.box(9, 0, 0, 9.2, 20, 2.7, 0);
  lamp.on = false;
  assert.equal(point(lamp.x, lamp.y, lamp.z).z, null, 'one that is out');
});

test('the same person shows from afar under a lamp and not in the dark, player and foe alike', () => {
  // Each looks from under a lamp, so only the light on the other is in question.
  const { w, me, foe } = ground('night', { lamps: [6, 6 + FAR] }), [mine, theirs] = w.lamps;
  for (const [viewer, target, lamp] of [[me, foe, theirs], [foe, me, mine]]) {
    assert.equal(shows(w, viewer, target), 1, 'lit');
    assert.ok(!hidden(w, target));
    lamp.on = false;
    assert.equal(shows(w, viewer, target), 0, 'dark');
    assert.ok(hidden(w, target));
    lamp.on = true;
  }
});

test('full dark hides from about six metres on, further for one who moves', () => {
  const from = (speed) => {
    // The lamp behind the player gives them light to see by, and none to the foe.
    const { w, me, foe } = ground('night', { lamps: [1] });
    w.sky.daylight = 0;
    foe.speed = speed;
    let most = 0;
    for (let d = 2; d < 30; d += 0.5) {
      foe.x = me.x + d;
      if (shows(w, me, foe) > 0) most = d;
    }
    return most;
  };
  const still = from(0), runs = from(6);
  assert.ok(still >= 5 && still <= 7, `still, ${still} m`);
  assert.ok(runs > still + 2 && runs < 12, `running, ${runs} m`);
});

test('by day the light on someone changes nothing, near or far, under a roof or not', () => {
  for (const sky of ['sun', 'morning', 'cloud', 'evening']) for (const roofed of [false, true]) {
    const { w, me, foe } = ground(sky, { more: (q) => q.surface(0, 0, 200, 20, null, roofed ? 1 : 0) });
    const { daylight, cloud } = w.sky, light = daylight * (1 - 0.35 * cloud) * (roofed ? 0.2 : 1), range = 170 * light ** 0.75;
    if (light < 0.1) continue;
    assert.ok(Math.abs(sightOf(w, me).range - range) < 1e-9);
    for (let d = 1; d < 180; d += 1) {
      Object.assign(foe, { x: me.x + d, aimX: me.x });
      for (const [a, b] of [[me, foe], [foe, me]]) assert.equal(shows(w, a, b), d <= range ? 1 : 0, `${sky}, ${roofed ? 'roofed' : 'open'}, ${d} m`);
    }
  }
});

test('a torch, a beam on them and a shot give someone away in the dark', () => {
  for (const turned of [false, true]) {
    const { w, me, foe } = ground('night', { far: 15, lamps: [] }), [viewer, target] = turned ? [foe, me] : [me, foe];
    // From beside, so a beam need not be the viewer's own.
    const other = w.add({ team: viewer.team, x: target.x, y: target.y - 8, face: Math.PI / 2 });
    Object.assign(other.intent, { aimX: target.x, aimY: target.y });
    assert.equal(shows(w, viewer, target), 0, 'dark');
    target.torch = true;
    assert.equal(shows(w, viewer, target), 1, 'their own torch');
    target.torch = false;
    other.torch = true;
    assert.equal(shows(w, viewer, target), 1, 'a beam on them');
    other.face = 0;
    assert.equal(shows(w, viewer, target), 0, 'a beam past them');
    other.face = Math.PI / 2;
    w.vox.box(target.x - 1, target.y - 3, 0, target.x + 1, target.y - 2.8, 2.7, MAT.brick);
    assert.equal(shows(w, viewer, target), 0, 'a beam with a wall in its way');
    other.torch = false;
    arm(w, target);
    run(w, 0.5);
    assert.equal(shows(w, viewer, target), 0);
    target.intent.aimY += 5;
    pull(w, target);
    assert.equal(w.shots, 1);
    assert.equal(shows(w, viewer, target), 1, 'a shot');
    run(w, 1.5);
    assert.equal(shows(w, viewer, target), 0, 'some time after it');
  }
});

test('at night too nobody fires from where the player could not have seen them', () => {
  let theirs = 0;
  for (const [seed, theme] of [[1, 'office'], [2, 'cqb'], [3, 'market'], [4, 'open']]) {
    const s = new QuickFight({ seed, theme, weather: 'night' }), { world: w, me } = s, unfair = [];
    adopt(s);
    for (let k = 0; k < 60 * 60 && !s.over; k++) {
      lead(s);
      w.view = { x: me.x, y: me.y, hw: 16, hh: 10 };
      s.step();
      for (const e of w.events) {
        if (e.kind !== 'shot' || e.by === me.id) continue;
        theirs++;
        // Sight may be lost in the very step a shot leaves, by night as by day.
        if (w.time - w.person(e.by).seenAt > 0.1) unfair.push(e.step);
      }
    }
    assert.deepEqual(unfair, [], theme);
  }
  assert.ok(theirs > 5, `they fired ${theirs}`);
});

test('the page is told when the player is in the dark', () => {
  let heard;
  const host = new Host((answer) => { heard = answer; });
  host.practice = null;
  host.hear({ id: 1, ask: 'begin', kind: 'quick', options: { seed: 2, theme: 'office', weather: 'night' } });
  const { world: w, me } = host.session, dark = () => host.tell().said.facts.dark;
  assert.equal(heard.out.news.said.facts.dark, false, 'with a torch on');
  for (const l of w.lamps) l.on = false;
  me.torch = false;
  assert.equal(dark(), true);
  w.sky = { ...SKIES.sun[1] };
  assert.equal(dark(), false);
});

test('eyes in the dark see into a lit room, and not the other way about', () => {
  const w = new World({ w: 60, h: 20, seed: 4 });
  w.ready();
  w.sky = { ...w.sky, daylight: 0, cloud: 0, fog: 0, rain: 0, snow: 0 };
  w.addLamp(30, 10, { kind: 'warm', on: true });
  const dark = w.add({ team: 'player', x: 12, y: 10, player: true, face: 0 }), lit = w.add({ team: 'hostile', x: 30, y: 10, face: Math.PI });
  for (const [p, x] of [[dark, 30], [lit, 12]]) { p.aimX = x; p.aimY = 10; }
  assert.ok(shows(w, dark, lit) > 0.5, 'the lit one is not seen');
  assert.equal(shows(w, lit, dark), 0, 'the one in the dark is');
});

test('in the deepest dark a shot or a beam gives someone away, and a shut door keeps a lamp in', () => {
  const w = new World({ w: 40, h: 20, seed: 4 });
  // Two rooms under a roof with a door between them, a lamp in the far one.
  w.vox.box(20, 0, 0, 20.2, 20, 2.7, MAT.brick);
  w.vox.box(20, 9.5, 0, 20.2, 10.5, 2.1, 0);
  hang(w, { x: 20.1, y: 9.5, a: Math.PI / 2, length: 1 });
  w.surface(0, 0, 40, 20, null, 1);
  w.ready();
  w.sky = { ...w.sky, daylight: 0, cloud: 0, fog: 0, rain: 0, snow: 0 };
  w.addLamp(22, 10, { kind: 'warm', on: true });
  const me = w.add({ team: 'player', x: 4, y: 10, player: true, face: 0 }), foe = w.add({ team: 'hostile', x: 14, y: 10, face: Math.PI }), third = w.add({ team: 'hostile', x: 14, y: 16, face: -Math.PI / 2 });
  Object.assign(me, { aimX: 14, aimY: 10 });
  assert.equal(shows(w, me, foe), 0, 'seen in the dark');
  assert.ok(hidden(w, { ...foe, x: 18.5 }), 'lit through a shut door');
  third.torch = true;
  assert.ok(shows(w, me, foe) > 0.5, 'not seen in a beam');
  third.torch = false;
  foe.firedAt = w.time;
  assert.ok(shows(w, me, foe) > 0.5, 'not seen as they fire');
});

test('every torch on the player is drawn, however many are nearer the camera, and the camera changes nothing but the picture', () => {
  const w = new World({ w: 60, h: 40, seed: 4 });
  // A crowd with torches behind a wall by the player; one far off, with a clear line.
  w.vox.box(20, 0, 0, 20.3, 17, 2.7, MAT.brick);
  w.ready();
  w.sky = { ...w.sky, daylight: 0, cloud: 0, fog: 0, rain: 0, snow: 0 };
  const me = w.add({ team: 'player', x: 18, y: 14, player: true, face: 0 }), crowd = Array.from({ length: 20 }, (_, k) => w.add({ team: 'hostile', x: 21 + (k % 5), y: 8 + Math.floor(k / 5) * 2, face: Math.PI }));
  const far = w.add({ team: 'hostile', x: 21, y: 30, face: Math.atan2(-16, -3) });
  for (const p of crowd) p.torch = true;
  const seen = (cam) => { const { on, others } = torchesFor(w, { hw: 16, hh: 10, ...cam }, 12); return [on, others]; };
  assert.equal(hidden(w, me), true, 'lit through a wall');
  assert.deepEqual(seen({ x: 24, y: 10 })[0], []);
  assert.equal(seen({ x: 24, y: 10 })[1].length, 12);
  far.torch = true;
  for (const cam of [{ x: 18, y: 14 }, { x: 28, y: 4 }, { x: 24, y: 10 }]) {
    w.view = { ...cam, hw: 16, hh: 10 };
    assert.equal(hidden(w, me), false, 'the camera hid them');
    assert.deepEqual(seen(cam)[0], [far], `not drawn from ${cam.x}, ${cam.y}`);
  }
  // What is drawn of a beam reaches the player just when it is on them.
  for (const p of [...crowd, far]) {
    const { x, y, z } = torchAt(p), row = outline(w, x, y, z, BEAM, new Float32Array(256), p.face, HALF_BEAM), a = Math.atan2(me.y - y, me.x - x);
    // As the shader reads it.
    const reaches = row[Math.floor(((a + Math.PI * 2) % (Math.PI * 2)) / (Math.PI * 2) * 256) % 256] + 0.16 >= Math.hypot(me.x - x, me.y - y);
    assert.equal(lights(w, p, me), reaches, `one at ${p.x}, ${p.y}`);
  }
  far.face += HALF_BEAM + 0.03;
  assert.equal(lights(w, far, me), false, 'lit from beside the beam');
});

test('a lamp finds people over and behind a low wall just as it is drawn', () => {
  for (const [high, lit] of [[1.8, true], [2.1, false]]) {
    const w = new World({ w: 30, h: 20, seed: 4 });
    w.vox.box(12, 0, 0, 12.2, 20, high, MAT.brick);
    w.ready();
    w.sky = { ...w.sky, daylight: 0, cloud: 0, fog: 0, rain: 0, snow: 0 };
    w.addLamp(14, 10, { kind: 'warm', on: true });
    const me = w.add({ team: 'player', x: 11, y: 10, player: true });
    const row = outline(w, 14, 10, LAMPLIGHT, 7.5, new Float32Array(256));
    assert.equal(row[128] + 0.16 >= 3, lit, `${high} m, as drawn`);
    assert.equal(hidden(w, me), !lit, `${high} m, as it finds them`);
  }
});
