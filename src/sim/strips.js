// Land comes in tiles of 32 metres. One row of bricks is two rows of floor.
// A tile's index is pairs (count, code), x first, then y, then z. Positive
// codes number 512-byte patterns from one. Floor and roof are plain bytes.

import { thingById } from './things.js';
import { letGo } from './grip.js';
import { TILE } from './voxels.js';

const SIDE = TILE * 4, AREA = SIDE * SIDE, ROWS = 16;
/** Layers kept or rows widened per step, independent of machine speed. */
const LAYERS = 5, WIDE = 48;

function tiles(x, y, right, top) {
  const out = [];
  for (let b = y; b < top; b += TILE) for (let a = x; a < right; a += TILE) out.push({ x: a, y: b, w: TILE, h: TILE });
  return out;
}

/** Copy rows between a tile and the ring. Tile boundaries never cross a wrap. */
function surface(world, tile, x, y, rows, into) {
  for (const name of ['ground', 'roof']) {
    const a = world[name], b = tile[name];
    for (let j = 0; j < rows * 2; j++) {
      const i = world.vox.fineAt(x * 2, y * 2 + j), k = j * SIDE * 2;
      if (into) a.set(b.subarray(k, k + SIDE * 2), i);
      else b.set(a.subarray(i, i + SIDE * 2), k);
    }
  }
}

/** Numbers the patterns given it from one, and those that are alike the same:
 * the same few bricks recur all along a wall. The hash only narrows the
 * search; every word is compared, cracks included. */
function numbering({ store }) {
  const words = new Uint32Array(store.buffer, store.byteOffset, store.byteLength / 4), known = new Map(), table = new Map(), first = [];
  const number = (slot) => {
    const start = slot * 128;
    let key = 0;
    for (let i = 0; i < 128; i++) key = Math.imul(key ^ words[start + i], 16777619);
    for (; table.has(key); key++) {
      const code = table.get(key), other = first[code - 1];
      let i = 0;
      while (i < 128 && words[start + i] === words[other + i]) i++;
      if (i === 128) return code;
    }
    table.set(key, first.push(start));
    return first.length;
  };
  return {
    of(slot) {
      if (!known.has(slot)) known.set(slot, number(slot));
      return known.get(slot);
    },
    patterns() {
      const out = new Uint32Array(first.length * 128);
      first.forEach((start, i) => out.set(words.subarray(start, start + 128), i * 128));
      return out;
    },
  };
}

/** Read the outgoing tile before reusing any of its slots. */
function* keep(world, rect) {
  const { vox: v } = world, x = rect.x * 4, y = rect.y * 4;
  const tile = { ground: new Uint8Array(AREA * 4), roof: new Uint8Array(AREA * 4) };
  surface(world, tile, x, y, SIDE, false);
  const runs = [], codes = numbering(v);
  for (let z = 0; z < v.bz; z++) {
    for (let j = 0; j < SIDE; j++) {
      const at = v.brickAt(x, y + j, z);
      for (let k = at; k < at + SIDE; k++) {
        const slot = v.index[k], code = slot > 0 ? codes.of(slot) : slot;
        if (code === runs[runs.length - 1]) runs[runs.length - 2]++;
        else runs.push(1, code);
      }
    }
    if ((z + 1) % LAYERS === 0) yield;
  }
  tile.vox = { index: Int32Array.from(runs), store: codes.patterns() };
  return tile;
}

/** Snapshot an active tile without retiring it. */
export function tile(world, rect) {
  const { x, y, w, h } = rect;
  if (x % TILE || y % TILE || w !== TILE || h !== TILE || x < world.x || y < world.y || x + w > world.right || y + h > world.top) throw new RangeError('Not an active tile');
  const parts = keep(world, rect);
  let result;
  do result = parts.next(); while (!result.done);
  return result.value;
}

/** Read one short box at a time with a run cursor for each height. */
function* boxes(rect, tile, height) {
  const { index: runs, store } = tile.vox;
  const ends = [], cursors = [];
  let end = 0, i = 0;
  for (let z = 0; z < height; z++) {
    while (end <= z * AREA) {
      if (!(runs[i] > 0)) throw new RangeError('Short tile');
      end += runs[i]; i += 2;
    }
    ends.push(end); cursors.push(i);
  }
  const bytes = new Uint8Array(store.buffer, store.byteOffset, store.byteLength);
  for (let row = 0; row < SIDE; row += ROWS) {
    const index = new Int32Array(SIDE * ROWS * height), codes = new Map();
    for (let z = 0; z < height; z++) {
      const start = z * AREA + row * SIDE, last = start + ROWS * SIDE;
      for (let a = start; a < last;) {
        if (a === ends[z]) {
          const n = runs[cursors[z]];
          if (!(n > 0)) throw new RangeError('Short tile');
          ends[z] += n; cursors[z] += 2;
        }
        let code = runs[cursors[z] - 1];
        if (code > 0) {
          if (!codes.has(code)) codes.set(code, codes.size + 1);
          code = codes.get(code);
        }
        const b = Math.min(ends[z], last), at = z * SIDE * ROWS + a - start;
        index.fill(code, at, at + b - a);
        a = b;
      }
    }
    const cells = new Uint8Array(codes.size * 512);
    for (const [code, n] of codes) cells.set(bytes.subarray((code - 1) * 512, code * 512), (n - 1) * 512);
    const rows = (a) => a.slice(row * SIDE * 4, (row + ROWS) * SIDE * 4);
    yield { x: rect.x * 4, y: rect.y * 4 + row, index, cells, ground: rows(tile.ground), roof: rows(tile.roof) };
  }
}

function install(world, box) {
  const v = world.vox, { x, y, index, cells } = box;
  surface(world, box, x, y, ROWS, true);
  const slots = [], patterns = new Int32Array(cells.length / 512 + 1);
  let i = 0;
  for (let z = 0; z < v.bz; z++) for (let j = 0; j < ROWS; j++) {
    const at = v.brickAt(x, y + j, z);
    for (let k = at; k < at + SIDE; k++) {
      const code = index[i++];
      if (v.index[k] > 0) v.release(v.index[k]);
      if (code <= 0) v.index[k] = code;
      else {
        if (!patterns[code]) patterns[code] = v.pattern(cells.subarray((code - 1) * 512, code * 512), slots);
        const slot = patterns[code];
        v.shared.get(slot).count++;
        v.index[k] = slot;
      }
    }
  }
  if (!world.nav) return;
  world.paint?.push({ x, y, w: SIDE, h: ROWS, slots });
  for (let j = 0; j < ROWS; j++) for (let k = 0; k < SIDE; k++) world.nav.column(v.brickAt(x + k, y + j, 0));
}

export function load(world, source) {
  const { x, y, right, top, vox } = world;
  if ([x, y, right, top].some((n) => n % TILE)) throw new RangeError('Moving grounds need whole tiles');
  const rects = tiles(x, y, right, top), data = rects.map((r) => source.read(r));
  if (data.includes(null)) return false;
  world.source = source;
  vox.partial = true;
  vox.tiles = new Set();
  rects.forEach((r, i) => {
    for (const box of boxes(r, data[i], vox.bz)) install(world, box);
  });
  for (const r of rects) source.enter?.(r);
  return true;
}

/** A last-minute hole in the retained edge can open the first row coming
 * in. On closing, only the retained row is still within bounds. */
function seam(world, [x, y, right, top], [a, b, c, d]) {
  const { nav } = world;
  if (x !== a || right !== c) {
    const u = x !== a ? Math.max(x, a) * 4 : Math.min(right, c) * 4 - 1;
    const next = u + (x !== a ? -1 : 1);
    for (let j = y * 4; j < top * 4; j++) {
      nav.widen(u, j);
      if (!nav.outside(next, j)) nav.widen(next, j);
    }
  } else {
    const v = y !== b ? Math.max(y, b) * 4 : Math.min(top, d) * 4 - 1;
    const next = v + (y !== b ? -1 : 1);
    for (let i = x * 4; i < right * 4; i++) {
      nav.widen(i, v);
      if (!nav.outside(i, next)) nav.widen(i, next);
    }
  }
  nav.version++;
}

/** The worker and the page apply the same ordered changes. Only while reading
 * new columns do we look ahead into the still closed strip. */
export function apply(world, change) {
  const before = [world.x, world.y, world.right, world.top];
  world.vox.bounds(...change.bounds);
  if (change.box) install(world, change.box);
  else if (change.row) {
    const { x, y, h } = change.row;
    for (let j = y; j < y + h; j++) for (let i = x; i < x + SIDE; i++) world.nav.widen(i, j);
  } else {
    seam(world, before, change.bounds);
    world.sightVersion++;
    return;
  }
  world.vox.bounds(...before);
}

function clear(world, [x, y, right, top]) {
  const outside = (a, b) => a < x || b < y || a >= right || b >= top;
  for (const list of [world.people, world.rounds, world.pieces, world.thrown]) {
    if (list.some((p) => p.state !== 'dead' && outside(p.x, p.y))) return false;
  }
  return !world.falling.some((piece) => piece.some(([a, b]) => outside(a / 32, b / 32)));
}

function retire(world) {
  const { vox: v } = world;
  for (const p of world.people) if (p.grip?.thing !== undefined && !thingById(world, p.grip.thing)) letGo(world, p);
  for (const d of world.doors) if (d.behind != null && !thingById(world, d.behind)) {
    d.behind = null;
    d.held = 0;
  }
  for (const [keys, scale] of [[world.strain, 32], [world.glass, 2]]) for (const key of keys.keys()) {
    const [x, y] = key.split(',');
    if (!v.contains(x / scale, y / scale)) keys.delete(key);
  }
  const here = (i) => v.contains(v.brickX(i) / 4, v.brickY(i) / 4);
  const q = world.asking;
  if (q) {
    for (const i of q.bricks) world.loosened.add(i);
    for (const i of q.parts.keys()) world.loosened.add(i);
    world.asking = null;
  }
  for (const set of [world.loosened, v.columns, v.dirty]) for (const i of set) if (!here(i)) set.delete(i);
  for (const wave of world.waves) if (wave.todo) wave.todo = wave.todo.filter(here);
}

/** Beginning 16 m off centre leaves 112 m to the closed edges of a 256 m
 * ground. With tiles ready the runner covers 11.4 m in 114 steps. Two
 * consecutive slides on a diagonal still leave 95 m on the second axis. */
export function slide(world, dx, dy) {
  if (!world.source || world.moving || !((Math.abs(dx) === TILE && dy === 0) || (Math.abs(dy) === TILE && dx === 0))) return false;
  if ((dx && world.w <= TILE) || (dy && world.h <= TILE)) return false;
  const { x, y, right, top } = world;
  const bounds = [x + dx, y + dy, right + dx, top + dy];
  const overlap = [x + Math.max(dx, 0), y + Math.max(dy, 0), right + Math.min(dx, 0), top + Math.min(dy, 0)];
  if (!clear(world, overlap)) return false;
  const strip = (a, b) => dx ? tiles(a, y, a + TILE, top) : tiles(x, b, right, b + TILE);
  const leaving = strip(dx > 0 ? x : right - TILE, dy > 0 ? y : top - TILE);
  const coming = strip(dx > 0 ? right : x - TILE, dy > 0 ? top : y - TILE);
  world.moving = move(world, overlap, bounds, leaving, coming);
  return true;
}

function* move(world, overlap, bounds, leaving, coming) {
  // Ask for all tiles together, even if the first one isn't ready yet.
  const data = coming.map((r) => world.source.read(r));
  while (data.includes(null)) {
    yield;
    coming.forEach((r, i) => { data[i] ??= world.source.read(r); });
  }
  while (!clear(world, overlap)) yield;
  const send = (change) => {
    apply(world, change);
    world.changes?.push(change);
  };
  for (const r of leaving) world.source.leave?.(r);
  send({ bounds: overlap });
  retire(world);
  yield;
  for (let i = 0; i < coming.length; i++) {
    const r = leaving[i], old = yield* keep(world, r);
    world.source.write(r, old, world.touched(r));
    world.vox.tiles.delete(world.vox.tileAt(r.x * 4, r.y * 4));
    for (const box of boxes(coming[i], data[i], world.vox.bz)) {
      send({ bounds, box });
      yield;
    }
  }
  // Widen only once all four neighbours have been read.
  for (const r of coming) for (let j = 0; j < SIDE; j += WIDE) {
    send({ bounds, row: { x: r.x * 4, y: r.y * 4 + j, h: Math.min(WIDE, SIDE - j) } });
    yield;
  }
  send({ bounds });
  for (const r of coming) world.source.enter?.(r);
}
