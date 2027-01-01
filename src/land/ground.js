// The land as ground. A place is laid by itself, once, and cut into tiles; a
// tile is what grows wild there, the roads over it, and its share of places.

import { Rng, hash } from '../core/rng.js';
import { THEMES } from '../data/themes.js';
import { townOf } from '../map/district.js';
import { makeGround } from '../map/ground.js';
import { Lay } from '../map/lay.js';
import { scatter, site } from '../map/sites.js';
import { stock, supply } from '../map/stock.js';
import { put } from '../sim/items.js';
import { GROUND, MAT } from '../sim/materials.js';
import { tile as packed } from '../sim/strips.js';
import { RES } from '../sim/voxels.js';
import { middle } from '../sim/things.js';
import { World } from '../sim/world.js';
import { TILE, passes, within } from './plan.js';
import { harmOf, ruin } from './ruin.js';
import { CELL as SQUARE } from './relief.js';

/** Numbers for what lies in a place begin at its own; below the first of them are people's. */
const EACH = 1e6;
const BRICKS = 4, CELLS = 8;
/** How much of a stream's bed is mud, on both sides together (m). */
const BANK = 1.8;

/** A place in the country: one site, with the field it stands in. */
function countryOf({ kind, w, h, seed }) {
  return makeGround({
    seed, names: [kind], build: (rng) => {
      const L = new Lay(w, h, rng.pick([0, 2]), rng.chance(0.5)), world = (L.world = new World({ w, h, seed })), s = { name: kind, x: 0, y: 0, w, h };
      site(L, s, THEMES[kind], rng);
      s.zones = L.zones;
      return { world, L, start: { x: 1, y: h / 2 }, exit: { x: w - 1, y: h / 2 }, sites: [s] };
    },
  });
}

/** From which number on those of a place are the dead. */
export const FIRST_DEAD = 50;
/** The number of the k-th person of a place. */
export const numberOf = (n, k) => 1000 + n * 100 + k;
/** The numbers within a place of all who are in it, alive or not. */
export const crowd = (place) => [...Array(place.who?.size ?? 0).keys(), ...Array.from({ length: place.dead }, (_, k) => FIRST_DEAD + k)];

/** Lays a place out: { world, rooms, stands, x, y }, its world's corner being at (x, y) in the land, `stands` all in it that is no matter, and the posts people have there. Everything in it has the number it keeps for good. */
export function layPlace(place) {
  const { world, rooms } = place.kind === 'town' ? townOf(place) : countryOf(place), base = (place.n + 1) * EACH;
  if (place.ruin) ruin(world, place.seed, place.ruin);
  stock(world, new Rng(hash(place.seed, 'stock')), place.risk);
  const shops = (place.who?.trades ?? []).map((trade, k) => counter(world, rooms, new Rng(hash(place.seed, 'shop', k)), trade, numberOf(place.n, k)));
  for (const list of [world.doors, world.lamps, world.things, [...world.items.list.values()]]) for (const o of list) o.id += base;
  // A town is seldom as big as its plot, and stands in the middle of it.
  const off = (size, own) => Math.round(((size - own) / 2) * BRICKS) / BRICKS;
  const rng = new Rng(hash(place.seed, 'posts')), open = rng.shuffle(rooms.flatMap((r) => r.open)), who = crowd(place);
  // The dead are where it went worst.
  if (place.ruin) { const harm = harmOf(place.seed); open.sort((a, b) => (harm(b) > WORST) - (harm(a) > WORST)); }
  const posts = [...shops, ...open.slice(shops.length, who.length)];
  const at = { x: place.x + off(place.w, world.w), y: place.y + off(place.h, world.h) };
  return { world, rooms, stands: standing(world, at, posts.map((q, k) => ({ x: q.x, y: q.y, n: place.n, k: who[k] }))), ...at };
}

/** From how much harm on the dead gather. */
const WORST = 0.5;
/** How much room a counter needs about it (m), and how far behind its middle whoever keeps it stands. */
const ROOM = [1.4, 1.2], BEHIND = 0.75;

/** Sets a trader's counter up in the market hall, or wherever there is room. Returns where its keeper stands. */
function counter(world, rooms, rng, trade, keeper) {
  const { nav, doors, vox } = world, spots = [...rooms].sort((a, b) => (b.name === 'market') - (a.name === 'market')).flatMap((r) => rng.shuffle(r.open).sort((a, b) => b.inside - a.inside));
  const clear = ({ x, y }) => {
    for (let b = -ROOM[1]; b <= ROOM[1]; b += 0.12) for (let a = -ROOM[0]; a <= ROOM[0]; a += 0.12) if (nav.fineAt(x + a, y + b) !== 0) return false;
    return doors.every((d) => Math.hypot(d.x - x, d.y - y) > 2.2) && world.stores.every((s) => !s.trade || Math.hypot(s.place.x - x, s.place.y - y) > 3.5);
  };
  const { x, y } = spots.find(clear) ?? spots[0], shop = world.items.make('container.counter', { trade, keeper, owes: null, owed: 0, due: 0 });
  vox.box(x - 0.9, y - 0.25, 0, x + 0.9, y + 0.25, 0.9, MAT.wood);
  put(shop, { at: 'fixture', x, y });
  world.stores.push(shop);
  supply(world, rng, shop, true);
  return { x, y: y + BEHIND };
}

/** How many trees a tile of the thickest wood has, and the thinnest (m: how far off a way things stand). */
const TREES = [1, 19], OFF = 1;

/** What grows and lies about by itself, clear of places, roads and water. */
function wild(L, rng, tile, land, { places, ways, streams }) {
  const lie = land.lie, at = (x, y) => Math.floor((tile.y + y) / SQUARE) * lie.cols + Math.floor((tile.x + x) / SQUARE);
  for (const [name, most, room] of [['tree', TREES[1], 2.5], ['hay_bale', 1, 1.4], ['wreck', 0.4, 2.8]]) {
    for (let k = Math.floor(most + rng.next()); k > 0; k--) {
      const x = rng.range(room, TILE - room), y = rng.range(room, TILE - room), i = at(x, y), wood = Math.max(0, lie.wood[i] - 0.5) * 2;
      // Woods are thick in the middle and thin out. Hay is made in the open, where it is dry.
      if (!rng.chance(name === 'tree' ? Math.max(TREES[0] / TREES[1], wood ** 1.3) : name === 'hay_bale' ? (wood === 0 && lie.damp[i] < 0.7 ? 1 : 0) : 1)) continue;
      const q = { x: tile.x + x - room, y: tile.y + y - room, w: room * 2, h: room * 2 };
      if (places.some((p) => q.x < p.x + p.w && q.x + q.w > p.x && q.y < p.y + p.h && q.y + q.h > p.y) || [...ways, ...streams].some((s) => passes(q, s.line, s.wide / 2 + OFF))) continue;
      scatter(L, rng, [x - room, y - room, x + room, y + room], name, 1, 0.3);
    }
  }
}

/** Lays a line on the ground of a tile as wide as it is. `as` says what a cell becomes, by what it was. */
function stroke(w, tile, { line, wide }, as) {
  const r = wide / 2, to = (v, lo) => Math.max(0, Math.min(TILE * CELLS, Math.round((v - lo) * CELLS)));
  for (let k = 1; k < line.length; k++) {
    const p = line[k - 1], q = line[k], dx = q.x - p.x, dy = q.y - p.y, l = dx * dx + dy * dy || 1;
    for (let b = to(Math.min(p.y, q.y) - r, tile.y); b < to(Math.max(p.y, q.y) + r, tile.y); b++) for (let a = to(Math.min(p.x, q.x) - r, tile.x); a < to(Math.max(p.x, q.x) + r, tile.x); a++) {
      const x = tile.x + (a + 0.5) / CELLS - p.x, y = tile.y + (b + 0.5) / CELLS - p.y, t = Math.max(0, Math.min(1, (x * dx + y * dy) / l));
      if ((x - dx * t) ** 2 + (y - dy * t) ** 2 <= r * r) { const i = a + w.gw * b; w.ground[i] = as(w.ground[i]); }
    }
  }
}

/** Where the land ends it is banked up, too high to climb. */
function banks(L, { w, h }, { x, y }) {
  for (const [at, r] of [[x === 0, [0, 0, 1, TILE]], [y === 0, [0, 0, TILE, 1]], [x + TILE === w, [TILE - 1, 0, TILE, TILE]], [y + TILE === h, [0, TILE - 1, TILE, TILE]]]) {
    if (!at) continue;
    L.box(r[0], r[1], 0, r[2], r[3], 1.9, 'earth');
    L.box(r[0], r[1], 1.9, r[2], r[3], 2.4, 'leaves');
  }
}

/** Copies what of a laid place lies in a tile into it. */
function set(w, tile, { world: from, x, y }) {
  const a0 = Math.max(0, (tile.x - x) * BRICKS), b0 = Math.max(0, (tile.y - y) * BRICKS), v = from.vox, to = w.vox;
  const a1 = Math.min(v.bx, (tile.x + TILE - x) * BRICKS), b1 = Math.min(v.by, (tile.y + TILE - y) * BRICKS), dx = (x - tile.x) * BRICKS, dy = (y - tile.y) * BRICKS;
  for (let z = 0; z < v.bz; z++) for (let b = b0; b < b1; b++) for (let a = a0; a < a1; a++) {
    const slot = v.index[v.brickAt(a, b, z)];
    to.brick(to.brickAt(a + dx, b + dy, z), slot, slot > 0 ? v.store.subarray(slot * 512, slot * 512 + 512) : null);
  }
  const cells = CELLS / BRICKS;
  for (let b = b0 * cells; b < b1 * cells; b++) for (let a = a0 * cells; a < a1 * cells; a++) {
    const o = a + dx * cells + w.gw * (b + dy * cells), i = a + from.gw * b;
    w.ground[o] = from.ground[i];
    w.roof[o] = from.roof[i];
  }
}

/** What stands in a world and is no matter, moved by (x, y) to where it is in the land. Things in others go with those. */
function standing({ items, doors, lamps, things, fuel, stores }, { x, y }, posts = []) {
  const to = (q) => ({ ...q, x: q.x + x, y: q.y + y }), lying = items.where((p) => p.at === 'fixture' || p.at === 'floor');
  for (const i of lying) i.place = to(i.place);
  return {
    doors: doors.map(to), lamps: lamps.map(to), fuel: [...fuel.values()].map(to), posts: posts.map(to), stores, items: lying.map((i) => [i, ...items.ownedBy(i)]),
    things: things.map((t) => ({ ...t, x0: t.x0 + x * RES, x1: t.x1 + x * RES, y0: t.y0 + y * RES, y1: t.y1 + y * RES })),
  };
}

/**
 * One tile as laid, before anybody has been there: { vox, ground, roof }, with
 * the bricks as `strips.js` packs them, and `extras`, lists of what stands in it.
 * `laid(n)` gives place n as `layPlace` made it.
 */
export function layTile(land, tile, laid) {
  const w = new World({ w: TILE, h: TILE, seed: hash(land.seed, tile.x, tile.y) }), L = new Lay(TILE, TILE), rng = new Rng(hash(land.seed, 'wild', tile.x, tile.y)), here = within(land, tile);
  L.world = w;
  // Water between its banks, then the ways over it, which are bridges where they cross.
  for (const s of here.streams) stroke(w, tile, { ...s, wide: s.wide + BANK }, () => GROUND.mud);
  for (const s of here.streams) stroke(w, tile, s, () => GROUND.water);
  for (const s of here.deeps) stroke(w, tile, s, () => GROUND.deep);
  for (const s of [...here.ways].sort((a, b) => a.wide - b.wide)) stroke(w, tile, s, (was) => ([GROUND.water, GROUND.deep, GROUND.concrete].includes(was) ? GROUND.concrete : GROUND[s.ground]));
  wild(L, rng, tile, land, here);
  banks(L, land, tile);
  const base = (land.places.length + 1 + tile.x / TILE + (land.w / TILE) * (tile.y / TILE)) * EACH;
  // Some of what lies about in the fields opens as well.
  stock(w, rng);
  for (const o of [...w.things, ...w.items.list.values()]) o.id += base;
  const places = here.places.map((p) => laid(p.n)), all = [standing(w, tile), ...places.map((p) => p.stands)];
  for (const p of places) set(w, tile, p);
  const of = (k, at = (q) => q) => all.flatMap((l) => l[k].filter((o) => { const q = at(o); return q.x >= tile.x && q.x < tile.x + TILE && q.y >= tile.y && q.y < tile.y + TILE; }));
  return {
    ...packed(w, { x: 0, y: 0, w: TILE, h: TILE }),
    extras: { doors: of('doors'), lamps: of('lamps'), things: of('things', middle), stains: [], fuel: of('fuel'), items: of('items', ([i]) => i.place).flat(), stores: of('stores', (s) => s.place), posts: of('posts') },
  };
}
