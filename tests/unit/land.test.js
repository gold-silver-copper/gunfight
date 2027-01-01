import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FIRST_DEAD, layPlace, layTile } from '../../src/land/ground.js';
import { RUINS, harmOf } from '../../src/land/ruin.js';
import { TILE, along, passes, planLand, within } from '../../src/land/plan.js';
import { Sky } from '../../src/land/sky.js';
import { GROUND, MAT } from '../../src/sim/materials.js';
import { tile } from '../../src/sim/strips.js';
import { CRACK } from '../../src/sim/voxels.js';
import { World } from '../../src/sim/world.js';

const meets = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

test('a land has its towns, roads that join them all, and country between, none on top of another', (t) => {
  for (let seed = 0; seed < 200; seed++) {
    const land = planLand(seed), { places, roads, ways, streams, w, h } = land, towns = places.filter((p) => p.kind === 'town');
    assert.ok(towns.length >= 20, `${seed}: ${towns.length} towns`);
    assert.equal(new Set(towns.map((p) => p.name)).size, towns.length);
    assert.equal(w % TILE + h % TILE, 0);
    for (const p of places) {
      assert.ok(p.x > 0 && p.y > 0 && p.x + p.w < w && p.y + p.h < h, `${seed}: ${p.kind} hangs over the edge`);
      for (const q of places) if (p.n < q.n) assert.ok(!meets(p, q), `${seed}: ${p.kind} stands in ${q.kind}`);
      for (const s of streams) assert.ok(!passes(p, s.line, s.wide / 2), `${seed}: ${p.kind} stands in the water`);
      if (p.kind === 'town' || p.kind === 'roadblock') continue;
      for (const s of ways) if (s.ground !== 'mud') assert.ok(!passes(p, s.line, s.wide / 2), `${seed}: ${p.kind} stands in the road`);
    }
    // A road goes through no town but its own two.
    for (const r of roads) for (const q of towns) if (q.n !== r.a && q.n !== r.b) assert.ok(!passes(q, r.line), `${seed}: a road runs through ${q.name}`);
    // All of a road is laid, whoever shares it.
    for (const r of roads) for (let d = 0; d < r.metres; d += 9) { const q = along(r.line, d); assert.ok(ways.some((s) => passes({ ...q, w: 0, h: 0 }, s.line, 1)), `${seed}: a gap in the road from ${r.a} to ${r.b}`); }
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
    for (const p of places) if (p !== home && (p.who || p.dead > 0)) assert.ok(Math.hypot(Math.max(0, p.x - home.x - home.w, home.x - p.x - p.w), Math.max(0, p.y - home.y - home.h, home.y - p.y - p.h)) > 45, `${seed}: the dead or the living are next to where one sets out`);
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
  w.load({
    read({ x, y }) {
      const r = { x: x + x0, y: y + y0, w: TILE, h: TILE };
      for (const p of within(land, r).places) of(p.n);
      const began = performance.now(), t = layTile(land, r, of);
      times.push(performance.now() - began);
      all.push(t);
      for (const { def, place: q } of t.extras.items) if (q.at === 'floor' || q.at === 'fixture') assert.ok(q.x >= r.x && q.x < r.x + TILE && q.y >= r.y && q.y < r.y + TILE, `${def} is in a tile it does not lie in`);
      return t;
    },
  });
  w.ready();
  return { w, all, laid, times };
}

test('from one town one walks to the next, over ground laid tile by tile', (t) => {
  // The shortest road there is that goes over water.
  const land = planLand(3), over = (r) => land.streams.some((s) => r.line.some((q, k) => k > 0 && passes({ x: Math.min(q.x, r.line[k - 1].x), y: Math.min(q.y, r.line[k - 1].y), w: Math.abs(q.x - r.line[k - 1].x), h: Math.abs(q.y - r.line[k - 1].y) }, s.line)));
  const road = land.roads.filter(over).sort((p, q) => p.metres - q.metres)[0], [a, b] = [land.places[road.a], land.places[road.b]].sort((p, q) => p.x - q.x), lo = (v) => Math.floor(v / TILE) * TILE, hi = (v) => Math.ceil(v / TILE) * TILE;
  const { w, all, laid, times } = piece(land, lo(a.x), lo(Math.min(a.y, b.y)), hi(Math.max(a.x + a.w, b.x + b.w)), hi(Math.max(a.y + a.h, b.y + b.h)));
  const x0 = lo(a.x), y0 = lo(Math.min(a.y, b.y)), into = (p, q) => w.nav.near(p.x + q.x - x0, p.y + q.y - y0, 3);
  const spot = (n) => laid.get(n).rooms[0].open[0], from = into(laid.get(a.n), spot(a.n)), to = into(laid.get(b.n), spot(b.n));
  const reach = w.nav.flood(from.x, from.y);
  assert.ok(w.nav.reached(reach, to.x, to.y), 'there is no way over');
  const lying = all.flatMap((q) => q.extras.items.map((i) => i.id));
  assert.equal(new Set(lying).size, lying.length, 'something lies in two tiles');
  // Every wall, door and crate of a town is in the land, once.
  assert.ok(w.ground.includes(GROUND.water) && w.ground.includes(GROUND.concrete), 'no stream, or no bridge over it');
  for (const n of [a.n, b.n]) {
    const p = laid.get(n), v = p.world.vox;
    let wrong = 0;
    for (let k = 0; k < 40000; k++) {
      const x = (k * 7919) % v.nx, y = (k * 104729) % v.ny, z = k % v.nz;
      if (v.raw(x, y, z) !== w.vox.raw(x + (p.x - x0) * 32, y + (p.y - y0) * 32, z)) wrong++;
    }
    assert.equal(wrong, 0);
    const ids = (k, list) => [all.flatMap((q) => q.extras[k].map((o) => o.id)).filter((id) => Math.floor(id / 1e6) === n + 1).sort((c, d) => c - d), list.map((o) => o.id).sort((c, d) => c - d)];
    for (const k of ['doors', 'lamps', 'things', 'stores']) assert.deepEqual(...ids(k, p.world[k]), k);
    assert.deepEqual(...ids('items', [...p.world.items.list.values()]), 'items');
  }
  times.sort((c, d) => c - d);
  t.diagnostic(`GROUND ${all.length} tiles, each in ${times[times.length >> 1].toFixed(1)} ms, worst ${times.at(-1).toFixed(1)}, ${(all.reduce((n, q) => n + q.vox.store.byteLength + q.vox.index.byteLength + q.ground.length * 2, 0) / 1e6 / all.length).toFixed(2)} MB; trees and rubble in ${all.filter((q) => q.extras.things.length > 0).length}`);
});

test('a great river is waded only at its fords, and there is one within reach of every bank', (t) => {
  let rivers = 0, metres = 0;
  for (let seed = 0; seed < 40; seed++) {
    const land = planLand(seed);
    for (const s of land.streams) {
      const own = land.deeps.filter((d) => s.line.length > 1 && passes({ ...d.line[1], w: 0, h: 0 }, s.line, 0.5));
      if (own.length === 0) continue;
      rivers++;
      for (const d of own) { const long = d.line.slice(1).reduce((n, q, k) => n + Math.hypot(q.x - d.line[k].x, q.y - d.line[k].y), 0); metres += long; assert.ok(long < 110, `${seed}: ${long.toFixed(0)} m with no ford`); }
    }
  }
  t.diagnostic(`RIVERS ${(rivers / 40).toFixed(1)} a land, ${(metres / 40).toFixed(0)} m of them deep`);
  assert.ok(rivers > 40);
  // One stretch and the ford at the end of it, laid.
  const land = planLand(3), d = land.deeps.reduce((a, b) => (a.wide > b.wide ? a : b)), mid = d.line[d.line.length >> 1], end = d.line.at(-1), lo = (v) => Math.floor(v / TILE) * TILE;
  const x0 = Math.max(0, lo(Math.min(mid.x, end.x) - 40)), y0 = Math.max(0, lo(Math.min(mid.y, end.y) - 40)), { w } = piece(land, x0, y0, Math.min(land.w, lo(Math.max(mid.x, end.x) + 40) + TILE), Math.min(land.h, lo(Math.max(mid.y, end.y) + 40) + TILE));
  assert.equal(w.nav.fineAt(mid.x - x0, mid.y - y0), 2, 'the middle of it can be walked in');
  const k = d.line.length >> 1, p = d.line[k - 1], l = Math.hypot(mid.x - p.x, mid.y - p.y), nx = -(mid.y - p.y) / l, ny = (mid.x - p.x) / l, side = (s) => w.nav.near(mid.x - x0 + nx * s * (d.wide / 2 + 3), mid.y - y0 + ny * s * (d.wide / 2 + 3), 2), a = side(1), b = side(-1);
  assert.ok(a && b && w.nav.reached(w.nav.flood(a.x, a.y), b.x, b.y), 'the other bank cannot be got to');
  // Whoever runs at it stops at the bank, and a round goes over.
  const me = w.add({ team: 'player', ...a, player: true });
  Object.assign(me.intent, { walkX: b.x - a.x, walkY: b.y - a.y, pace: 'run' });
  for (let n = 0; n < 240; n++) { w.step(); assert.notEqual(w.groundAt(me.x, me.y), GROUND.deep, 'in over their head'); }
  assert.ok(w.clearLine(a.x, a.y, 1.5, b.x, b.y, 1.5));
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

test('a town in ruins is broken in patches: walls are down, nothing hangs there, the dead are about, and one can still cross it', () => {
  for (let seed = 3; seed < 7; seed++) for (const how of RUINS) {
    const town = planLand(seed).places.find((p) => p.size === 'town' && !p.who), whole = layPlace({ ...town, ruin: undefined, dead: 30 }), { world: w, stands, x, y } = layPlace({ ...town, ruin: how, dead: 30 }), harm = harmOf(town.seed), what = `${seed}, ${how}`;
    let worst = 0, kept = 0, stood = 0;
    for (let b = 0; b < w.h; b += 0.5) for (let a = 0; a < w.w; a += 0.5) {
      const h = harm({ x: a, y: b }), was = whole.world.vox.at(a, b, 1.5) !== 0, is = w.vox.at(a, b, 1.5) !== 0;
      if (h > 0.66) { worst++; if (is && how === 'burnt') assert.fail(`${what}: something stands where nothing is left, at ${a}, ${b}`); }
      if (h < 0.5 && was) { stood++; kept += is; }
    }
    assert.ok(worst > 0 && stood > 0 && kept === stood, `${what}: ${worst} laid waste, ${kept} of ${stood} kept where no harm came`);
    for (const k of ['doors', 'lamps']) assert.ok(stands[k].every((q) => harm({ x: q.x - x, y: q.y - y }) < 0.55), `${what}: ${k} hang in the air`);
    assert.ok(stands.doors.length < whole.stands.doors.length);
    const dead = stands.posts.filter((q) => q.k >= FIRST_DEAD), there = dead.filter((q) => harm({ x: q.x - x, y: q.y - y }) > 0.5).length;
    assert.ok(there > dead.length * 0.7, `${what}: ${there} of ${dead.length} dead are where it is worst`);
    w.ready();
    const { rooms } = whole, open = rooms.flatMap((r) => r.open), reach = w.nav.flood(open[0].x, open[0].y), got = open.filter((q) => w.nav.reached(reach, q.x, q.y)).length;
    assert.ok(got > open.length * 0.85, `${what}: only ${got} of ${open.length} spots can be got to`);
  }
});

/** What is in every brick, whatever slot it is kept in. */
const matter = (v) => Array.from(v.index, (i) => (i <= 0 ? i : [...v.store.subarray(i * 512, i * 512 + 512)].join()));

test('a tile packed and loaded is the same: empty, whole, cracked, alike, and freed', () => {
  const w = new World({ w: TILE, h: TILE, seed: 1 }), all = { x: 0, y: 0, w: TILE, h: TILE }, v = w.vox, g = v.ground;
  v.set(0, 0, g, MAT.wood);
  v.set(8, 0, g, CRACK | MAT.wood);
  v.set(16, 0, g, CRACK | MAT.wood);
  v.fill(0, 0, g, 8, 8, g + 8, MAT.concrete);
  assert.ok(v.free.length > 0);
  const t = tile(w, all), back = new World({ w: TILE, h: TILE, seed: 1 });
  assert.equal(t.vox.store.length, 128, 'two bricks that are alike are kept once');
  back.load({ read: () => t });
  assert.deepEqual(matter(back.vox), matter(v));
  back.vox.set(8, 0, g, MAT.brick);
  assert.equal(back.vox.raw(16, 0, g), CRACK | MAT.wood, 'and written apart');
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
