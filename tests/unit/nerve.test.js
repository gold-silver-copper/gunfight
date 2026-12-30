import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addHostile } from '../../src/map/ground.js';
import { sendAfter } from '../../src/sim/bots.js';
import { Rng } from '../../src/core/rng.js';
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
  const run = (s, each = () => {}) => { for (let k = 0; k < s * 60; k++) { each(); w.view = { x: me.x, y: me.y, hw: 16, hh: 10 }; w.step(); } };
  run(8);
  assert.equal(p.mind.fleeing, null, 'still running');
  assert.ok(p.x > 55, `ran only to ${p.x.toFixed(1)}`);
  assert.ok(fighting(p));
  const from = p.x;
  run(15, () => { if (!p.mind.foe) sendAfter(w, p, me); });
  assert.ok(p.x < from - 5, `stood at ${p.x.toFixed(1)} after getting to ${from.toFixed(1)}`);
});
