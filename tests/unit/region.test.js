import assert from 'node:assert/strict';
import { test } from 'node:test';
import { serialize } from 'node:v8';
import { holder, sleep, wake } from '../../src/region/district.js';
import { die } from '../../src/sim/health.js';
import { dropAt } from '../../src/sim/items.js';
import { MAT } from '../../src/sim/materials.js';

const district = (n) => ({ n, seed: 30 + n, people: Array.from({ length: 18 }, (_, k) => ({ id: 10000 + 100 * n + k, team: 'others', state: 'up' })) });
const census = (d) => [holder(d), ...d.people.map((p) => [p.id, p.team, p.state])];

test('a district wakes as it slept, with the dead, their things and a breach', (t) => {
  const d = district(0), w = wake(d, 0);
  const [p, q] = w.people;
  q.mind.grudges = new Set([p.id]);
  q.name = 'Hazel';
  die(w, p);
  const bag = w.items.make('pack.small');
  dropAt(w, bag, 2, 3);
  w.vox.box(3, 2, 0, 3.2, 5, 2, MAT.concrete);
  w.vox.box(3, 3, 0.5, 3.2, 4, 1.5, 0);
  const before = census(d), digest = w.digest(), start = performance.now();
  sleep(d, w);
  const slept = performance.now(), size = serialize(d).length, then = performance.now();
  const again = wake(d, 0);
  t.diagnostic(`sleep ${(slept - start).toFixed(1)} ms, wake ${(performance.now() - then).toFixed(1)} ms, packed ${size} bytes`);
  assert.equal(again.digest(), digest);
  sleep(d, again);
  const later = wake(d, 3600);
  assert.equal(later.time, 3600);
  assert.deepEqual(census(d), before);
  assert.deepEqual(later.person(q.id).mind.grudges, q.mind.grudges);
  assert.equal(later.person(q.id).name, q.name);
  assert.deepEqual(later.person(q.id).look, q.look);
  assert.deepEqual(later.person(p.id).ragdoll, p.ragdoll);
  assert.deepEqual(later.items.get(bag.id).place, bag.place);
  assert.equal(later.vox.at(3.1, 3.5, 1), 0);
  assert.equal(later.vox.at(3.1, 3.5, 1.8), MAT.concrete);
});
