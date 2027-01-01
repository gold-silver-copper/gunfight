// The whole land on paper, before any of it is laid: how it lies, where towns
// grew up on it, the roads that go between them by the easiest way, and what
// stands in the country, each where such a thing belongs.

import { apart } from '../core/math.js';
import { Rng, hash } from '../core/rng.js';
import { THEMES } from '../data/themes.js';
import { LIVES } from '../map/district.js';
import { Heap } from '../sim/nav.js';
import { CELL, relief, rounded, spread } from './relief.js';
import { RUINS } from './ruin.js';

/** Ground comes and goes by squares of so many metres. */
export const TILE = 32;
/** How big a land is (m). */
const WIDE = TILE * 54, HIGH = TILE * 45;
/** What people lived in: how many of each, how big the plot is and how near to another it may be (m). The city is towns grown together. */
const SETTLED = [['town', 6, 144, 90], ['village', 8, 104, 50], ['hamlet', 13, 82, 34]], QUARTERS = [[152, 0], [0, 152], [-152, 0], [0, -152]], CITY = 3;
/** What the quarters of the city are called after its name. */
const PARTS = ['', 'End', 'Gate'];
const NAMES = ['Ford', 'Mill', 'Heath', 'Quay', 'Vale', 'Ridge', 'Marsh', 'Combe', 'Holt', 'Thorpe', 'Stoke', 'Barrow', 'Wick', 'Fell', 'Garth', 'Leigh', 'Dale', 'Holme', 'Shaw', 'Beck', 'Firth', 'Tarn', 'Croft', 'Down', 'Hythe', 'Brook', 'Cross', 'Moor', 'Stead', 'Weir'];
/** Places stand on a grid this fine (m), a brick, and so are set into the land without cutting one. */
const BRICK = 0.25;
const snap = (v) => Math.round(v / BRICK) * BRICK;
/** From what width on a stream is too deep to wade (m), how much at each bank is shallow, and how often there is a ford, and how long. */
const DEEP = 4.6, SHALLOW = 0.8, FORDS = 105, FORD = 9;
/** How near a road or a stream anything may stand, and how near each other (m). */
const VERGE = 2, APART = 5, EDGE = 8;
/** The ways there are, by how many go by them: a main road, a by-road, and a track to a door. */
const MAIN = { wide: 7, ground: 'asphalt' }, BY = { wide: 4.5, ground: 'gravel' }, TRACK = { wide: 2.6, ground: 'mud' };
/** What share of the roads, those most gone by, are main roads. */
const BUSY = 0.35;
const TRIES = 3200;
/** How near a road (squares) most things stand, and what share of the rest is left. */
const NEAR_ROAD = 7, WILDS = 0.16;
/** How many of the roads are watched, and how far before a bridge (m). */
const WATCHED = 20, BEFORE = 12;
/** What has a track to it, and how long at most (m). */
const TRACKS = new Set(['farmhouse', 'quarry', 'works', 'railyard', 'camp', 'ruin']), TRACK_MOST = 130;

/**
 * What may stand in the country, and how likely at a spot, by shares from 0 to
 * 1 of how high, damp, wooded and steep it is, and how far a road and a town
 * are (squares).
 */
const COUNTRY = {
  woods: (q) => 5 * Math.max(0, q.wood - 0.5),
  marsh: (q) => (q.damp > 0.84 ? 9 : 0),
  quarry: (q) => (q.high > 0.72 ? 1.2 + 5 * Math.max(0, q.steep - 0.6) : 0),
  open: (q) => (q.wood < 0.6 && q.damp < 0.85 ? 0.8 * (1.1 - q.steep) : 0),
  farmhouse: (q) => (q.wood < 0.72 && q.damp < 0.84 ? (q.road < 9 ? 3.4 : 0.5) * (1.1 - q.steep) : 0.05),
  works: (q) => (q.town < 9 ? 1.3 : 0.02),
  railyard: (q) => (q.town < 11 && q.road < 8 ? 1.8 : 0),
  ruin: (q) => 0.3 + 0.7 * q.high,
  camp: (q) => (q.road > 12 ? 0.45 : 0.03),
  // What is worth a long walk.
  shelter: (q) => (q.road > 14 ? 0.16 : 0),
  compound: (q) => (q.road > 11 ? 0.08 : 0),
};

const meets = (a, b, by = 0) => a.x < b.x + b.w + by && a.x + a.w > b.x - by && a.y < b.y + b.h + by && a.y + a.h > b.y - by;
export const middle = (r) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });
const lengthOf = (line) => line.slice(1).reduce((s, q, k) => s + apart(line[k], q), 0);

/** Whether a line comes within `by` metres of a rectangle, or near enough. */
export function passes({ x, y, w, h }, line, by = 0) {
  const x0 = x - by, y0 = y - by, x1 = x + w + by, y1 = y + h + by;
  for (let k = 1; k < line.length; k++) {
    const p = line[k - 1], q = line[k];
    if (Math.max(p.x, q.x) < x0 || Math.min(p.x, q.x) > x1 || Math.max(p.y, q.y) < y0 || Math.min(p.y, q.y) > y1) continue;
    let from = 0, to = 1;
    for (const [a, d, lo, hi] of [[p.x, q.x - p.x, x0, x1], [p.y, q.y - p.y, y0, y1]]) {
      if (Math.abs(d) < 1e-9) continue;
      const s = (lo - a) / d, t = (hi - a) / d;
      from = Math.max(from, Math.min(s, t));
      to = Math.min(to, Math.max(s, t));
    }
    if (from <= to) return true;
  }
  return false;
}

/** The squares a rectangle lies on. */
function squares({ cols, rows }, r, by = 0) {
  const out = [], to = (v, most) => Math.max(0, Math.min(most - 1, Math.floor(v / CELL)));
  for (let y = to(r.y - by, rows); y <= to(r.y + r.h + by, rows); y++) for (let x = to(r.x - by, cols); x <= to(r.x + r.w + by, cols); x++) out.push(y * cols + x);
  return out;
}

/** The mean of some values over any rectangle, at once. */
function sums(values, { cols, rows }) {
  const all = new Float64Array((cols + 1) * (rows + 1)), to = (v, most) => Math.max(0, Math.min(most, v));
  for (let y = 0; y < rows; y++) for (let x = 0, row = 0; x < cols; x++) { row += values[y * cols + x]; all[(y + 1) * (cols + 1) + x + 1] = all[y * (cols + 1) + x + 1] + row; }
  return ({ x, y, w, h }) => {
    const a = to(Math.floor(x / CELL), cols), b = to(Math.floor(y / CELL), rows) * (cols + 1), c = to(Math.ceil((x + w) / CELL), cols), d = to(Math.ceil((y + h) / CELL), rows) * (cols + 1);
    return (all[d + c] - all[b + c] - all[d + a] + all[b + a]) / Math.max(1, (c - a) * ((d - b) / (cols + 1)));
  };
}

/** Where people settled: on level ground out of the wet, not far from water. The first are the quarters of the city. */
function sites(rng, lie, w, h) {
  const out = [], step = CELL * 2, far = sums(spread(lie.wet, lie.cols, 20), lie), steep = sums(lie.steep, lie), damp = sums(lie.damp, lie), wet = sums(lie.wet, lie);
  const dry = (r) => r.x > EDGE && r.y > EDGE && r.x + r.w < w - EDGE && r.y + r.h < h - EDGE && !lie.streams.some((s) => passes(r, s.line, s.wide / 2 + VERGE));
  for (const [size, many, plot, between] of SETTLED) {
    const fair = [];
    for (let y = EDGE; y + plot < h - EDGE; y += step) for (let x = EDGE; x + plot < w - EDGE; x += step) {
      const r = { x, y, w: plot, h: plot };
      if (wet(r) === 0) fair.push({ ...r, good: 1 - steep(r) - 0.5 * damp(r) - 0.03 * far(r) + 0.5 * rng.next() });
    }
    fair.sort((a, b) => b.good - a.good);
    if (out.length === 0) {
      const city = fair.find((r) => dry(r) && QUARTERS.filter(([x, y]) => dry({ ...r, x: r.x + x, y: r.y + y })).length >= CITY - 1) ?? fair.find(dry);
      out.push(...[[0, 0], ...QUARTERS].map(([x, y]) => ({ x: city.x + x, y: city.y + y, w: plot, h: plot, size })).filter(dry).slice(0, CITY).map((q, part) => ({ ...q, part })));
    }
    for (let n = 0, k = 0; n < many && k < fair.length; k++) {
      const { good, ...r } = fair[k];
      if (out.some((q) => meets(r, q, between)) || !dry(r)) continue;
      out.push({ ...r, size });
      n++;
    }
  }
  return out;
}

/** Which towns have a road between them: all are joined, and where the way round is long there is another. */
function pairs(towns) {
  const all = [], joined = towns.map((_, n) => n), out = [], root = (n) => { while (joined[n] !== n) n = joined[n]; return n; };
  for (const a of towns) for (const b of towns) if (a.n < b.n) all.push({ a: a.n, b: b.n, far: apart(middle(a), middle(b)) });
  all.sort((p, q) => p.far - q.far);
  const round = (a, b) => {
    const far = new Map([[a, 0]]), todo = [a];
    for (const n of todo) for (const p of out) {
      const to = p.a === n ? p.b : p.b === n ? p.a : null;
      if (to !== null && !(far.get(to) <= far.get(n) + p.far)) { far.set(to, far.get(n) + p.far); todo.push(to); }
    }
    return far.get(b) ?? Infinity;
  };
  for (const p of all) if (root(p.a) !== root(p.b)) { joined[root(p.a)] = root(p.b); out.push(p); }
  for (const p of all) if (p.far < 480 && round(p.a, p.b) > 1.8 * p.far) out.push(p);
  // Whoever goes from any town to any other goes by the main roads.
  for (const p of out) p.by = 0;
  for (const a of towns) {
    const far = new Map([[a.n, 0]]), came = new Map(), todo = [a.n];
    for (const n of todo) for (const p of out) {
      const to = p.a === n ? p.b : p.b === n ? p.a : null;
      if (to !== null && !(far.get(to) <= far.get(n) + p.far)) { far.set(to, far.get(n) + p.far); came.set(to, [n, p]); todo.push(to); }
    }
    for (const b of towns) for (let q = came.get(b.n); q; q = came.get(q[0])) q[1].by++;
  }
  const least = out.map((p) => p.by).sort((p, q) => q - p)[Math.floor(out.length * BUSY)];
  return out.map((p) => ({ ...p, main: p.by > least }));
}

/** The cheapest way over squares from one to another, as a list of them. */
function cheapest(cost, cols, from, to, least) {
  const far = new Float32Array(cost.length).fill(Infinity), back = new Int32Array(cost.length).fill(-1), open = new Heap(), tx = to % cols, ty = Math.floor(to / cols);
  const left = (i) => least * Math.hypot((i % cols) - tx, Math.floor(i / cols) - ty);
  far[from] = 0;
  open.push(from, left(from));
  while (open.size > 0) {
    const i = open.pop();
    if (i === to) break;
    const x = i % cols;
    for (const [dx, dy, l] of [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.414], [1, -1, 1.414], [-1, 1, 1.414], [-1, -1, 1.414]]) {
      const j = i + dx + dy * cols;
      if (x + dx < 0 || x + dx >= cols || j < 0 || j >= cost.length) continue;
      const d = far[i] + l * cost[j];
      if (d < far[j]) { far[j] = d; back[j] = i; open.push(j, d + left(j)); }
    }
  }
  const out = [];
  for (let i = to; i >= 0; i = back[i]) out.push(i);
  return out.reverse();
}

/**
 * Roads by the easiest way, over others where there are any. Returns { roads,
 * ways }: each road whole, { a, b, line, metres } from the middle of one town
 * to that of the other, and every stretch once as it is laid, { line, wide, ground }.
 */
function roadsOf(lie, towns) {
  const { cols, rows } = lie, cost = Float32Array.from(lie.steep, (s, i) => 1 + 5 * s ** 3 + (lie.wet[i] ? 14 : 0) + 2 * Math.max(0, lie.damp[i] - 0.85)), LEAST = 0.35;
  cost.forEach((_, i) => { const x = i % cols, y = Math.floor(i / cols); if (x < 2 || y < 2 || x > cols - 3 || y > rows - 3) cost[i] = 1e6; });
  const own = towns.map((t) => squares(lie, t, 4)), at = (q) => Math.floor(q.y / CELL) * cols + Math.floor(q.x / CELL), heart = towns.map((t) => at(middle(t)));
  for (const list of own) for (const i of list) cost[i] = 1e6;
  const routes = pairs(towns).map(({ a, b, main }) => {
    for (const n of [a, b]) for (const i of own[n]) cost[i] = 1;
    const way = cheapest(cost, cols, heart[a], heart[b], LEAST);
    for (const n of [a, b]) for (const i of own[n]) cost[i] = 1e6;
    for (const i of way) if (cost[i] < 1e6) cost[i] = LEAST;
    return { a, b, main, way };
  });
  // Where ways part is a crossing. Between two of them every road by there is the same one.
  const next = new Map(), link = (i, j) => { if (!next.has(i)) next.set(i, new Set()); next.get(i).add(j); };
  for (const { way } of routes) for (let k = 1; k < way.length; k++) { link(way[k - 1], way[k]); link(way[k], way[k - 1]); }
  const ends = new Set([...heart, ...[...next].filter(([, to]) => to.size !== 2).map(([i]) => i)]), laid = new Map();
  const point = (i) => { const n = heart.indexOf(i); return n >= 0 ? middle(towns[n]) : { x: ((i % cols) + 0.5) * CELL, y: (Math.floor(i / cols) + 0.5) * CELL }; };
  const roads = routes.map(({ a, b, main, way }) => {
    const line = [];
    for (let from = 0, k = 1; k < way.length; k++) {
      if (!ends.has(way[k])) continue;
      const part = way.slice(from, k + 1), turned = part[0] > part.at(-1) || (part[0] === part.at(-1) && part[1] > part.at(-2)), key = (turned ? [...part].reverse() : part).join();
      if (!laid.has(key)) laid.set(key, { line: rounded(straight((turned ? [...part].reverse() : part).map(point), 5)), main: false });
      const l = laid.get(key);
      l.main ||= main;
      line.push(...(turned ? [...l.line].reverse() : l.line).slice(line.length > 0 ? 1 : 0));
      from = k;
    }
    return { a, b, line, metres: lengthOf(line) };
  });
  return { roads, ways: [...laid.values()].map(({ line, main: big }) => ({ line, ...(big ? MAIN : BY) })) };
}

/** Leaves out of a line what is nearer than `by` to the straight way past it. */
function straight(line, by) {
  const p = line[0], q = line.at(-1), l = apart(p, q);
  let most = by, at = 0;
  for (let k = 1; k < line.length - 1; k++) {
    const d = l < 1e-6 ? apart(line[k], p) : Math.abs((q.x - p.x) * (p.y - line[k].y) - (p.x - line[k].x) * (q.y - p.y)) / l;
    if (d > most) { most = d; at = k; }
  }
  return at === 0 ? [p, q] : [...straight(line.slice(0, at + 1), by).slice(0, -1), ...straight(line.slice(at), by)];
}

/** { w, h, lie, streams, deeps, places, roads, ways }: all in metres from the land's corner. The first places are the towns. */
export function planLand(seed) {
  const rng = new Rng(hash(seed, 'land')), w = WIDE, h = HIGH, lie = relief(seed, w, h), { streams, cols } = lie, places = [], names = rng.shuffle([...NAMES]), city = names[0];
  const add = (kind, r, more = {}) => places.push({ n: places.length, kind, x: snap(r.x), y: snap(r.y), w: snap(r.w), h: snap(r.h), seed: hash(seed, 'place', places.length), risk: lie.risk[Math.floor(middle(r).y / CELL) * cols + Math.floor(middle(r).x / CELL)], ...more });
  for (const { size, part, ...r } of sites(rng, lie, w, h)) {
    // Where the rock is they cut stone. The rest is as it happened.
    const high = lie.high[Math.floor(middle(r).y / CELL) * cols + Math.floor(middle(r).x / CELL)];
    add('town', r, { size, ...(part !== undefined && { part }), name: part ? `${city} ${PARTS[part]}` : names.shift(), lives: size === 'hamlet' ? 'farms' : high > 0.75 && rng.chance(0.6) ? 'stone' : rng.pick(LIVES) });
  }
  const towns = [...places], { roads, ways } = roadsOf(lie, towns), size = (kind) => { const [a, b] = THEMES[kind].size; return { w: rng.range(a[0], b[0]), h: rng.range(a[1], b[1]) }; };
  const inside = (r) => r.x > EDGE && r.y > EDGE && r.x + r.w < w - EDGE && r.y + r.h < h - EDGE, free = (r) => inside(r) && !places.some((p) => meets(r, p, APART)), dry = (r) => !streams.some((s) => passes(r, s.line, s.wide / 2 + VERGE));
  const fits = (r) => free(r) && dry(r) && !ways.some((l) => passes(r, l.line, l.wide / 2 + VERGE));
  // The best place to stop anyone is before a bridge. Other blocks stand anywhere on a main road.
  const spots = [];
  for (const { line } of ways) for (let d = 30, all = lengthOf(line); d < all - 30; d += 6) {
    const q = along(line, d), wet = lie.wet[Math.floor(q.y / CELL) * cols + Math.floor(q.x / CELL)];
    if (wet) for (const s of [-1, 1]) spots.push({ line, d: d + s * (20 + BEFORE), good: 1 + rng.next() });
    else if (rng.chance(0.1)) spots.push({ line, d, good: rng.next() });
  }
  let blocks = 0;
  for (const { line, d } of spots.sort((a, b) => b.good - a.good)) {
    if (blocks === WATCHED) break;
    const q = along(line, d), s = size('roadblock'), r = { x: q.x - s.w / 2, y: q.y - s.h / 2, ...s };
    if (free(r) && dry(r) && !places.some((p) => p.kind === 'roadblock' && apart(middle(p), q) < 150)) { add('roadblock', r); blocks++; }
  }
  const marks = (list, test) => { const out = new Uint8Array(lie.wet.length); for (const q of list) for (const i of test(q)) out[i] = 1; return spread(out, cols, 30); };
  const road = marks(ways.flatMap((s) => s.line.slice(1).flatMap((q, k) => { const p = s.line[k], n = Math.ceil(apart(p, q) / CELL); return Array.from({ length: n }, (_, m) => ({ x: p.x + ((q.x - p.x) * m) / n, y: p.y + ((q.y - p.y) * m) / n })); })), (q) => [Math.floor(q.y / CELL) * cols + Math.floor(q.x / CELL)]);
  const town = marks(towns, (t) => squares(lie, t));
  for (let k = 0; k < TRIES; k++) {
    const q = { x: rng.range(EDGE, w - EDGE), y: rng.range(EDGE, h - EDGE) }, i = Math.floor(q.y / CELL) * cols + Math.floor(q.x / CELL);
    // Far from any road there is less of anything.
    if (town[i] === 0 || !rng.chance(road[i] < NEAR_ROAD ? 1 : WILDS)) continue;
    const spot = { high: lie.high[i], damp: lie.damp[i], wood: lie.wood[i], steep: lie.steep[i], road: road[i], town: town[i] };
    const kind = rng.weighted(Object.entries(COUNTRY).map(([name, suits]) => [name, suits(spot)])), s = size(kind), r = { x: q.x - s.w / 2, y: q.y - s.h / 2, ...s };
    if (!fits(r)) continue;
    add(kind, r);
    // Round a farm are its fields, side by side.
    if (kind === 'farmhouse') for (const [dx, dy] of rng.shuffle([[1, 0], [-1, 0], [0, 1], [0, -1]])) {
      const f = size('open'), o = { x: r.x + r.w / 2 - f.w / 2 + dx * ((r.w + f.w) / 2 + APART + 0.5), y: r.y + r.h / 2 - f.h / 2 + dy * ((r.h + f.h) / 2 + APART + 0.5), ...f };
      if (fits(o)) add('open', o);
    }
  }
  for (const p of places) if (TRACKS.has(p.kind)) {
    const line = track(p, places, ways, streams);
    if (line) ways.push({ line, ...TRACK });
  }
  const land = { seed, w, h, lie, streams, deeps: streams.filter((s) => s.wide >= DEEP).flatMap(deepOf), places, roads, ways };
  people(land);
  land.start = start(land);
  return land;
}

/** The stretches of a stream between its fords, as far as they are deep. */
function deepOf({ line, wide }) {
  const all = lengthOf(line), out = [];
  for (let from = FORD * 2; from < all - FORD; from += FORDS) {
    const to = Math.min(from + FORDS - FORD, all - FORD), part = [along(line, from)];
    let d = 0;
    for (let k = 1; k < line.length; k++) { d += apart(line[k - 1], line[k]); if (d > from && d < to) part.push(line[k]); }
    out.push({ line: [...part, along(line, to)], wide: wide - SHALLOW * 2 });
  }
  return out;
}

/** A track from a place's edge to the nearest road, if one can go there straight. */
function track(p, places, ways, streams) {
  const c = middle(p);
  let best = null, far = TRACK_MOST;
  for (const s of ways) for (const q of s.line) { const d = apart(q, c); if (d < far) { far = d; best = q; } }
  if (!best || far < 20) return null;
  // Out by the side that looks that way.
  const dx = best.x - c.x, dy = best.y - c.y, t = Math.min(p.w / 2 / Math.max(1e-6, Math.abs(dx)), p.h / 2 / Math.max(1e-6, Math.abs(dy))), line = [{ x: c.x + dx * t, y: c.y + dy * t }, best];
  return t < 1 && !places.some((q) => q !== p && passes(q, line, TRACK.wide)) && !streams.some((s) => passes({ x: Math.min(c.x, best.x), y: Math.min(c.y, best.y), w: Math.abs(dx), h: Math.abs(dy) }, s.line)) ? line : null;
}

/** The point so far along a line. */
export function along(line, d) {
  for (let k = 1; k < line.length; k++) {
    const l = apart(line[k - 1], line[k]);
    if (d <= l && l > 0) { const t = Math.max(0, d) / l; return { x: line[k - 1].x + (line[k].x - line[k - 1].x) * t, y: line[k - 1].y + (line[k].y - line[k - 1].y) * t }; }
    d -= l;
  }
  return { ...line.at(-1) };
}

/** How many towns are safe and how many are strongholds, with how many in each. Friends are few. */
const SAFE = 2, SAFE_OF = [4, 6], STRONG = 3, STRONG_OF = [10, 16];
/** Who trades in each, as `trade.js` has them. */
const TRADES_IN = [['food', 'doctor'], ['arms', 'food']];
/** Who trades by themselves, where nobody has put them on a map: in what, in which trade, with how many about them, and how far from any other (m). */
const OUT = [['farmhouse', 'food'], ['farmhouse', 'doctor'], ['farmhouse', 'food'], ['shelter', 'arms'], ['shelter', 'doctor']], OUT_OF = [1, 2], OUT_APART = 260;
/** How likely some others are to be lived in, and by how many. */
const SQUATS = 0.25, SQUATS_OF = [2, 3], LONE = 0.08, LONE_OF = [1, 3], BLOCKS = 0.3, BLOCKS_OF = [2, 4];
/** How far from where anybody is one sets out, edge to edge (m). */
const ALONE = 60;
/** So many of the dead at most are no crowd. */
const FEW = 8;

/** Up to how much risk a region is a quiet one. */
const QUIET = 0.4;
/** How far from a safe town a stronghold is, where it can be (m). */
const FAR_OFF = 400;
/** How many of the towns nobody lives in are in ruins. */
const RUINED = 0.5;
/** How many of the dead are in a town nobody holds, in one where somebody hides, and in the country, where so many places have any. */
const DEAD = { town: [24, 46], village: [9, 20], hamlet: [2, 8] }, DEAD_BY = [4, 12], DEAD_OUT = [1, 5], HAUNTED = 0.4;

/** Hardly anyone is left alive. `who` of a place where somebody is: { team, size }, and `dead` how many walk there. */
function people({ seed, places }) {
  const rng = new Rng(hash(seed, 'people')), gang = () => rng.pick(['hostile', 'yellow']);
  const live = (p, team, of) => { p.who = { team, size: rng.int(...of) }; };
  // Who trades has to have a market. The strong hold what is big.
  const towns = rng.shuffle(places.filter((p) => p.kind === 'town')), safe = towns.filter((p) => p.size !== 'hamlet' && p.part === undefined).sort((a, b) => (a.risk > QUIET) - (b.risk > QUIET)).slice(0, SAFE), others = towns.filter((p) => !safe.includes(p));
  // Between them they have food, a doctor and arms.
  safe.forEach((p, k) => { live(p, 'others', SAFE_OF); p.who.trades = TRADES_IN[k]; });
  // The strong keep well away from them.
  const off = (p) => Math.min(...safe.map((q) => Math.hypot(q.x - p.x, q.y - p.y)));
  // They sit where it is worst, as that is where there is most to have.
  others.sort((a, b) => (b.size === 'town') - (a.size === 'town') || (off(b) > FAR_OFF) - (off(a) > FAR_OFF) || b.risk - a.risk);
  for (const p of others.splice(0, STRONG)) live(p, gang(), STRONG_OF);
  for (const p of others) if (rng.chance(SQUATS)) live(p, gang(), SQUATS_OF);
  const all = [...safe], lonely = rng.shuffle(places.filter((p) => p.kind === 'farmhouse' || p.kind === 'shelter'));
  for (const [kind, trade] of OUT) {
    const p = lonely.find((q) => q.kind === kind && !q.who && all.every((o) => apart(middle(o), middle(q)) > OUT_APART));
    if (!p) continue;
    live(p, 'others', OUT_OF);
    p.who.trades = [trade];
    all.push(p);
  }
  for (const p of places) {
    if (p.kind === 'town' || p.who) continue;
    if (p.kind === 'roadblock') { if (rng.chance(BLOCKS)) live(p, gang(), BLOCKS_OF); } else if (rng.chance(LONE)) live(p, rng.chance(0.06) ? 'others' : gang(), LONE_OF);
  }
  // Where nobody is left to mend it, a place goes to ruin, and the dead are thick in it.
  for (const p of places) if (p.kind === 'town' && !p.who && rng.chance(RUINED)) p.ruin = rng.pick(RUINS);
  // In a quiet region there are half as many of the dead as is usual, in a bad one half as many again.
  const many = (p, of) => Math.min(49, Math.round(rng.int(...of) * (0.5 + p.risk)));
  for (const p of places) p.dead = p.kind === 'town' ? (!p.who ? many(p, DEAD[p.size]) : p.who.size < SAFE_OF[0] ? many(p, DEAD_BY) : 0) : !p.who && rng.chance(HAUNTED * 2 * p.risk) ? many(p, DEAD_OUT) : 0;
}

/** How far apart two rectangles are (m). */
const gap = (a, b) => Math.hypot(Math.max(0, a.x - b.x - b.w, b.x - a.x - a.w), Math.max(0, a.y - b.y - b.h, b.y - a.y - a.h));

/** Where one sets out: somewhere to shelter, far from the living and from any crowd of the dead. The few dead that were near have gone. */
function start({ seed, places }) {
  const taken = places.filter((p) => p.who || p.dead > FEW), farms = places.filter((p) => p.kind === 'farmhouse' && !p.who), far = new Map(farms.map((p) => [p, Math.min(...taken.map((q) => gap(p, q)))]));
  const lone = farms.filter((p) => far.get(p) > ALONE), calm = lone.filter((p) => p.risk < QUIET), fit = calm.length > 0 ? calm : lone, home = fit.length > 0 ? new Rng(hash(seed, 'start')).pick(fit) : farms.reduce((a, b) => (far.get(b) > far.get(a) ? b : a));
  for (const p of places) if (!p.who && p.dead <= FEW && gap(p, home) <= ALONE) p.dead = 0;
  return home.n;
}

/** What of the land lies in a tile. */
export const within = (land, tile) => ({
  places: land.places.filter((p) => meets(p, tile)),
  ways: land.ways.filter((s) => passes(tile, s.line, s.wide)), streams: land.streams.filter((s) => passes(tile, s.line, s.wide)), deeps: land.deeps.filter((s) => passes(tile, s.line, s.wide)),
});
