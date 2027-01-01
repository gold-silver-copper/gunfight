// Fighting by hand.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ofKind } from '../../src/data/catalogue.js';
import { hang } from '../../src/sim/doors.js';
import { hold } from '../../src/sim/items.js';
import { MAT } from '../../src/sim/materials.js';
import { addUndead } from '../../src/sim/undead.js';
import { World } from '../../src/sim/world.js';

/** Somebody with a thing in hand, and others right before them, who stand there. */
function stand(id, { kind = 'shambler', n = 1, face = Math.PI, seed = 5, alive = false } = {}) {
  const w = new World({ w: 60, h: 40, seed });
  w.ready();
  const me = w.add({ team: 'player', x: 20, y: 20, player: true });
  Object.assign(me.intent, { aimX: 30, aimY: 20 });
  if (id) hold(w, me, w.items.make(id));
  const they = Array.from({ length: n }, (_, k) => {
    const at = { x: 20.85 + k * 0.02, y: 20 + (k - (n - 1) / 2) * 0.5 };
    const p = alive ? w.add({ team: 'hostile', ...at }) : addUndead(w, { ...at, id: 5000 + k, seed: 1, kind });
    p.mind = null;
    Object.assign(p, { face });
    Object.assign(p.intent, { aimX: p.x + Math.cos(face) * 5, aimY: p.y });
    return p;
  });
  const step = (s, act) => { for (let k = 0; k < s * 60; k++) { if (act && !(me.melee > 0) && !(me.kick > 0)) me.intent.act = { do: act }; w.step(); } };
  return { w, me, they, step };
}
/** Seconds of blows until one of the dead is down, standing where they are. */
const toKill = (id, seed) => {
  const { me, they: [z], step } = stand(id, { seed });
  for (let k = 0; k < 600; k++) {
    Object.assign(z, { x: 20.8, y: 20 });
    me.stamina = 1;
    step(1 / 60, 'melee');
    if (z.state === 'dead') return k / 60;
  }
  return Infinity;
};

test('every weapon kills one of the dead, the heavy in fewer blows, and fists take long', (t) => {
  const mean = (id) => { const all = [1, 2, 3, 4, 5, 6, 7, 8].map((s) => toKill(id, s)); return all.reduce((a, b) => a + b, 0) / all.length; };
  const times = Object.fromEntries([...ofKind('melee').map((d) => [d.name, mean(d.id)]), ['Fists', mean(null)]]);
  t.diagnostic(`MELEE seconds to put one of the dead down: ${Object.entries(times).sort((a, b) => a[1] - b[1]).map(([k, v]) => `${k} ${v.toFixed(1)}`).join(', ')}`);
  for (const [name, s] of Object.entries(times)) assert.ok(s < 10, `${name} never did it`);
  assert.ok(times.Fists > times['Claw hammer'] * 1.5 && times['Kitchen knife'] > times['Fire axe']);
});

test('swinging tires, the heavy more, and the tired are slow', () => {
  const light = stand('melee.hammer'), heavy = stand('melee.sledge');
  for (const s of [light, heavy]) { for (const z of s.they) z.x = 50; s.step(5, 'melee'); }
  assert.ok(heavy.me.stamina < light.me.stamina && heavy.me.stamina < 0.5, `${heavy.me.stamina} and ${light.me.stamina}`);
  const fresh = stand('melee.bat'), spent = stand('melee.bat');
  spent.me.stamina = 0.1;
  for (const s of [fresh, spent]) s.step(1 / 60, 'melee');
  assert.ok(spent.me.swings > fresh.me.swings * 1.2);
});

test('a wide blade goes through two, a hammer stops at one', () => {
  const hit = (id) => { const s = stand(id, { n: 2 }); s.step(0.1, 'melee'); s.step(0.4); return s.they.filter((z) => z.hp < 100).length; };
  assert.equal(hit('melee.machete'), 2);
  assert.equal(hit('melee.hammer'), 1);
});

test('a push hurts nobody and gives room', () => {
  const { me, they: [z], step } = stand(null), from = z.x;
  step(0.1, 'push');
  step(0.8);
  assert.equal(z.hp, 100);
  assert.ok(z.x > from + 0.4, `went ${(z.x - from).toFixed(2)} m`);
  assert.ok(me.stamina < 1);
});

test('the boot finds one on the ground, and a blade from behind finds the living unready', () => {
  const s = stand(null);
  Object.assign(s.they[0], { toppled: 3, sinks: 1.6, crouch: 1.6 });
  s.step(0.1, 'kick');
  s.step(0.6);
  assert.ok(s.they[0].hp < 50, `${s.they[0].hp} left`);
  const back = stand('melee.hunting_knife', { alive: true, face: 0 }), front = stand('melee.hunting_knife', { alive: true });
  for (const q of [back, front]) { q.step(0.1, 'melee'); q.step(0.5); }
  assert.ok(back.they[0].hp < front.they[0].hp, `${back.they[0].hp} from behind, ${front.they[0].hp} from before`);
});

test('a knife is no louder than a step, a shot is heard by everyone', () => {
  const { w, step } = stand('melee.kitchen_knife');
  let most = 0;
  for (let k = 0; k < 60; k++) { step(1 / 60, 'melee'); for (const e of w.events) if (e.by === w.player.id) most = Math.max(most, e.db ?? 0); }
  assert.ok(most < 70, `${most} dB`);
});

test('a blow lands on the nearest thing before it, and never through a wall', () => {
  for (const act of ['melee', 'kick']) for (const wall of [false, true]) for (const behind of ['door', 'people']) {
    const w = new World({ w: 30, h: 20, seed: 5 });
    if (wall) w.vox.box(10.5, 8, 0, 10.6, 12, 2.7, MAT.concrete);
    const door = behind === 'door' ? hang(w, { x: 10.8, y: 9.5, a: Math.PI / 2, length: 1 }) : null;
    w.ready();
    const me = w.add({ team: 'player', x: 10, y: 10, player: true, face: 0 }), what = `${act}, ${behind}${wall ? ' behind a wall' : ''}`;
    // The further of the two comes first in the list.
    const [far, near] = door ? [] : [11, 10.85].map((x) => w.add({ team: 'hostile', x, y: 10 }));
    Object.assign(me.intent, { aimX: 20, aimY: 10, act: { do: act } });
    hold(w, me, w.items.make('melee.hammer'));
    const before = door && [...door.cells].filter(Boolean).length;
    let most = 0;
    for (let k = 0; k < 60; k++) { w.step(); if (door) most = Math.max(most, Math.abs(door.swing), before - [...door.cells].filter(Boolean).length, door.strain.size); }
    if (door) assert.equal(most > 0.01, !wall, what);
    else {
      assert.equal(near.hp < 100, !wall, what);
      assert.equal(far.hp, 100, `${what}: the one further off`);
    }
  }
});
