// How a body gets about: how soon it is under way, and what checks it.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hurt } from '../../src/sim/health.js';
import { MAT } from '../../src/sim/materials.js';
import { World } from '../../src/sim/world.js';

function field(more = () => {}) {
  const w = new World({ w: 40, h: 20, seed: 4 });
  more(w);
  w.ready();
  const me = w.add({ team: 'player', x: 6, y: 10, player: true });
  Object.assign(me.intent, { aimX: 36, aimY: 10 });
  return { w, me };
}

test('one with a load is slower under way, and everybody stops at once', (t) => {
  const takes = (load, pace) => {
    const { w, me } = field();
    me.load = load;
    Object.assign(me.intent, { walkX: 1, pace });
    const speeds = [];
    for (let k = 0; k < 60; k++) { w.step(); me.load = load; speeds.push(me.speed); }
    const full = speeds.at(-1), off = speeds.findIndex((v) => v > full * 0.9) / 60;
    me.intent.walkX = 0;
    let stops = 0;
    while (me.speed > 0.1 && stops < 60) { w.step(); stops++; }
    return { off, stops: stops / 60 };
  };
  const light = takes(0, 'walk'), laden = takes(35, 'walk'), run = takes(12, 'run');
  t.diagnostic(`MOVES walk ${light.off.toFixed(2)} s, with 35 kg ${laden.off.toFixed(2)} s, run ${run.off.toFixed(2)} s; stops ${light.stops.toFixed(2)}, ${laden.stops.toFixed(2)}, ${run.stops.toFixed(2)} s`);
  assert.ok(laden.off > light.off);
  assert.ok(light.off < 0.16 && laden.off < 0.25 && run.off < 0.4, 'sluggish');
  for (const r of [light, laden, run]) assert.ok(r.stops < 0.25, 'slides');
});

test('a vault asked for just before the wall still comes, and one long before does not', () => {
  for (const [far, over] of [[0.5, true], [2.4, false]]) {
    const { w, me } = field((q) => q.vox.box(10, 0, 0, 10.3, 20, 0.9, MAT.wood));
    me.x = 10 - 0.4 - far;
    me.intent.walkX = 1;
    me.intent.vault = true;
    w.step();
    me.intent.vault = false;
    for (let k = 0; k < 120; k++) w.step();
    assert.equal(me.x > 10.5, over, `${far} m off: at ${me.x.toFixed(2)}`);
  }
});

test('a hard hit checks a runner for longer than a graze', () => {
  const checked = (damage) => {
    const { w, me } = field();
    me.hp = 1e6;
    hurt(w, me, { damage, part: 'torso', stopped: true });
    let n = 0;
    while (me.flinch > 0 && n < 60) { w.step(); n++; }
    return n / 60;
  };
  assert.ok(checked(3) < 0.2 && checked(30) > 0.35 && checked(200) <= 0.55);
});
