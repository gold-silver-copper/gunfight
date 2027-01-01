// The whole land on paper, before any of it is laid: where the towns are, the
// roads that join them, and what stands in the country between.

import { Rng, hash } from '../core/rng.js';
import { THEMES } from '../data/themes.js';

/** Ground comes and goes by squares of so many metres. */
export const TILE = 32;
/** Towns stand in a grid of so many, each somewhere in a square of its own (m). */
const COLS = 6, ROWS = 5, SQUARE = TILE * 9;
/** A town's plot (m). */
const PLOT = 144;
const NAMES = ['Ford', 'Mill', 'Heath', 'Quay', 'Vale', 'Ridge', 'Marsh', 'Combe', 'Holt', 'Thorpe', 'Stoke', 'Barrow', 'Wick', 'Fell', 'Garth', 'Leigh', 'Dale', 'Holme', 'Shaw', 'Beck', 'Firth', 'Tarn', 'Croft', 'Down', 'Hythe', 'Brook', 'Cross', 'Moor', 'Stead', 'Weir'];
/** Places stand on a grid this fine (m), a brick, and so are set into the land without cutting one. */
const BRICK = 0.25;
const snap = (v) => Math.round(v / BRICK) * BRICK;
/** How wide a road is, how near it anything may stand, and how near each other (m). */
const ROAD = 6, VERGE = 2, APART = 5, EDGE = 8;
/** What may stand in the country, and how likely. */
const COUNTRY = [['woods', 5], ['open', 4], ['farmhouse', 3], ['marsh', 1.5], ['quarry', 1], ['camp', 1], ['railyard', 0.7], ['ruin', 1], ['works', 0.6]];
const TRIES = 4133;
/** How many of the roads are watched. */
const WATCHED = 0.43;

const meets = (a, b, by = 0) => a.x < b.x + b.w + by && a.x + a.w > b.x - by && a.y < b.y + b.h + by && a.y + a.h > b.y - by;
const middle = (r) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });
/** The strip of road between two places on one line. */
const strip = (a, b) => ({ x: Math.min(a.x, b.x) - ROAD / 2, y: Math.min(a.y, b.y) - ROAD / 2, w: Math.abs(a.x - b.x) + ROAD, h: Math.abs(a.y - b.y) + ROAD });

/** A road from the middle of one town to the next: out, across, and in. */
function road(rng, towns, a, b) {
  const p = middle(towns[a]), q = middle(towns[b]), level = Math.abs(p.x - q.x) > Math.abs(p.y - q.y), k = level ? 'x' : 'y';
  const [from, to] = p[k] < q[k] ? [towns[a], towns[b]] : [towns[b], towns[a]], size = level ? 'w' : 'h';
  // It turns in the open, clear of either plot.
  const turn = rng.range(from[k] + from[size] + ROAD, to[k] - ROAD);
  const u = { ...p, [k]: turn }, v = { ...q, [k]: turn };
  return { a, b, strips: [strip(p, u), strip(u, v), strip(v, q)], metres: Math.abs(p.x - q.x) + Math.abs(p.y - q.y) };
}

/** { w, h, places, roads }: all in metres from the land's corner. The first places are the towns. */
export function planLand(seed) {
  const rng = new Rng(hash(seed, 'land')), w = COLS * SQUARE, h = ROWS * SQUARE, places = [];
  const add = (kind, r, more = {}) => places.push({ n: places.length, kind, x: snap(r.x), y: snap(r.y), w: snap(r.w), h: snap(r.h), seed: hash(seed, 'place', places.length), ...more });
  for (let n = 0; n < COLS * ROWS; n++) {
    const free = SQUARE - PLOT - EDGE * 2, at = (i) => Math.round(i * SQUARE + EDGE + rng.range(0, free));
    add('town', { x: at(n % COLS), y: at(Math.floor(n / COLS)), w: PLOT, h: PLOT }, { name: NAMES[n] });
  }
  const towns = [...places], roads = [];
  for (let n = 0; n < towns.length; n++) {
    if (n % COLS < COLS - 1) roads.push(road(rng, towns, n, n + 1));
    if (n + COLS < towns.length) roads.push(road(rng, towns, n, n + COLS));
  }
  const strips = roads.flatMap((r) => r.strips), size = (kind) => { const [a, b] = THEMES[kind].size; return { w: rng.range(a[0], b[0]), h: rng.range(a[1], b[1]) }; };
  const fits = (r) => r.x > EDGE && r.y > EDGE && r.x + r.w < w - EDGE && r.y + r.h < h - EDGE && !places.some((p) => meets(r, p, APART));
  // Some roads are watched: a block stands across them.
  for (const { strips: [out, , into] } of rng.shuffle([...roads]).slice(0, Math.round(roads.length * WATCHED))) {
    const s = rng.pick([out, into]), { w: bw, h: bh } = size('roadblock');
    for (let k = 0; k < 20; k++) {
      const level = s.w > s.h, m = middle(s), x = level ? rng.range(s.x, s.x + s.w) : m.x, y = level ? m.y : rng.range(s.y, s.y + s.h);
      const r = { x: x - bw / 2, y: y - bh / 2, w: bw, h: bh };
      if (!fits(r)) continue;
      add('roadblock', r);
      break;
    }
  }
  for (let k = 0; k < TRIES; k++) {
    const kind = rng.weighted(COUNTRY), s = size(kind), r = { x: rng.range(EDGE, w - EDGE - s.w), y: rng.range(EDGE, h - EDGE - s.h), ...s };
    if (fits(r) && !strips.some((q) => meets(r, q, VERGE))) add(kind, r);
  }
  const land = { seed, w, h, places, roads };
  people(land);
  land.start = start(land);
  return land;
}

/** How many towns are safe and how many are strongholds, with how many in each. Friends are few. */
const SAFE = 2, SAFE_OF = [4, 6], STRONG = 3, STRONG_OF = [10, 16];
/** Who trades in each, as `trade.js` has them. */
const TRADES_IN = [['food', 'doctor'], ['arms', 'food']];
/** How likely some others are to be lived in, and by how many. */
const SQUATS = 0.25, SQUATS_OF = [2, 3], LONE = 0.08, LONE_OF = [1, 3], BLOCKS = 0.3, BLOCKS_OF = [2, 4];
/** How far from anybody's door one sets out (m). */
const ALONE = 110;

/** How many of the dead are in a town nobody holds, in one where somebody hides, and in the country, where so many places have any. */
const DEAD = [24, 46], DEAD_BY = [10, 20], DEAD_OUT = [1, 5], HAUNTED = 0.4;

/** Hardly anyone is left alive. `who` of a place where somebody is: { team, size }, and `dead` how many walk there. */
function people({ seed, places }) {
  const rng = new Rng(hash(seed, 'people')), gang = () => rng.pick(['hostile', 'yellow']);
  const live = (p, team, of) => { p.who = { team, size: rng.int(...of) }; };
  const towns = rng.shuffle(places.filter((p) => p.kind === 'town')), safe = towns.splice(0, SAFE);
  // Between them they have food, a doctor and arms.
  safe.forEach((p, k) => { live(p, 'others', SAFE_OF); p.who.trades = TRADES_IN[k]; });
  // The strong keep well away from them.
  const off = (p) => Math.min(...safe.map((q) => Math.hypot(q.x - p.x, q.y - p.y)));
  towns.sort((a, b) => off(b) - off(a));
  for (const p of towns.splice(0, STRONG)) live(p, gang(), STRONG_OF);
  for (const p of towns) if (rng.chance(SQUATS)) live(p, gang(), SQUATS_OF);
  for (const p of places) {
    if (p.kind === 'town') continue;
    if (p.kind === 'roadblock') { if (rng.chance(BLOCKS)) live(p, gang(), BLOCKS_OF); } else if (rng.chance(LONE)) live(p, rng.chance(0.06) ? 'others' : gang(), LONE_OF);
  }
  for (const p of places) p.dead = p.kind === 'town' ? (!p.who ? rng.int(...DEAD) : p.who.size < SAFE_OF[0] ? rng.int(...DEAD_BY) : 0) : !p.who && rng.chance(HAUNTED) ? rng.int(...DEAD_OUT) : 0;
}

/** Where one sets out: somewhere to shelter, with nobody near. */
function start({ seed, places }) {
  const lived = places.filter((p) => p.who || p.dead > 8), far = (p) => Math.min(...lived.map((q) => Math.hypot(middle(q).x - middle(p).x, middle(q).y - middle(p).y)));
  const all = places.filter((p) => p.kind === 'farmhouse' && !p.who && !p.dead), fit = all.filter((p) => far(p) > ALONE);
  return (fit.length > 0 ? new Rng(hash(seed, 'start')).pick(fit) : all.reduce((a, b) => (far(b) > far(a) ? b : a))).n;
}

/** What of the land lies in a tile. */
export const within = (land, tile) => ({ places: land.places.filter((p) => meets(p, tile)), strips: land.roads.flatMap((r) => r.strips).filter((s) => meets(s, tile)) });
