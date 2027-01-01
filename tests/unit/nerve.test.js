import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addHostile } from '../../src/map/ground.js';
import { giveUp, sendAfter } from '../../src/sim/bots.js';
import { Rng } from '../../src/core/rng.js';
import { MAT } from '../../src/sim/materials.js';
import { World, fighting } from '../../src/sim/world.js';

test('one who ran and got away is in the fight again when they next hear of someone', () => {
  const w = new World({ w: 90, h: 40, seed: 5 });
  w.ready();
  w.sky.fog = 1;
  const me = w.add({ team: 'player', x: 6, y: 20, player: true });
  me.hp = 1e6;
  const p = addHostile(w, new Rng(3), { x: 50, y: 20, kind: 'rifleman' });
  sendAfter(w, p, me);
  p.mind.fleeing = { x: 60, y: 20, until: 14 };
  const run = (s, each = () => {}) => { for (let k = 0; k < s * 60; k++) { each(); w.step(); } };
  run(8);
  assert.equal(p.mind.fleeing, null, 'still running');
  assert.ok(p.x > 55, `ran only to ${p.x.toFixed(1)}`);
  assert.ok(fighting(p));
  const from = p.x;
  run(15, () => { if (!p.mind.foe) sendAfter(w, p, me); });
  assert.ok(p.x < from - 5, `stood at ${p.x.toFixed(1)} after getting to ${from.toFixed(1)}`);
});

test('one who gave up kneels while the player is by, then walks off to the edge', () => {
  const w = new World({ w: 60, h: 40, seed: 5 });
  w.ready();
  const me = w.add({ team: 'player', x: 30, y: 18, player: true }), p = addHostile(w, new Rng(3), { x: 33, y: 18, kind: 'rifleman' });
  giveUp(w, p);
  const run = (s) => { for (let k = 0; k < s * 60; k++) w.step(); };
  run(4);
  assert.ok(Math.hypot(p.x - 33, p.y - 18) < 0.5, 'left while watched over');
  assert.equal(p.intent.stance, 'crouch');
  me.x = 10;
  run(25);
  assert.ok(Math.min(p.x, p.y, w.w - p.x, w.h - p.y) < 3, `at ${p.x.toFixed(1)}, ${p.y.toFixed(1)}`);
});

test('a place that is shut in is told from one a long way off, and has no route', () => {
  const w = new World({ w: 100, h: 80, seed: 5 });
  for (const [a, b, c, d] of [[70, 50, 80, 50.2], [70, 59.8, 80, 60], [70, 50, 70.2, 60], [79.8, 50, 80, 60]]) w.vox.box(a, b, 0, c, d, 2.7, MAT.brick);
  w.ready();
  const cell = (x, y) => Math.floor(x * 4) + w.nav.w * Math.floor(y * 4);
  assert.equal(w.nav.shutIn(cell(75, 55), cell(5, 5)), true);
  assert.equal(w.nav.shutIn(cell(75, 55), cell(72, 52)), false, 'both are in it');
  assert.equal(w.nav.shutIn(cell(90, 70), cell(5, 5)), false);
  assert.equal(w.nav.route(5, 5, 75, 55), null);
  assert.ok(w.nav.route(5, 5, 90, 70));
});

test('a near miss does not stop one firing back, and a stream of them does', () => {
  const shots = (fear) => {
    const w = new World({ w: 60, h: 40, seed: 5 });
    w.ready();
    const me = w.add({ team: 'player', x: 20, y: 20, player: true }), p = addHostile(w, new Rng(3), { x: 30, y: 20, kind: 'rifleman' });
    p.face = Math.PI;
    sendAfter(w, p, me);
    let fired = 0;
    for (let k = 0; k < 360; k++) {
      Object.assign(me, { hp: 1e6, wounds: [], state: 'up' });
      // Neither breaks nor runs: only whether the gun is used is asked.
      Object.assign(p, { suppressed: k > 120 ? fear : 0 });
      p.mind.nerve = 1;
      w.step();
      if (k > 130) fired += w.events.filter((e) => e.kind === 'shot' && e.by === p.id).length;
    }
    return fired;
  };
  assert.ok(shots(0.9) > 1, `${shots(0.9)} after one near miss`);
  assert.equal(shots(2.7), 0, 'not kept down by three');
});
