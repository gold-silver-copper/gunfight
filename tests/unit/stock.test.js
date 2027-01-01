// What is left to find.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { spec } from '../../src/data/catalogue.js';
import { Walk } from '../../src/land/walk.js';

test('much is empty, and what there is lies where it would be: food in kitchens, dressings by the sink, few guns', (t) => {
  const kinds = {}, where = {};
  let stores = 0, bare = 0, windows = 0;
  for (let seed = 1; seed <= 6; seed++) {
    const { world: w } = new Walk({ seed });
    windows++;
    const ids = [...w.items.list.values()].map((i) => i.id);
    assert.equal(new Set(ids).size, ids.length);
    for (const s of w.stores) {
      const inside = w.items.where((p) => p.in === s);
      stores++;
      if (inside.length === 0) bare++;
      for (const i of inside) {
        const { kind } = spec(i);
        kinds[kind] = (kinds[kind] ?? 0) + 1;
        ((where[s.def.slice(10)] ??= {})[kind] ??= 0, where[s.def.slice(10)][kind]++);
      }
    }
  }
  t.diagnostic(`STOCK a window of 256 m: ${(stores / windows).toFixed(0)} that open, ${((100 * bare) / stores).toFixed(0)}% empty; ${Object.entries(kinds).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${(n / windows).toFixed(1)}`).join(', ')}`);
  t.diagnostic(`STOCK by what it is: ${Object.entries(where).map(([k, v]) => `${k} ${Object.entries(v).map(([a, n]) => `${a} ${n}`).join(' ')}`).join('; ')}`);
  assert.ok(bare / stores > 0.35 && bare / stores < 0.8);
  assert.ok(kinds.food > kinds.gun * 3, 'more guns than food');
  assert.ok((where.fridge?.food ?? 0) + (where.cupboard?.food ?? 0) > 0);
  assert.ok((kinds.gun ?? 0) / windows < 8, `${kinds.gun} guns`);
});
