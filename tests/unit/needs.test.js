// The body over days.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Rng } from '../../src/core/rng.js';
import { Walk } from '../../src/land/walk.js';
import { swiftness, slowness } from '../../src/sim/body.js';
import { apply, hurt, treats } from '../../src/sim/health.js';
import { DAY, HOUR, cure, eat, feels, fever, needs, pass, weakness } from '../../src/sim/needs.js';
import { spec } from '../../src/data/catalogue.js';

const body = (more) => ({ state: 'up', hp: 100, wounds: [], limbs: { armL: 0, armR: 0, legL: 0, legR: 0, lung: 0 }, needs: needs(), ...more });
/** So many hours, sleeping eight in every twenty-four, and eating and drinking as they should unless told not to. */
const live = (p, hours, { eats = true, drinks = true, sleeps = true } = {}) => {
  const rng = new Rng(4);
  for (let k = 0; k < hours * 6 && p.hp > 0; k++) {
    pass(p, HOUR / 6, rng, sleeps && Math.floor(k / 6) % 24 >= 16);
    if (eats && p.needs.fed < 0.5) eat(p, { eat: 0.4, drink: 0 });
    if (drinks && p.needs.water < 0.5) eat(p, { eat: 0, drink: 0.4 });
  }
  return p;
};

test('thirst kills within days, hunger within weeks, and both weaken long before', () => {
  const dry = body(), thin = body();
  let hours = 0;
  while (dry.hp > 0 && hours < 1000) { live(dry, 6, { drinks: false }); hours += 6; }
  assert.ok(hours > 48 && hours < 120, `dead of thirst after ${hours} h`);
  hours = 0;
  while (thin.hp > 0 && hours < 2000) { live(thin, 12, { eats: false }); hours += 12; }
  assert.ok(hours > 200 && hours < 600, `starved after ${hours} h`);
  const p = live(body(), 26, { eats: false });
  assert.ok(feels(p).some((s) => s.includes('HUNGRY')) && p.hp === 100);
  Object.assign(p.needs, { fed: 0.05, water: 0.05 });
  assert.ok(weakness(p) > 0.5);
  const fit = { ...body(), suppressed: 0, shock: 0, tired: 0, load: 0 }, weak = { ...fit, needs: p.needs };
  assert.ok(swiftness(weak) < swiftness(fit) * 0.9 && slowness(weak) > slowness(fit) * 1.2);
});

test('a broken leg takes the best part of a week, longer for one who does not eat', () => {
  const days = (how) => { const p = body(); p.limbs.legL = 0.8; let d = 0; while (p.limbs.legL > 0.1 && d < 60) { live(p, 24, how); d++; } return d; };
  const well = days(), badly = days({ eats: false });
  assert.ok(well >= 4 && well <= 8, `${well} days`);
  assert.ok(badly > well, `${badly} days hungry, ${well} fed`);
});

test('a dirty wound festers and kills in days, and antibiotics stop it', () => {
  const bitten = () => body({ wounds: [{ part: 'forearmL', rate: 0.3, damage: 14, open: false, tied: false, dirty: true, cause: 'teeth' }] });
  const left = live(bitten(), 30);
  assert.ok(fever(left) > 0.25 && feels(left).some((s) => s === 'FEVERISH' || s === 'BURNING UP'), `fever ${fever(left)}`);
  assert.equal(live(left, 24 * 8).hp <= 0, true, 'lived with it');
  const p = live(bitten(), 30);
  cure(p);
  live(p, 72);
  assert.ok(fever(p) === 0 && p.hp > 80, `fever ${fever(p)}, ${p.hp}`);
});

test('what stops blood mends no bones, on the land', () => {
  const s = new Walk({ seed: 3 }), { me, world: w } = s;
  hurt(w, me, { damage: 30, part: 'thighL', cause: 'claws' });
  const kit = w.items.make('med.medkit'), leg = me.limbs.legL;
  apply(w, me, kit, treats(me, spec(kit)));
  assert.ok(me.wounds.every((q) => !q.open));
  assert.equal(treats(me, spec(kit)), null);
  assert.equal(me.limbs.legL, leg);
});

test('a night is slept through or broken, the clock goes on, and nobody sleeps who bleeds', () => {
  const s = new Walk({ seed: 3 }), { me, world: w } = s;
  assert.match(s.sleep(), /not tired/);
  me.needs.rest = 0.1;
  hurt(w, me, { damage: 20, part: 'torso' });
  assert.match(s.sleep(), /bleeding/);
  me.wounds = [];
  const from = w.time, said = s.sleep();
  assert.match(said, /Slept|wakes you/);
  assert.ok(w.time > from + HOUR * 0.1 && w.time < from + DAY);
  assert.ok(me.needs.rest > 0.1);
  for (let k = 0; k < 120; k++) s.step();
  assert.ok(w.finite());
  // Kept awake too long, one drops where they stand.
  me.needs.rest = 0;
  const then = w.time;
  for (let k = 0; k < 40; k++) s.step();
  assert.ok(w.time > then + HOUR * 0.1, 'never dropped');
});
