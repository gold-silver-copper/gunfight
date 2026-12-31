import assert from 'node:assert/strict';
import { test } from 'node:test';
import { TILE, planLand, within } from '../../src/land/plan.js';

const meets = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

test('a land has its towns, roads that join them all, and country between, none on top of another', (t) => {
  for (let seed = 0; seed < 200; seed++) {
    const land = planLand(seed), { places, roads, w, h } = land, towns = places.filter((p) => p.kind === 'town');
    assert.equal(towns.length, 6);
    assert.equal(w % TILE + h % TILE, 0);
    for (const p of places) {
      assert.ok(p.x > 0 && p.y > 0 && p.x + p.w < w && p.y + p.h < h, `${seed}: ${p.kind} hangs over the edge`);
      for (const q of places) if (p.n < q.n) assert.ok(!meets(p, q), `${seed}: ${p.kind} stands in ${q.kind}`);
      if (p.kind === 'town' || p.kind === 'roadblock') continue;
      for (const r of roads) for (const s of r.strips) assert.ok(!meets(p, s), `${seed}: ${p.kind} stands in the road`);
    }
    // A road goes through no town but its own two.
    for (const r of roads) for (const s of r.strips) for (const q of towns) if (q.n !== r.a && q.n !== r.b) assert.ok(!meets(s, q), `${seed}: a road runs through ${q.name}`);
    const seen = new Set([0]);
    for (let k = 0; k < 6; k++) for (const r of roads) if (seen.has(r.a) || seen.has(r.b)) { seen.add(r.a); seen.add(r.b); }
    assert.equal(seen.size, 6, `${seed}: a town cannot be got to`);
    const country = places.length - 6;
    assert.ok(country >= 15, `${seed}: only ${country} places in the country`);
    if (seed < 4) t.diagnostic(`LAND ${seed}: ${w} by ${h} m, ${country} places between: ${places.slice(6).map((p) => p.kind).join(' ')}; roads ${roads.map((r) => r.metres.toFixed(0)).join(' ')} m`);
  }
});

test('the same seed is the same land, and every tile of it says what is in it', () => {
  assert.deepEqual(planLand(7), planLand(7));
  assert.notDeepEqual(planLand(7).places, planLand(8).places);
  const land = planLand(7), found = new Set();
  for (let y = 0; y < land.h; y += TILE) for (let x = 0; x < land.w; x += TILE) for (const p of within(land, { x, y, w: TILE, h: TILE }).places) found.add(p.n);
  assert.equal(found.size, land.places.length);
});
