import assert from 'node:assert/strict';
import { test } from 'node:test';
import { layPlace, layTile } from '../../src/land/ground.js';
import { TILE, planLand, within } from '../../src/land/plan.js';
import { open, shut } from '../../src/land/matter.js';
import { Sky } from '../../src/land/sky.js';
import { MAT } from '../../src/sim/materials.js';
import { CRACK, Voxels } from '../../src/sim/voxels.js';
import { World } from '../../src/sim/world.js';

const meets = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

test('a land has its towns, roads that join them all, and country between, none on top of another', (t) => {
  for (let seed = 0; seed < 200; seed++) {
    const land = planLand(seed), { places, roads, w, h } = land, towns = places.filter((p) => p.kind === 'town');
    assert.equal(towns.length, 30);
    assert.equal(new Set(towns.map((p) => p.name)).size, towns.length);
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
    for (let k = 0; k < towns.length; k++) for (const r of roads) if (seen.has(r.a) || seen.has(r.b)) { seen.add(r.a); seen.add(r.b); }
    assert.equal(seen.size, towns.length, `${seed}: a town cannot be got to`);
    const country = places.length - towns.length;
    assert.ok(country >= 75, `${seed}: only ${country} places in the country`);
    if (seed < 4) t.diagnostic(`LAND ${seed}: ${w} by ${h} m, ${country} places between; ${roads.length} roads, ${Math.min(...roads.map((r) => r.metres)).toFixed(0)} to ${Math.max(...roads.map((r) => r.metres)).toFixed(0)} m`);
  }
});

test('the same seed is the same land, and every tile of it says what is in it', () => {
  assert.deepEqual(planLand(7), planLand(7));
  assert.notDeepEqual(planLand(7).places, planLand(8).places);
  const land = planLand(7), found = new Set();
  for (let y = 0; y < land.h; y += TILE) for (let x = 0; x < land.w; x += TILE) for (const p of within(land, { x, y, w: TILE, h: TILE }).places) found.add(p.n);
  assert.equal(found.size, land.places.length);
});

test('most of a land is empty: hardly a safe town, a few strongholds far from them, and one sets out alone', (t) => {
  const all = [], dead = [];
  for (let seed = 0; seed < 100; seed++) {
    const { places, start } = planLand(seed), lived = places.filter((p) => p.who), towns = lived.filter((p) => p.kind === 'town');
    assert.equal(towns.filter((p) => p.who.team === 'others').length, 2);
    assert.ok(towns.filter((p) => p.who.size >= 10 && p.who.team !== 'others').length >= 3);
    assert.ok(lived.length < places.length / 3);
    const home = places[start], near = Math.min(...lived.map((p) => Math.hypot(p.x + p.w / 2 - home.x - home.w / 2, p.y + p.h / 2 - home.y - home.h / 2)));
    assert.ok(!home.who && near > 50, `${seed}: somebody ${near.toFixed(0)} m off`);
    all.push(lived.reduce((n, p) => n + p.who.size, 0));
    dead.push(places.reduce((n, p) => n + p.dead, 0));
    assert.equal(home.dead, 0);
  }
  t.diagnostic(`LAND people: ${Math.min(...all)} to ${Math.max(...all)} alive, ${Math.min(...dead)} to ${Math.max(...dead)} dead`);
  assert.ok(Math.max(...all) < 400);
});

/** Part of a land as one world, every tile of it laid. */
function piece(land, x0, y0, x1, y1) {
  const laid = new Map(), of = (n) => { if (!laid.has(n)) laid.set(n, layPlace(land.places[n])); return laid.get(n); };
  const w = new World({ w: x1 - x0, h: y1 - y0, seed: 1 }), all = [], times = [];
  for (let y = y0; y < y1; y += TILE) for (let x = x0; x < x1; x += TILE) {
    for (const p of within(land, { x, y, w: TILE, h: TILE }).places) of(p.n);
    const began = performance.now(), t = layTile(land, { x, y, w: TILE, h: TILE }, of);
    times.push(performance.now() - began);
    all.push(t);
    const v = open(t.vox), n = TILE * 4, a = (x - x0) * 4, b = (y - y0) * 4;
    for (let i = 0; i < v.index.length; i++) {
      const slot = v.index[i];
      w.vox.brick(w.vox.brickAt(a + (i % n), b + (Math.floor(i / n) % n), Math.floor(i / (n * n))), slot, slot > 0 ? v.store.subarray(slot * 512, slot * 512 + 512) : null);
    }
    for (let c = 0; c < TILE * 8; c++) w.ground.set(t.ground.subarray(c * TILE * 8, (c + 1) * TILE * 8), (x - x0) * 8 + w.gw * ((y - y0) * 8 + c));
    // No picture is made of it.
    w.vox.dirty.clear();
  }
  w.ready();
  return { w, all, laid, times };
}

test('from one town one walks to the next, over ground laid tile by tile', (t) => {
  const land = planLand(3), [a, b] = land.places, lo = (v) => Math.floor(v / TILE) * TILE, hi = (v) => Math.ceil(v / TILE) * TILE;
  const { w, all, laid, times } = piece(land, lo(a.x), lo(Math.min(a.y, b.y)), hi(b.x + b.w), hi(Math.max(a.y + a.h, b.y + b.h)));
  const x0 = lo(a.x), y0 = lo(Math.min(a.y, b.y)), into = (p, q) => w.nav.near(p.x + q.x - x0, p.y + q.y - y0, 3);
  const spot = (n) => laid.get(n).rooms[0].open[0], from = into(laid.get(0), spot(0)), to = into(laid.get(1), spot(1));
  const reach = w.nav.flood(...from);
  assert.ok(w.nav.reached(reach, ...to), 'there is no way over');
  // Every wall, door and crate of a town is in the land, once.
  for (const n of [0, 1]) {
    const p = laid.get(n), v = p.world.vox;
    let wrong = 0;
    for (let k = 0; k < 40000; k++) {
      const x = (k * 7919) % v.nx, y = (k * 104729) % v.ny, z = k % v.nz;
      if (v.raw(x, y, z) !== w.vox.raw(x + (p.x - x0) * 32, y + (p.y - y0) * 32, z)) wrong++;
    }
    assert.equal(wrong, 0);
    const ids = (k, list) => [all.flatMap((q) => q.extras.flatMap((e) => e[k].map((o) => o.id))).filter((id) => Math.floor(id / 1e6) === n + 1).sort((c, d) => c - d), list.map((o) => o.id).sort((c, d) => c - d)];
    for (const k of ['doors', 'lamps', 'things', 'stores']) assert.deepEqual(...ids(k, p.world[k]), k);
    assert.deepEqual(...ids('items', [...p.world.items.list.values()]), 'items');
  }
  times.sort((c, d) => c - d);
  t.diagnostic(`GROUND ${all.length} tiles, each in ${times[times.length >> 1].toFixed(1)} ms, worst ${times.at(-1).toFixed(1)}, ${(all.reduce((n, q) => n + q.vox.store.byteLength + q.vox.index.byteLength + q.ground.length * 2, 0) / 1e6 / all.length).toFixed(2)} MB; trees and rubble in ${all.filter((q) => q.extras[0].things.length > 0).length}`);
});

test('every kind of place can be laid, wherever it stands', (t) => {
  const worst = {};
  for (let seed = 10; seed < 11; seed++) for (const p of planLand(seed).places) {
    const began = performance.now(), { rooms, world, x, y } = layPlace(p), ms = performance.now() - began;
    worst[p.kind] = Math.max(worst[p.kind] ?? 0, ms);
    assert.ok(rooms.every((r) => r.open.length >= 12), p.kind);
    assert.ok(x >= p.x - 0.3 && y >= p.y - 0.3 && x + world.w <= p.x + p.w + 0.3 && y + world.h <= p.y + p.h + 0.3, `${p.kind} is bigger than its plot`);
  }
  t.diagnostic(`GROUND places, ms at worst: ${Object.entries(worst).map(([k, v]) => `${k} ${v.toFixed(0)}`).join(', ')}`);
});

/** What is in every brick, whatever slot it is kept in. */
const matter = (v) => Array.from(v.index, (i) => (i <= 0 ? i : [...v.store.subarray(i * 512, i * 512 + 512)].join()));

test('bricks packed and opened are the same: empty, whole, cracked, alike, and freed', () => {
  const v = new Voxels(2, 2, MAT.earth);
  v.index.fill(0);
  assert.deepEqual(matter(open(shut(v))), matter(v));
  v.set(0, 0, 0, MAT.wood);
  v.set(8, 0, 0, CRACK | MAT.wood);
  v.set(16, 0, 0, CRACK | MAT.wood);
  v.fill(0, 0, 0, 8, 8, 8, MAT.concrete);
  assert.ok(v.free.length > 0);
  const back = open(shut(v));
  assert.deepEqual(matter(back), matter(v));
  assert.notEqual(back.index[1], back.index[2], 'two bricks that are alike share a slot to write in');
});

test('the sun goes round in a day, nights are dark, and a front takes half an hour to pass', () => {
  const sky = new Sky(4), day = 86400;
  sky.hour = 8;
  assert.ok(sky.read(5).daylight > sky.read(0).daylight);
  assert.equal(sky.read(day).angle, sky.read(0).angle);
  assert.equal(sky.read(14 * 3600).daylight, 0.05);
  sky.change(3600);
  assert.notEqual(sky.from.name, sky.to.name);
  assert.equal(sky.read(3600).name, sky.from.name);
  assert.equal(sky.read(3600 + 1800).name, sky.to.name);
});
