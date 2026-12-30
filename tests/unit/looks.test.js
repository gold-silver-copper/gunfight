import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DYES, EYES, HAIR, SKINS, anyone, known } from '../../src/data/looks.js';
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

test('the player looks as they chose, in a fight and in a journey opened again', () => {
  const look = { ...anyone(new Rng(4)), hair: DYES.pink, eyes: EYES.violet }, other = { ...look, hair: HAIR.red };
  let last = null;
  const host = new Host(({ out, error }) => { assert.equal(error, undefined); last = out; });
  host.hear({ id: 1, ask: 'begin', kind: 'days', options: { seed: 5 }, look });
  assert.deepEqual(host.session.me.look, look);
  host.hear({ id: 2, ask: 'beginDay' });
  host.hear({ id: 3, ask: 'keep' });
  const { data } = structuredClone(last);
  host.hear({ id: 4, ask: 'open', data: structuredClone(data) });
  assert.deepEqual(host.session.me.look, look, 'as it was kept');
  host.hear({ id: 5, ask: 'open', data, look: other });
  assert.deepEqual(host.session.me.look, other, 'as chosen since');
});
