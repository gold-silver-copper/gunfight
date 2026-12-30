import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Rng } from '../../src/core/rng.js';
import { addHostile } from '../../src/map/ground.js';
import { heard } from '../../src/sim/bots.js';
import { hurt } from '../../src/sim/health.js';
import { World } from '../../src/sim/world.js';

const field = () => {
  const w = new World({ w: 60, h: 40, seed: 5 });
  w.ready();
  return { w, rng: new Rng(3) };
};

test('the same hit costs anyone the same, and kills at the same point', () => {
  const { w } = field(), me = w.add({ team: 'player', x: 10, y: 10, player: true }), other = w.add({ team: 'hostile', x: 20, y: 10 });
  for (const p of [me, other]) hurt(w, p, { damage: 30, part: 'torso' });
  assert.ok(me.hp < 100);
  assert.equal(me.hp, other.hp);
  for (const p of [me, other]) {
    p.hp = 31;
    hurt(w, p, { damage: 30, part: 'torso', flat: true });
    assert.notEqual(p.state, 'dead');
    assert.equal(p.state, 'down');
  }
});

test('a noise tells that someone is there, and not who', () => {
  const { w, rng } = field(), me = w.add({ team: 'player', x: 10, y: 20, player: true }), p = addHostile(w, rng, { x: 30, y: 20, kind: 'rifleman' });
  heard(w, p, { kind: 'shot', x: me.x, y: me.y, by: me.id }, 120);
  assert.equal(p.mind.foe.id, null);
  assert.ok(Math.hypot(p.mind.foe.x - me.x, p.mind.foe.y - me.y) < 15);
});

test('two bands fight it out where there is no player', () => {
  const { w, rng } = field(), of = (x, team) => [16, 20, 24].map((y) => Object.assign(addHostile(w, rng, { x, y, kind: 'rifleman', posture: 'free' }), { team, face: x < 30 ? 0 : Math.PI }));
  const all = [...of(20, 'hostile'), ...of(40, 'others')], fired = new Set();
  for (let k = 0; k < 60 * 60; k++) {
    w.step();
    for (const e of w.events) if (e.kind === 'shot') fired.add(w.person(e.by).team);
  }
  assert.deepEqual([...fired].sort(), ['hostile', 'others']);
  assert.ok(all.some((p) => p.wounds.length > 0 || p.state === 'dead'), 'nobody was hit');
});
