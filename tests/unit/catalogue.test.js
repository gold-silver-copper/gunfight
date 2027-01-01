import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ITEMS, faults, ofKind } from '../../src/data/catalogue.js';
import { PROPS } from '../../src/data/props.js';
import { MAT } from '../../src/sim/materials.js';

test('the catalogue has the whole range of kit', () => {
  const n = (kind) => ofKind(kind).length;
  assert.equal(n('gun'), 71);
  for (const [kind, count] of [['ammo', 41], ['magazine', 56], ['part', 33], ['medical', 10], ['melee', 15], ['food', 12], ['grenade', 5]]) assert.equal(n(kind), count, kind);
  const mounts = new Set(ofKind('gun').flatMap((g) => Object.values(g.sockets)));
  for (const p of ofKind('part')) assert.ok(mounts.has(p.fits), `nothing takes ${p.id}`);
  assert.ok(ofKind('armour').length >= 34 && ofKind('carry').length === 20 && ofKind('clothing').length >= 77);
  assert.deepEqual(faults([...ITEMS.values()]), []);
  assert.ok(faults([{ id: 'x', name: 'x', kind: 'gun', kg: 1, cells: [1, 1], cartridge: 'none' }]).length > 0, 'a bad row is caught');
});

test('props are made of matter that exists', () => {
  for (const [name, p] of Object.entries(PROPS)) for (const b of p.boxes) assert.ok(b[6] === 0 || MAT[b[6]], `${name}: ${b[6]}`);
});
