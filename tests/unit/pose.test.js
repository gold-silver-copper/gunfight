import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Rng } from '../../src/core/rng.js';
import { hold, stow } from '../../src/sim/items.js';
import { issue, makeGun } from '../../src/sim/loadout.js';
import { def } from '../../src/data/catalogue.js';
import { World } from '../../src/sim/world.js';

/** Someone in the open with a rifle and what goes in it. */
function rifleman() {
  const w = new World({ w: 60, h: 20, seed: 4 });
  w.ready();
  const me = w.add({ team: 'player', x: 6, y: 10, player: true });
  issue(w, me, 'operator', { rng: new Rng(2) });
  if (me.hands) w.items.drop(me.hands);
  hold(w, me, makeGun(w, new Rng(2), def('gun.maple_m4'), 0.5).gun);
  stow(w, me, makeGun(w, new Rng(2), def('gun.maple_m4'), 0.5).gun.mag, { packFirst: true });
  me.intent.aimX = 50;
  me.intent.aimY = 10;
  for (let k = 0; k < 40; k++) w.step();
  return { w, me };
}

test('a foot that is down stays where it was put, whatever the pace', () => {
  for (const [pace, stance] of [['walk', 'stand'], ['run', 'stand'], ['walk', 'crouch']]) {
    const { w, me } = rifleman();
    Object.assign(me.intent, { walkX: 1, pace, stance });
    let down = 0, steps = 0, was = me.body.feet.map((f) => ({ ...f }));
    for (let k = 0; k < 180; k++) {
      w.step();
      me.body.feet.forEach((f, n) => {
        if (f.s < 0 && was[n].s < 0) { down++; assert.ok(Math.hypot(f.x - was[n].x, f.y - was[n].y) < 1e-9, `${pace}: a foot slid`); }
        if (f.s < 0 && was[n].s >= 0) steps++;
        was[n] = { ...f };
      });
    }
    assert.ok(down > 60, `${pace}: down ${down}`);
    assert.ok(steps >= 5, `${pace}: ${steps} steps`);
  }
});

test('nothing a person does makes a limb jump, and bones keep their length', () => {
  const { w, me } = rifleman(), i = me.intent;
  const script = [
    [60, () => { i.walkX = 1; i.pace = 'run'; }], [40, () => { i.walkX = 0; }], [40, () => { i.stance = 'crouch'; }], [150, () => { i.act = { do: 'reload' }; }], [40, () => { i.stance = 'stand'; }],
    [70, () => { me.state = 'down'; me.hp = 15; }], [80, () => { i.walkX = 1; }], [70, () => { me.state = 'up'; me.hp = 90; i.walkX = 0; }], [60, () => { i.aimX = -40; }], [80, () => { i.act = { do: 'putAway' }; }],
  ];
  let most = 0, what = '';
  script.forEach(([steps, act], n) => {
    act();
    for (let k = 0; k < steps; k++) {
      const was = me.parts.map((c) => c.b.map((v, j) => v - [me.x, me.y, me.z][j]));
      w.step();
      me.parts.forEach((c, q) => {
        const far = Math.hypot(...c.b.map((v, j) => v - [me.x, me.y, me.z][j] - was[q][j]));
        assert.ok(q > 11 || c.b[2] > me.z - 0.03, `part ${q} under the ground in act ${n}: ${c.b[2].toFixed(2)}`);
        if (far > most) { most = far; what = `part ${q}, act ${n}, step ${k}`; }
      });
      for (const [q, l] of [[3, 0.3], [4, 0.28], [9, 0.44], [10, 0.45]]) assert.ok(Math.abs(Math.hypot(...me.parts[q].a.map((v, j) => v - me.parts[q].b[j])) - l) < 0.03, `bone ${q} in act ${n}`);
    }
  });
  assert.ok(w.finite());
  assert.ok(most < 0.2, `${most.toFixed(3)} m in one step: ${what}`);
});

test('a reload is seen: the old one out, a fresh one brought up in the hand, and the shot\'s line is left alone', () => {
  const { w, me } = rifleman(), seen = new Set(), line = me.hold.muzzle[2];
  me.hands.mag.rounds = [];
  me.intent.act = { do: 'reload' };
  let tilt = 0, moved = 0;
  for (let k = 0; k < 200; k++) {
    w.step();
    if (me.task) { seen.add(me.carry); tilt = Math.max(tilt, me.hold.roll); moved = Math.max(moved, Math.abs(me.hold.muzzle[2] - line)); }
  }
  assert.ok([...seen].some(Boolean), 'no magazine was seen');
  assert.ok(tilt > 0.3, `tilted ${tilt.toFixed(2)}`);
  assert.ok(moved < 0.08, `the line moved ${moved.toFixed(3)} m`);
  assert.equal(me.task, null);
  assert.equal(me.carry, null);
  assert.ok(Math.abs(me.hold.roll) < 0.02 && Math.hypot(...me.hold.dir.map((v, i) => v - [Math.cos(me.hold.yaw), Math.sin(me.hold.yaw), 0][i])) < 0.05, 'the gun is not back on its line');
});
