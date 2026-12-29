// A whole ground: sites in a shape, the field round them, the start behind its
// wall, the way out, and the people who hold it.

import { Rng, hash } from '../core/rng.js';
import { clamp } from '../core/math.js';
import { ARCHETYPES } from '../data/minds.js';
import { THEMES } from '../data/themes.js';
import { World } from '../sim/world.js';
import { giveMind } from '../sim/bots.js';
import { issue } from '../sim/loadout.js';
import { CELL } from '../sim/nav.js';
import { Lay } from './lay.js';
import { scatter, site } from './sites.js';

const EDGE = 5, GAP = 8;
const BANDS = ['armband.blue', 'armband.white', 'armband.red', 'armband.yellow'];

/** Lays sites out in a row, round a corner, or side by side. */
function arrange(rng, names, shape) {
  const sites = names.map((name) => {
    const [a, b] = THEMES[name].size;
    return { name, w: rng.range(a[0], b[0]), h: rng.range(a[1], b[1]) };
  });
  const place = (s, x, y) => { s.x = x; s.y = y; };
  let w, h;
  if (shape === 'abreast' && sites.length > 1) {
    w = Math.max(...sites.map((s) => s.w)) + 14;
    let y = EDGE;
    for (const s of sites) { place(s, 9, y); y += s.h + GAP; }
    h = y - GAP + EDGE;
  } else {
    const row = shape === 'elbow' && sites.length > 1 ? sites.slice(0, -1) : sites;
    h = Math.max(...row.map((s) => s.h)) + EDGE * 2;
    let x = 9;
    for (const s of row) { place(s, x, EDGE + (h - EDGE * 2 - s.h) / 2); x += s.w + GAP; }
    w = x - GAP + EDGE;
    if (row !== sites) {
      const last = sites[sites.length - 1], before = row[row.length - 1];
      place(last, clamp(before.x + before.w / 2 - last.w / 2, 9, 1e9), h - EDGE + GAP);
      w = Math.max(w, last.x + last.w + EDGE);
      h = last.y + last.h + EDGE;
    }
  }
  return { sites, w: Math.ceil(w), h: Math.ceil(h) };
}

/**
 * Builds a ground. `names` are its sites' themes. Tries again on another roll
 * of the same dice until every part can be walked to.
 */
export function makeGround({ seed, names, shape = 'row', quarter = 0, mirrored = false, build = null }) {
  let why = '';
  for (let tryNo = 0; tryNo < 8; tryNo++) {
    const rng = new Rng(hash(seed, 'ground', tryNo));
    const made = build ? build(rng, { seed, quarter, mirrored }) : lay(rng, { seed, names, shape, quarter, mirrored });
    why = finish(made);
    if (!why) return made;
  }
  throw new Error(`no ground for seed ${seed} (${names}): ${why}`);
}

function lay(rng, { seed, names, shape, quarter, mirrored }) {
  const plan = arrange(rng, names, shape);
  const L = new Lay(plan.w, plan.h, quarter, mirrored);
  const world = new World({ w: L.size[0], h: L.size[1], seed });
  L.world = world;
  // The tracks between sites, and earth banked up round the edge.
  const start = { x: 3, y: plan.sites[0].y + plan.sites[0].h / 2 };
  if (shape === 'abreast') start.y = plan.h / 2;
  const track = rng.chance(0.45) ? 'asphalt' : 'gravel';
  L.surface(0, start.y - 1.6, plan.w, start.y + 1.6, track);
  if (shape === 'elbow') {
    const last = plan.sites[plan.sites.length - 1];
    L.surface(last.x + last.w / 2 - 1.6, start.y, last.x + last.w / 2 + 1.6, plan.h, track);
  }
  for (const s of plan.sites) {
    const first = L.zones.length;
    site(L, s, THEMES[s.name], rng);
    s.zones = L.zones.slice(first);
  }
  edge(L, rng, plan);
  L.box(start.x + 1.5, start.y - 2, 0, start.x + 1.8, start.y + 2, 2.7, 'concrete');
  for (let k = 0; k < plan.sites.length - 1; k++) {
    const a = plan.sites[k], b = plan.sites[k + 1];
    const between = [Math.min(a.x + a.w, b.x) - 1, Math.min(a.y, b.y) + 2, Math.max(a.x + a.w, b.x) + 1, Math.max(a.y + a.h, b.y + b.h) - 2];
    for (const name of ['barrier', 'tree', 'crate', 'barrel']) if (rng.chance(0.6)) scatter(L, rng, between, name, 1, 0.8);
  }
  const exit = shape === 'elbow' ? { x: plan.sites[plan.sites.length - 1].x + plan.sites[plan.sites.length - 1].w / 2, y: plan.h - 2.6, side: 'left' } : { x: plan.w - 2.6, y: shape === 'abreast' ? plan.h / 2 : start.y, side: 'ahead' };
  return { world, L, start, exit, sites: plan.sites, plan };
}

/** Banks and scrub that close the ground in. */
function edge(L, rng, { w, h }) {
  const bank = (x0, y0, x1, y1) => {
    L.box(x0, y0, 0, x1, y1, 1.3, 'earth');
    L.box(x0 + (x1 - x0 < 2 ? 0 : 0.3), y0 + (y1 - y0 < 2 ? 0 : 0.3), 1.3, x1 - (x1 - x0 < 2 ? 0 : 0.3), y1 - (y1 - y0 < 2 ? 0 : 0.3), 1.6, 'leaves');
  };
  bank(0, 0, w, 0.7); bank(0, h - 0.7, w, h); bank(0, 0, 0.7, h); bank(w - 0.7, 0, w, h);
  scatter(L, rng, [1, 1, w - 1, 4], 'tree', Math.round(w / 16), 0.4);
  scatter(L, rng, [1, h - 4, w - 1, h - 1], 'tree', Math.round(w / 16), 0.4);
}

/** Reads the grid, checks the ground can be crossed, turns places to world. */
function finish(g) {
  const { world, L } = g;
  world.ready();
  const at = (p) => {
    const [x, y] = L.at(p.x, p.y);
    const near = world.nav.near(x, y, 6);
    return near ? { ...p, x: near[0], y: near[1], mid: [x, y] } : null;
  };
  g.start = at(g.start);
  g.exit = at(g.exit);
  if (g.back) g.back = at(g.back);
  if (g.on) g.on = at(g.on);
  if (!g.start || !g.exit) return 'start or way out blocked';
  g.reach = world.nav.flood(g.start.x, g.start.y);
  if (!world.nav.reached(g.reach, g.exit.x, g.exit.y)) return 'the way out cannot be walked to';
  g.rooms = g.sites.map((s, n) => {
    const [x0, y0, x1, y1] = L.rect(s.x, s.y, s.x + s.w, s.y + s.h);
    const zones = s.zones.map((z) => ({ ...z, r: L.rect(...z.r) }));
    return { n, name: s.name, x0, y0, x1, y1, zones, clear: false };
  });
  for (const r of g.rooms) {
    r.open = places(g, r);
    if (r.open.length < 12) return `${r.name} has too little standing room`;
  }
  world.rooms = g.rooms;
  world.stores = [];
  for (const s of L.stores) {
    const item = world.items.make(s.def);
    item.place = { at: 'fixture', x: s.x, y: s.y };
    world.stores.push(item);
  }
  return '';
}

/** Standing places of a site: reachable, a metre and a bit apart. */
function places(g, r) {
  const { nav } = g.world;
  const out = [];
  const step = 1.25;
  for (let y = r.y0 + 0.6; y < r.y1 - 0.4; y += step) {
    for (let x = r.x0 + 0.6; x < r.x1 - 0.4; x += step) {
      const a = (Math.floor(x * CELL) + 0.5) / CELL, b = (Math.floor(y * CELL) + 0.5) / CELL;
      if (nav.wayAt(a, b) !== 0 || !nav.reached(g.reach, a, b)) continue;
      const zone = r.zones.find((z) => z.inside && a > z.r[0] && a < z.r[2] && b > z.r[1] && b < z.r[3]);
      out.push({ x: a, y: b, zone: zone?.name ?? 'open', inside: !!zone });
    }
  }
  return out;
}

/** Puts `counts[n]` hostiles on each site, never in sight of the start. */
export function garrison(g, { rng, counts, boost = 0, start = g.start, minimum = 8 }) {
  const { world } = g;
  const band = rng.pick(BANDS.slice(1));
  const taken = [];
  g.band = band;
  g.rooms.forEach((r, n) => {
    const t = THEMES[r.name];
    const hidden = (q) => !world.clearLine(start.x, start.y, 1.6, q.x, q.y, 1.6) || !world.clearLine(start.x, start.y, 1.6, q.x, q.y, 1);
    const spots = rng.shuffle(r.open.filter((q) => Math.hypot(q.x - start.x, q.y - start.y) > minimum && hidden(q)));
    let put = 0;
    const inside = spots.filter((q) => q.inside), outside = spots.filter((q) => !q.inside);
    while (put < counts[n] && (inside.length > 0 || outside.length > 0)) {
      const from = (rng.chance(0.62) && inside.length > 0) || outside.length === 0 ? inside : outside;
      const q = from.pop();
      if (taken.some((o) => Math.hypot(o.x - q.x, o.y - q.y) < 1.2)) continue;
      taken.push(q);
      const kind = rng.weighted(t.who);
      addHostile(world, rng, { x: q.x, y: q.y, kind, boost: boost + t.tier, band, room: n, posture: rng.weighted(t.postures), beat: rng.chance(t.patrols) ? beat(rng, r) : null });
      put++;
    }
  });
  return taken.length;
}

const beat = (rng, r) => Array.from({ length: rng.int(2, 4) }, () => rng.pick(r.open)).map((q) => [q.x, q.y]);

export function addHostile(world, rng, { x, y, kind, boost = 0, band = null, room = 0, posture = 'free', beat: walk = null, name = '' }) {
  const p = world.add({ team: 'hostile', x, y, face: rng.range(-Math.PI, Math.PI), name });
  p.kind = kind;
  p.room = room;
  issue(world, p, ARCHETYPES[kind].kit, { rng, boost, band });
  giveMind(world, p, kind, { posture: walk ? 'patrol' : posture, beat: walk, post: longestLook(world, p) });
  return p;
}

/** Which way a post faces: the longest open look from it. */
function longestLook(world, p) {
  let best = p.face, far = 0;
  for (let k = 0; k < 16; k++) {
    const a = (k / 16) * Math.PI * 2;
    const d = world.seeFar(p.x, p.y, 1.6, Math.cos(a), Math.sin(a), 0, 20);
    if (d > far) { far = d; best = a; }
  }
  p.face = best;
  return best;
}

/** Shares `total` people over sites, at least one to each while they last. */
export function share(total, n) {
  const out = [];
  let left = total;
  for (let i = 0; i < n; i++) {
    const rest = n - i;
    const k = Math.max(0, Math.min(Math.ceil(left / rest), left - (rest - 1)));
    out.push(k);
    left -= k;
  }
  return out;
}

const sky = (name, daylight, cloud, warmth, green, more = {}) => ({ name, daylight, cloud, warmth, green, fog: 0, rain: 0, snow: 0, indoors: false, angle: 2.25, ...more });
/** The weathers a quick fight may be had in, and how often each is drawn. */
export const SKIES = {
  sun: [5, sky('a clear day', 0.95, 0.12, 0.2, 0.1)], morning: [2, sky('early sun', 0.62, 0.1, 0.55, 0, { angle: 0.6 })], evening: [2, sky('late sun', 0.5, 0.12, 0.8, -0.1, { angle: 2.9 })],
  cloud: [1.5, sky('low cloud', 0.75, 0.95, -0.2, -0.1)], rain: [1.5, sky('rain', 0.55, 1, -0.35, 0, { rain: 0.8, fog: 0.05 })], fog: [1, sky('fog', 0.7, 0.9, -0.1, 0.1, { fog: 0.45 })],
  snow: [0.8, sky('snow', 0.8, 0.9, -0.4, -0.2, { snow: 0.7, fog: 0.06 })], night: [1.5, sky('night', 0.05, 0.3, -0.5, 0)],
};

/** Quick play: two or three sites by the seed, or all of one theme. */
export function quickFight({ seed, theme = null, room = 0, kit = 'operator', weather = null }) {
  const rng = new Rng(hash(seed, 'quick'));
  const names = [];
  const drawn = Object.entries(THEMES).filter(([, t]) => t.weight > 0).map(([k, t]) => [k, t.weight]);
  const n = rng.int(2, 3);
  let long = 0;
  for (let i = 0; i < n; i++) {
    const name = theme ?? rng.weighted(drawn.filter(([k]) => k !== names[i - 1]));
    long += THEMES[name].size[1][0] + GAP;
    if (i > 1 && long > 134) break;
    names.push(name);
  }
  const g = makeGround({ seed, names, shape: 'row' });
  const world = g.world;
  let left = 16;
  const counts = names.map((name) => {
    const c = Math.min(left, rng.int(...THEMES[name].count));
    left -= c;
    return c;
  });
  let at = g.start;
  if (room > 1 && room <= names.length) {
    const r = g.rooms[room - 1];
    at = [...r.open].sort((a, b) => Math.hypot(a.x - g.start.x, a.y - g.start.y) - Math.hypot(b.x - g.start.x, b.y - g.start.y))[0];
    for (let i = 0; i < room - 1; i++) { counts[i] = 0; g.rooms[i].clear = true; }
  }
  const me = world.add({ team: 'player', x: at.x, y: at.y, face: 0, player: true });
  issue(world, me, kit, { rng, band: 'armband.blue' });
  garrison(g, { rng, counts, start: at });
  const drawnSky = new Rng(hash(seed, 'sky')).weighted(Object.entries(SKIES).map(([k, [w]]) => [k, w]));
  world.sky = { ...SKIES[SKIES[weather] ? weather : drawnSky][1] };
  if (world.sky.daylight < 0.2) for (const p of world.people) p.torch = p === world.player;
  return g;
}
