import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DYES, EYES, SKINS, anyone, known } from '../../src/data/looks.js';
import { ofKind } from '../../src/data/catalogue.js';
import { LOOKS } from '../../src/render/figures.js';
import { Rng } from '../../src/core/rng.js';
import { district } from '../../src/map/district.js';
import { Host } from '../../src/link/host.js';

test('a district is full of people who do not look alike', () => {
  const people = [3, 7].flatMap((seed) => district({ seed }).world.people);
  const many = (k) => new Set(people.map((p) => p.look[k])).size;
  assert.equal(many('skin'), SKINS.length);
  assert.ok(many('hair') >= 7 && many('eyes') >= 5 && many('style') >= 7 && many('beard') === 5, ['hair', 'eyes', 'style', 'beard'].map(many).join());
  assert.ok(people.every((p) => known(p.look) === p.look && !Object.values(DYES).includes(p.look.hair)));
});

test('a look that cannot be had is not kept', () => {
  const look = anyone(new Rng(4));
  assert.equal(known(look), look);
  for (const bad of [{}, null, { ...look, eyes: 'red' }, { ...look, style: 2 }]) assert.deepEqual(known(bad), {});
});

test('the player looks as they chose', async () => {
  const look = { ...anyone(new Rng(4)), hair: DYES.pink, eyes: EYES.violet };
  const host = new Host(({ error }) => assert.equal(error, undefined));
  await host.hear({ id: 1, ask: 'begin', kind: 'quick', options: { seed: 5, theme: 'home' }, look });
  assert.deepEqual(host.session.me.look, look);
});

test('every food and every medicine has a look of its own', () => {
  const all = [...ofKind('food'), ...ofKind('medical')].map((d) => [d.id, JSON.stringify(LOOKS[d.id.split('.')[1]])]);
  for (const [id, look] of all) assert.ok(look, `${id} has none`);
  assert.equal(new Set(all.map(([, look]) => look)).size, all.length);
});
