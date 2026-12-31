import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { Rng } from '../../src/core/rng.js';
import { FINAL } from '../../src/render/shaders.js';
import { explode } from '../../src/sim/blasts.js';
import { NEAR, STORES, TERROR, ache, after, felt, fresh, frighten, live, slowness, strain, swiftness, unsteady } from '../../src/sim/body.js';
import { hurt } from '../../src/sim/health.js';
import { launch } from '../../src/sim/rounds.js';
import { wobble } from '../../src/sim/weapon.js';
import { World } from '../../src/sim/world.js';

const stores = (p) => Object.fromEntries(STORES.map((k) => [k, p[k]]));
const near = (a, b, why) => { for (const k of STORES) assert.ok(Math.abs(a[k] - b[k]) < 1e-9, `${why}, ${k}: ${a[k]} and ${b[k]}`); };
const field = () => {
  const w = new World({ w: 60, h: 40, seed: 5 });
  w.ready();
  return { w, me: w.add({ team: 'player', x: 10, y: 10, player: true }), run: (s) => { for (let k = 0; k < s * 60; k++) w.step(); } };
};
/** A round that goes by a metre beside someone. */
const past = (w, p, team = 'hostile') => launch(w, { id: 999, team }, 'gun.maple_m4', 'ammo.556_fmj', [p.x - 6, p.y + 1, 1.6], [1, 0, 0], 900);
const body = (more) => ({ ...fresh(), hp: 100, load: 0, wounds: [], limbs: { armL: 0, armR: 0, legL: 0, legR: 0, lung: 0 }, ...more });

test('one long rest leaves a body as many short ones do', () => {
  const rng = new Rng(2);
  for (let n = 0; n < 40; n++) {
    const p = body({ suppressed: rng.range(0, TERROR), stamina: rng.range(0, 0.3), shock: rng.next(), tired: rng.next() });
    p.limbs.lung = rng.next();
    for (const [step, steps] of [[1 / 60, 120], [1 / 60, 3000], [7, 60], [600, 48]]) {
      const slow = { ...p };
      for (let k = 0; k < steps; k++) Object.assign(slow, after(slow, step));
      near(after(p, step * steps), slow, `${steps} times ${step.toFixed(2)} s`);
    }
  }
  const p = Object.freeze(body({ shock: 0.5 }));
  assert.equal(after(p, 9).tired, 0);
  assert.equal(p.shock, 0.5);
});

test('the player and anyone else get the same body from the same events', () => {
  const { w, me, run } = field(), other = w.add({ team: 'others', x: 10, y: 30 }), two = [me, other];
  assert.deepEqual(stores(me), fresh());
  const mates = two.map((p) => w.add({ team: p.team, x: p.x + 3, y: p.y }));
  const moved = (what) => {
    near(me, other, what);
    assert.ok(Math.abs(wobble(me) - wobble(other)) < 1e-9 && Math.abs(swiftness(me) - swiftness(other)) < 1e-9 && Math.abs(slowness(me) - slowness(other)) < 1e-9, what);
  };
  const frightens = (what, act) => {
    const was = two.map((p) => p.suppressed);
    act();
    two.forEach((p, k) => assert.ok(p.suppressed > was[k], `${what} frightened neither`));
    moved(what);
  };
  frightens('a near miss', () => { for (const p of two) past(w, p); run(0.05); });
  frightens('a friend shot dead', () => { for (const p of mates) hurt(w, p, { damage: 1000 }); });
  run(6);
  frightens('a blast', () => explode(w, { x: 10, y: 20, z: 0.3, charge: 0.25 }));
  run(6);
  frightens('a hit', () => { for (const p of two) hurt(w, p, { damage: 30, part: 'thighL', bleed: 0.5 }); });
  run(3);
  moved('bleeding');
  for (const p of two) Object.assign(p.intent, { walkX: 1, pace: 'run' });
  run(2);
  assert.ok(me.stamina < 0.9 && me.tired > 0);
  moved('a run');
});

test('a near miss unsteadies the player\'s hands and wears off; one from their own side does not', (t) => {
  const { w, me, run } = field(), before = wobble(me);
  past(w, me, 'player');
  run(0.05);
  assert.equal(wobble(me), before);
  past(w, me);
  run(0.05);
  const after1 = wobble(me);
  assert.ok(after1 > before * 1.5, `${before} to ${after1}`);
  run(1);
  assert.ok(wobble(me) < after1);
  run(2);
  assert.ok(Math.abs(wobble(me) - before) < 1e-9);
  // How far off at ten metres, standing with empty hands.
  const off = () => `${(wobble(me) * 1000).toFixed(1)} cm`, said = [`calm ${off()}`];
  for (const n of [1, 2, 3, 4]) { frighten(me, NEAR); said.push(`${n} near ${off()}`); }
  Object.assign(me, fresh());
  hurt(w, me, { damage: 34, part: 'torso', stopped: true });
  said.push(`hit for 34 ${off()}`);
  for (const s of [2, 58, 240]) { run(s); said.push(`${s} s on ${off()}`); }
  t.diagnostic(`HANDS ${said.join(', ')}`);
});

test('fear quickens the legs and masks pain, which is felt when it is gone', () => {
  const p = body();
  ache(p, 30);
  const bare = felt(p), hurtLegs = swiftness(p);
  frighten(p, TERROR);
  assert.equal(felt(p), 0);
  assert.ok(swiftness(p) > 1 && swiftness(p) > hurtLegs);
  const later = { ...p, ...after(p, 10) };
  assert.ok(felt(later) > bare * 0.9, `${bare} and ${felt(later)}`);
  assert.ok(swiftness(later) < swiftness(p) && slowness(later) > slowness(p));
  assert.ok(felt({ ...p, ...after(p, 1800) }) < 0.001);
});

test('exhaustion outlasts breath, and leaves less of it', () => {
  const p = body({ load: 25 });
  for (let n = 0; n < 40; n++) for (let k = 0; k < 32 * 60; k++) live(p, 1 / 60, k < 12 * 60);
  const rested = { ...p, ...after(p, 120) }, room = rested.stamina;
  assert.ok(rested.tired > 0.3, `${rested.tired}`);
  assert.ok(room > p.stamina - 1e-9 && room < 0.9, `${room}`);
  assert.ok(Math.abs(after(rested, 10).stamina - room) < 0.01, 'the breath was still coming back');
  assert.ok(swiftness(rested) < swiftness(body({ load: 25 })));
  const back = (q) => { let s = 0; for (let b = { ...q, stamina: 0 }; b.stamina < 0.4; s++) Object.assign(b, after(b, 0.1)); return s; };
  assert.ok(back(rested) > back(body()), 'it comes back as fast');
  const slept = after(p, 8 * 3600);
  assert.ok(slept.tired < 0.001 && slept.stamina > 0.999);
});

test('whatever happens to a body, it stays a body', () => {
  const rng = new Rng(7);
  // The first knows nothing of exhaustion, as those in older saves do not.
  const { tired, ...old } = body();
  assert.equal(tired, 0);
  for (const p of [old, body({ load: 80 })]) for (let n = 0; n < 5000; n++) {
    const roll = rng.next();
    if (roll < 0.2) frighten(p, rng.range(0, 3));
    else if (roll < 0.4) ache(p, rng.range(0, 60));
    else if (roll < 0.45) p.limbs[rng.pick(Object.keys(p.limbs))] = rng.next();
    else live(p, rng.pick([0, 1 / 60, 1, 1e4, 1e9]), rng.chance(0.5));
    // Not written until something happens to it.
    p.tired ??= 0;
    assert.ok(STORES.every((k) => p[k] >= 0 && p[k] <= (k === 'suppressed' ? TERROR : 1)), JSON.stringify(stores(p)));
    assert.ok(strain(p) >= 0 && strain(p) <= 1 + 1e-9 && swiftness(p) > 0 && slowness(p) >= 1 && unsteady(p) >= 1, JSON.stringify(stores(p)));
  }
  assert.ok(NEAR < TERROR);
});

test('nothing is laid over the picture for what a body goes through', () => {
  assert.deepEqual([...FINAL.matchAll(/uniform \w+ (\w+);/g)].map((m) => m[1]).sort(), ['uAir', 'uGrade', 'uPicture', 'uPlace', 'uTime']);
  const read = (f) => readFileSync(new URL(`../../src/${f}`, import.meta.url), 'utf8');
  assert.doesNotMatch(read('render/renderer.js'), /\b(shock|hurt|flash|suppressed|hp)\b/i);
  assert.doesNotMatch(read('render/effects.js'), /this\.flash/);
  assert.doesNotMatch(read('main.js').match(/this\.paint = .*/)[0], /\b(shock|pulse|hp)\b/);
});
