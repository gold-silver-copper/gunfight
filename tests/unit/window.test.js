import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Rng } from '../../src/core/rng.js';
import { Mirror } from '../../src/link/mirror.js';
import { Teller } from '../../src/link/tell.js';
import { wake } from '../../src/region/district.js';
import { shut } from '../../src/region/matter.js';
import { Marks, PATCH } from '../../src/render/marks.js';
import { hang } from '../../src/sim/doors.js';
import { put } from '../../src/sim/items.js';
import { MAT } from '../../src/sim/materials.js';
import { burst, inReach } from '../../src/sim/matter.js';
import { SHUT } from '../../src/sim/nav.js';
import { launch } from '../../src/sim/rounds.js';
import { shove } from '../../src/sim/things.js';
import { World } from '../../src/sim/world.js';

const field = (x, y, size) => new World({ x, y, w: size, h: size, seed: 1 });

function lay(w) {
  for (let x = w.x; x < w.right; x += 32) for (let y = w.y; y < w.top; y += 32) {
    w.surface(x, y, x + 32, y + 32, 1 + ((x + y) / 32 & 3));
    w.surface(x + 2, y + 1, x + 12, y + 9, 4, 1);
    w.vox.box(x, y + 8, 0, x + 32, y + 8.1, 1.9, MAT.wood);
    w.vox.box(x + 4, y, 0, x + 4.1, y + 32, 0.8, MAT.brick);
    w.vox.box(x + 2, y + 2, -0.4, x + 3, y + 3, 0, 0);
  }
}

function source() {
  const kept = new Map(), key = ({ x, y }) => `${x},${y}`;
  return {
    read(r) {
      if (!kept.has(key(r))) {
        const w = field(r.x, r.y, 32);
        lay(w);
        kept.set(key(r), { vox: shut(w.vox), ground: w.ground, roof: w.roof });
      }
      return kept.get(key(r));
    },
    write(r, data) { kept.set(key(r), data); },
  };
}

function compare(w, big) {
  const v = w.vox, other = big.vox;
  for (let y = w.y * 4; y < w.top * 4; y++) for (let x = w.x * 4; x < w.right * 4; x++) {
    for (let z = 0; z < v.bz; z++) {
      const a = v.index[v.brickAt(x, y, z)], b = other.index[other.brickAt(x, y, z)];
      if (a <= 0 || b <= 0) assert.equal(a, b);
      else assert.equal(Buffer.compare(v.store.subarray(a * 512, a * 512 + 512), other.store.subarray(b * 512, b * 512 + 512)), 0);
    }
    const edge = x === w.x * 4 || y === w.y * 4 || x === w.right * 4 - 1 || y === w.top * 4 - 1;
    assert.equal(w.nav.wayAt(x / 4, y / 4), edge ? SHUT : big.nav.wayAt(x / 4, y / 4));
    for (let j = 0; j < 4; j++) {
      const a = x / 4 + (j & 1) / 8, b = y / 4 + (j >> 1) / 8;
      assert.equal(w.groundAt(a, b), big.groundAt(a, b));
      assert.equal(w.roofed(a, b), big.roofed(a, b));
      assert.equal(w.nav.fineAt(a, b), big.nav.fineAt(a, b));
      assert.equal(w.nav.levelAt(a, b), big.nav.levelAt(a, b));
    }
  }
}

test('walking back over the same land brings back its holes, on the page too', () => {
  const w = field(32, 32, 64), big = field(0, 0, 160), land = source(), rng = new Rng(47);
  lay(big); big.ready();
  assert.ok(w.load(land)); w.ready();
  const t = new Teller(w), news = () => ({ said: { facts: {} }, news: t.tell() });
  const page = new Mirror(structuredClone({ ground: t.ground(), news: news() }));
  const back = [];
  for (let i = 0; i < 20; i++) {
    const [dx, dy] = i < 10 ? rng.pick([[32, 0], [-32, 0], [0, 32], [0, -32]].filter(([a, b]) => w.x + a >= 0 && w.y + b >= 0 && w.right + a <= big.w && w.top + b <= big.h)) : back.pop();
    if (i < 10) back.push([-dx, -dy]);
    const x = w.x + (dx > 0 ? 1 : 33) + i, y = w.y + (dy > 0 ? 8 : 40);
    for (const q of [w, big]) {
      q.vox.box(x, y, 0, x + 0.6, y + 0.2, 2, 0);
      q.nav.follow();
    }
    page.take(structuredClone(news()));
    assert.ok(w.slide(dx, dy));
    let n = 0, done;
    do {
      done = w.advance();
      page.take(structuredClone(news()));
      assert.equal(page.world.x, w.x);
      assert.equal(page.world.top, w.top);
      assert.ok(++n < 200);
    } while (!done);
    compare(w, big);
    compare(page.world, big);
  }
});

test('a tile brings and takes its doors, lamps, stains, furniture, fuel, stores and loose kit', () => {
  const w = field(0, 0, 64), land = source();
  const key = ({ x, y }) => 1000 + x + 512 * y;
  land.enter = (r) => {
    const x = r.x + 1, y = r.y + 1, id = key(r);
    hang(w, { x, y, a: 0, length: 1 });
    w.addLamp(x, y);
    w.things.push({ id, x0: x * 32, y0: y * 32, x1: x * 32 + 8, y1: y * 32 + 8, z1: 40 });
    w.stains.push({ x, y, r: 0.5, kind: 'blood', seed: id });
    w.fuel.set(id, { x, y, gone: false });
    const store = w.items.make('container.crate');
    put(store, { at: 'fixture', x, y });
    w.stores.push(store);
    put(w.items.make('ammo.556_fmj'), { at: 'floor', x, y });
  };
  land.leave = (r) => {
    const stays = (p) => p.x !== r.x + 1 || p.y !== r.y + 1;
    for (const name of ['doors', 'lamps', 'stains']) w[name] = w[name].filter(stays);
    w.things = w.things.filter((t) => t.id !== key(r));
    w.fuel.delete(key(r));
    w.stores = w.stores.filter((i) => stays(i.place));
    for (const i of w.items.list.values()) if (!stays(i.place)) w.items.drop(i);
  };
  w.load(land); w.ready();
  const p = w.add({ x: 36, y: 10, player: true, team: 'player' });
  p.grip = { thing: 1000, from: { ...w.things[0] } };
  const door = w.doors[1];
  Object.assign(door, { held: 1, behind: 1000 });
  const t = new Teller(w), news = () => ({ said: { facts: {} }, news: t.tell() });
  const page = new Mirror(structuredClone({ ground: t.ground(), news: news() }));
  const ids = (list) => list.map((o) => o.id);
  for (const dx of [32, -32]) {
    assert.ok(w.slide(dx, 0));
    let done;
    do {
      done = w.advance();
      page.take(structuredClone(news()));
      for (const name of ['doors', 'lamps', 'things', 'stores']) assert.deepEqual(ids(page.world[name]), ids(w[name]), name);
      assert.deepEqual(page.world.fuel, w.fuel);
      assert.deepEqual(page.world.stains, w.stains);
      assert.deepEqual([...page.world.items.list.keys()], [...w.items.list.keys()]);
    } while (!done);
    assert.equal(p.grip, null);
    assert.equal(door.held, 0);
  }
});

test('saving cancels a wait or completes a slide and only changed tiles need keeping', () => {
  const w = field(0, 0, 64), land = source(), write = land.write, read = land.read;
  const flags = [], rect = { x: 0, y: 0, w: 32, h: 32 };
  land.write = (r, data, touched) => {
    flags.push([r.x, r.y, touched]);
    if (touched) write(r, data);
  };
  w.load(land); w.ready();
  assert.ok(!w.touched(rect));
  w.vox.box(1, 8, 0.5, 2, 8.1, 1, 0);
  w.surface(1, 1, 2, 2, 3, 1);
  assert.ok(w.touched(rect));
  const snapshot = w.tile(rect);
  land.read = () => null;
  assert.ok(w.slide(32, 0) && w.sliding);
  assert.equal(w.advance(), false);
  w.finishSlide();
  assert.ok(!w.sliding);
  assert.equal(w.x, 0);
  assert.deepEqual(flags, []);
  land.read = read;
  assert.ok(w.slide(32, 0));
  w.advance();
  w.finishSlide();
  assert.ok(!w.sliding);
  assert.equal(w.x, 32);
  assert.deepEqual(flags, [[0, 0, true], [0, 32, false]]);
  assert.deepEqual(read(rect), snapshot);
  assert.ok(!w.touched({ x: 64, y: 0 }));
  assert.throws(() => w.tile(rect), RangeError);
  assert.ok(w.slide(-32, 0));
  w.advance();
  w.finishSlide();
  assert.ok(!w.touched(rect));
  assert.equal(w.vox.at(1.5, 8.05, 0.75), 0);
  assert.ok(w.roofed(1.5, 1.5));
});

test('a wall laid against the closed seam still blocks the incoming side when it opens', () => {
  const w = field(0, 0, 64);
  w.load(source()); w.ready();
  const teller = new Teller(w);
  teller.ground();
  assert.ok(w.slide(32, 0));
  // Wait for the first rows to have been widened, but not the last tile.
  while (!w.advance()) if (teller.tell().changes.some((c) => c.row)) break;
  assert.equal(w.right, 64);
  w.vox.box(63.75, 12, 0, 64, 13, 2, MAT.brick);
  w.nav.follow();
  w.finishSlide();
  assert.equal(w.nav.wayAt(64, 12.5), SHUT);
  assert.notEqual(w.nav.wayAt(64.5, 12.5), SHUT);
});

test('a strip waits intact for its source and will not retire live actors', () => {
  const w = field(-32, -32, 64), land = source(), events = [];
  w.load(land); w.ready();
  const p = w.add({ x: -4, y: 1, player: true, team: 'player' });
  assert.equal(w.slide(32, 0), false);
  p.x = 2;
  const read = land.read;
  land.read = () => null;
  land.leave = (r) => events.push(['leave', r.x, w.x]);
  land.enter = (r) => events.push(['enter', r.x, w.x]);
  assert.ok(w.slide(32, 0));
  assert.equal(w.advance(), false);
  assert.equal(w.x, -32);
  assert.deepEqual(events, []);
  land.read = read;
  w.advance();
  assert.equal(w.nav.fineAt(-1, 1), SHUT);
  assert.equal(w.nav.wayAt(33, 1), SHUT);
  assert.ok(w.vox.see(1, 1, 2, -1, 0, 0, 10) < 1.01);
  launch(w, p, 'gun.maple_m4', 'ammo.556_fmj', [1, 1, 2], [-1, 0, 0], 900);
  w.step();
  assert.equal(w.rounds.length, 0);
  assert.equal(w.events.find((e) => e.kind === 'flew').tx, 0);
  while (!w.advance()) continue;
  assert.deepEqual(events, [['leave', -32, -32], ['leave', -32, -32], ['enter', 32, 0], ['enter', 32, 0]]);
});

test('feet, routes, rounds, blasts, falling wood and a shove straddle the wrap', () => {
  function fight(w) {
    const v = w.vox;
    v.box(64, 61, 0, 64.04, 63, 2, MAT.drywall);
    v.box(63.8, 64, 1.2, 64.3, 64.2, 1.3, MAT.wood);
    v.box(63.75, 65, 0, 64, 65.25, 0.5, MAT.wood);
    w.ready();
    w.loosen(2048, 2048, v.ground + 38);
    const route = w.nav.route(60, 62, 66, 62);
    assert.ok(route);
    const t = { x0: 2040, x1: 2048, y0: 2080, y1: 2088, z1: v.ground + 16 };
    assert.ok(shove(w, t, 4, 0));
    const p = w.add({ player: true, x: 63.8, y: 67, team: 'player' });
    Object.assign(p.intent, { walkX: 1, aimX: 70, aimY: 67 });
    launch(w, p, 'gun.maple_m4', 'ammo.556_fmj', [60, 62, 1.4], [1, 0, 0], 900);
    for (let i = 0; i < 24; i++) w.step();
    assert.ok(p.x > 64 && w.pieces.length);
    const at = { x: 63.9, y: 62, z: 1.3 };
    burst(w, { ...at, todo: inReach(w, at, 1) }, 1e6, 200);
    return { route, x: p.x, y: p.y, pieces: w.pieces, t, events: w.events, matter: v.read(2032, 1952, v.ground, 2064, 2096, v.ground + 64) };
  }
  assert.deepEqual(fight(field(32, 32, 64)), fight(field(0, 0, 128)));
});

function memory(t, w, label) {
  const v = w.vox, pages = new Marks(w);
  pages.all(w);
  const marks = pages.w * pages.h * 4, painted = pages.pages.size * PATCH * PATCH * 4;
  const nav = w.nav.way.byteLength + w.nav.level.byteLength + w.nav.fine.byteLength;
  const terrain = w.ground.byteLength + w.roof.byteLength, index = v.index.byteLength;
  const stores = [v.store.length, Math.ceil(v.used * 1.25 + 1024) * 512, Math.ceil((v.used * 1.25 + 2048) / 2048) * 1048576];
  const search = w.nav.way.length * 24, total = (terrain + index) * 3 + marks + painted + nav * 2 + search + stores.reduce((a, b) => a + b);
  let mixed = 0;
  for (const slot of v.index) if (slot > 0) mixed++;
  t.diagnostic(`${label} grid bytes ${JSON.stringify({ index, terrain, nav, search, marks, painted, stores, total, oldDistrict: !w.source ? total + marks - painted + search : undefined, usedStore: v.used * 512, withoutSharing: mixed * 512 })}`);
}

test('straight and diagonal runs at six metres a second keep up with both axes', (t) => {
  const w = field(0, 0, 256), blank = field(0, 0, 32);
  const tile = { vox: shut(blank.vox), ground: blank.ground, roof: blank.roof };
  w.load({ read: () => tile, write() {} }); w.ready();
  const p = w.add({ x: 128, y: 128, player: true, team: 'player' });
  for (const diagonal of [false, true]) {
    let margin = Infinity, count = 0, advances = 0;
    for (let step = 0; step < 1280; step++) {
      const speed = 6 / 60 / (diagonal ? Math.SQRT2 : 1);
      p.x += speed;
      if (diagonal) p.y += speed;
      if (!w.sliding) {
        const x = p.x - w.x - 128, y = p.y - w.y - 128;
        if (x >= 16 || y >= 16) {
          assert.ok(x >= y ? w.slide(32, 0) : w.slide(0, 32));
          advances = 0;
        }
      }
      if (w.sliding) {
        advances++;
        if (w.advance()) {
          assert.equal(advances, 114);
          count++;
        }
      }
      margin = Math.min(margin, w.right - p.x, w.top - p.y, p.x - w.x, p.y - w.y);
    }
    t.diagnostic(`${diagonal ? 'diagonal' : 'straight'}: ${count} slides, ${margin.toFixed(1)} m least margin`);
    assert.ok(margin >= 95 && count >= 4);
  }
});

function districtTiles(district) {
  const v = district.vox, cols = Math.floor(v.w / 32), rows = Math.floor(v.h / 32);
  return Array.from({ length: cols * rows }, (_, k) => {
    const x = k % cols * 128, y = Math.floor(k / cols) * 128;
    const index = new Int32Array(128 * 128 * v.bz);
    for (let z = 0; z < v.bz; z++) for (let j = 0; j < 128; j++) {
      const at = v.brickAt(x, y + j, z);
      index.set(v.index.subarray(at, at + 128), 128 * (j + z * 128));
    }
    const layer = (a) => {
      const out = new Uint8Array(65536);
      for (let j = 0; j < 256; j++) {
        const at = v.fineAt(2 * x, 2 * y + j);
        out.set(a.subarray(at, at + 256), j * 256);
      }
      return out;
    };
    return { vox: shut({ index, store: v.store }), ground: layer(district.ground), roof: layer(district.roof) };
  });
}

test('cost of moving at a run over distinct districts', (t) => {
  const tiles = [];
  for (let n = 0; tiles.length < 72; n++) {
    const district = wake({ seed: 30 + n, n, people: [] }, 0);
    if (n === 0) memory(t, district, 'district');
    tiles.push(...districtTiles(district));
  }
  for (const size of [192, 256]) {
    const w = field(0, 0, size);
    w.load({ read: ({ x, y }) => tiles[(x / 32) * 8 + y / 32], write() {} }); w.ready();
    memory(t, w, size);
    const p = w.add({ x: size / 2 + 16, y: size / 2, player: true, team: 'player' });
    Object.assign(p.intent, { walkX: 1, pace: 'run', aimX: size, aimY: p.y });
    assert.ok(w.slide(32, 0));
    const teller = new Teller(w), news = () => ({ said: { facts: {} }, news: teller.tell() });
    const page = new Mirror(structuredClone({ ground: teller.ground(), news: news() }));
    const times = [], steps = [], tell = [], take = [], phases = {};
    let done;
    do {
      const start = performance.now();
      done = w.advance();
      times.push(performance.now() - start);
      w.step();
      const told = performance.now();
      steps.push(told - start);
      const update = news(), received = performance.now();
      tell.push(received - told);
      page.take(update);
      take.push(performance.now() - received);
      const [change] = update.news.changes;
      const phase = !change ? 'keep' : change.row ? 'widen' : change.box ? 'install' : 'edge';
      phases[phase] = Math.max(phases[phase] ?? 0, times.at(-1));
    } while (!done);
    t.diagnostic(`${size} worst slide ms by phase: ${JSON.stringify(phases)}`);
    for (const [label, values] of [['advance', times], ['full step', steps], ['tell', tell], ['take', take]]) {
      values.sort((a, b) => a - b);
      t.diagnostic(`${size} ${label} ${values.length} steps, median p99 worst ms: ${[values[values.length >> 1], values[Math.floor(values.length * 0.99)], values.at(-1)].map((n) => n.toFixed(3))}`);
    }
  }
});
