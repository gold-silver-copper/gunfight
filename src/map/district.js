// One district: streets first, then a site in each block they leave, a market
// in the middle, and a way round behind everything. Some of its sites are what
// holds it; those are taken in any order.

import { apart } from '../core/math.js';
import { hash, Rng } from '../core/rng.js';
import { THEMES } from '../data/themes.js';
import { World } from '../sim/world.js';
import { issue } from '../sim/loadout.js';
import { muster } from '../sim/squads.js';
import { BANDS, addHostile, edge, garrison, makeGround, skyFor } from './ground.js';
import { Lay } from './lay.js';
import { scatter, site } from './sites.js';
import { stock } from './stock.js';

/** The built part (m), and the open strip round it. */
const WIDE = [118, 130], HIGH = [90, 100], ROUND = 6;
/** What the three key buildings are: what stands in each, and how much better armed those in it are. */
const ROLES = {
  radio: { title: 'radio post', props: [['radio', 1]] },
  arms: { title: 'armoury', props: [['weapons_crate', 3]], armed: 0.8 },
  aid: { title: 'aid post', props: [['aid_chest', 2]] },
};
/** The least and most a block may be. */
const LEAST = [26, 20], MOST = [42, 31];
const PAVEMENT = 1;
/** At most this many people: so many in each hold, so many squads of so many in the streets, the rest about the other blocks. */
const MOST_PEOPLE = 60, IN_HOLD = 8, PATROLS = 4, PATROL = 3;
/** Besides them, the squads of another band, at war with those who hold the place and with nobody else. */
const OTHERS = 2, OF_THEM = 4;
/** What a kind of site is called by those who fight over it, where its name will not do. */
const TITLES = { home: 'houses', office: 'offices', ward: 'clinic', cqb: 'training house', cells: 'police cells', ruin: 'ruins', base: 'barracks' };
/** What a block may hold, and how likely where it fits. */
const BLOCKS = { home: 2, farmhouse: 0.8, office: 1.6, ward: 0.7, cqb: 1, cells: 0.6, ruin: 1, warehouse: 1.4, shelter: 0.6, works: 0.8, compound: 1, base: 0.4 };

/** Cuts a rectangle into blocks, the cuts streets, each narrower than the one it leaves. */
function blocks(rng, [x0, y0, x1, y1], wide, streets) {
  const w = x1 - x0, h = y1 - y0, canX = w >= LEAST[0] * 2 + wide, canY = h >= LEAST[1] * 2 + wide;
  if ((w <= MOST[0] && h <= MOST[1]) || (!canX && !canY)) return [{ x: x0, y: y0, w, h }];
  const less = Math.max(4.5, wide - 1.4);
  if (canX && (!canY || w / MOST[0] >= h / MOST[1])) {
    const at = rng.range(x0 + LEAST[0], x1 - LEAST[0] - wide);
    streets.push([at, y0, at + wide, y1]);
    return [...blocks(rng, [x0, y0, at, y1], less, streets), ...blocks(rng, [at + wide, y0, x1, y1], less, streets)];
  }
  const at = rng.range(y0 + LEAST[1], y1 - LEAST[1] - wide);
  streets.push([x0, at, x1, at + wide]);
  return [...blocks(rng, [x0, y0, x1, at], less, streets), ...blocks(rng, [x0, at + wide, x1, y1], less, streets)];
}

/** A theme for a block: one it has room for, seldom one there is already. */
function themeFor(rng, b, used) {
  return rng.weighted(Object.entries(BLOCKS).map(([name, weight]) => {
    const [[w, h], [mw, mh]] = THEMES[name].size, fits = b.w >= w - 4 && b.h >= h - 3;
    const over = Math.max(0, b.w * b.h - mw * mh) / 300;
    return [name, fits ? weight / (1 + over) / (1 + 3 * used.filter((u) => u === name).length) : 1e-6];
  }));
}

/** What stands about in a street: lamps on posts, cars, and what was dragged there. */
function dress(L, rng, [x0, y0, x1, y1]) {
  const along = x1 - x0 > y1 - y0, long = along ? x1 - x0 : y1 - y0;
  for (let d = rng.range(4, 9), side = 0; d < long - 3; d += rng.range(11, 16), side ^= 1) {
    const [x, y] = along ? [x0 + d, side ? y1 - 0.35 : y0 + 0.35] : [side ? x1 - 0.35 : x0 + 0.35, y0 + d];
    L.box(x - 0.05, y - 0.05, 0, x + 0.05, y + 0.05, 2.5, 'steel');
    L.lamp(x + (along ? 0 : side ? -0.3 : 0.3), y + (along ? (side ? -0.3 : 0.3) : 0), { kind: 'cool', on: rng.chance(0.7) });
  }
  const area = [x0 + 0.3, y0 + 0.3, x1 - 0.3, y1 - 0.3], turns = along ? [0, 2] : [1, 3];
  scatter(L, rng, area, 'car', Math.round(long / 24), 0.8, turns);
  scatter(L, rng, area, 'wreck', rng.chance(0.4) ? 1 : 0, 0.8, turns);
  for (const [name, every] of [['barrier', 16], ['crate', 30], ['barrel', 34], ['drum', 60]]) scatter(L, rng, area, name, Math.round(long / every * rng.range(0.4, 1.3)), 0.7);
}

/** Lays a district out, for `makeGround`. */
function lay(rng, { seed, quarter, mirrored }) {
  const w = rng.range(...WIDE) + ROUND * 2, h = rng.range(...HIGH) + ROUND * 2;
  const L = new Lay(Math.ceil(w), Math.ceil(h), quarter, mirrored), world = new World({ w: L.size[0], h: L.size[1], seed });
  L.world = world;
  const inner = [ROUND, ROUND, w - ROUND, h - ROUND], streets = [], sites = blocks(rng, inner, 9, streets);
  L.surface(0, 0, L.w, L.h, 'gravel');
  L.surface(...inner, 'concrete');
  const mid = { x: w / 2, y: h / 2 }, middle = (b) => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 });
  const heart = [...sites].sort((a, b) => apart(middle(a), mid) - apart(middle(b), mid))[0], used = [];
  for (const b of sites) {
    b.name = b === heart ? 'market' : themeFor(rng, b, used);
    used.push(b.name);
    b.title = TITLES[b.name];
    Object.assign(b, { x: b.x + PAVEMENT, y: b.y + PAVEMENT, w: b.w - PAVEMENT * 2, h: b.h - PAVEMENT * 2 });
    const first = L.zones.length;
    site(L, b, THEMES[b.name], rng);
    b.zones = L.zones.slice(first);
  }
  for (const s of streets) {
    const along = s[2] - s[0] > s[3] - s[1];
    L.surface(...(along ? [s[0], s[1] + 0.8, s[2], s[3] - 0.8] : [s[0] + 0.8, s[1], s[2] - 0.8, s[3]]), 'asphalt');
  }
  for (const s of streets) dress(L, rng, s);
  edge(L, rng, L);
  // In by a street that comes to one side, and the far side for a way out.
  const ends = (x) => streets.filter((s) => Math.abs(s[x] - inner[x]) < 0.01 && s[2] - s[0] > s[3] - s[1]).map((s) => (s[1] + s[3]) / 2);
  const start = { x: 2.6, y: rng.pick(ends(0)) }, exit = { x: L.w - 2.6, y: rng.pick(ends(2)) };
  L.box(start.x + 1.5, start.y - 2, 0, start.x + 1.8, start.y + 2, 2.7, 'concrete');
  const lacks = hold(L, new Rng(hash(seed, 'holds')), sites, start);
  return { world, L, start, exit, sites, streets, lacks };
}

/** Gives the sites that hold the district their parts: those far from the start and from each other. Says what had no room, if anything. */
function hold(L, rng, sites, start) {
  const at = (s) => ({ x: s.x + s.w / 2, y: s.y + s.h / 2 }), chosen = [];
  for (const role of rng.shuffle(Object.keys(ROLES))) {
    const far = (s) => Math.min(...[start, ...chosen.map(at)].map((q) => apart(q, at(s))));
    const s = sites.filter((o) => !chosen.includes(o)).sort((a, b) => far(b) - far(a))[0], { title, props } = ROLES[role];
    chosen.push(s);
    Object.assign(s, { role, title });
    const rooms = rng.shuffle(s.zones.filter((z) => z.inside).map((z) => z.r));
    for (const [name, n] of props) {
      let left = n;
      for (const r of [...rooms, [s.x, s.y, s.x + s.w, s.y + s.h]]) if (left > 0) left -= scatter(L, rng, r, name, 1, 0.45);
      if (left > 0) return `no room for ${name} in the ${title}`;
    }
  }
  return '';
}

/** The key buildings as places in the world. */
function holds(g) {
  const out = g.rooms.filter((r) => g.sites[r.n].role);
  for (const r of out) {
    const { role } = g.sites[r.n];
    r.hold = { role, x: (r.x0 + r.x1) / 2, y: (r.y0 + r.y1) / 2, taken: false, held: 0 };
    r.armed = ROLES[role].armed ?? 0;
  }
  return out;
}

/** A district before anyone comes to it. */
export function streetsOf(seed, weather = null) {
  const rng = new Rng(hash(seed, 'district'));
  const g = makeGround({ seed, names: ['district'], quarter: rng.int(0, 3), mirrored: rng.chance(0.5), build: lay }), { world } = g;
  world.sky = skyFor(seed, weather);
  g.holds = holds(g);
  return { g, rng };
}

/** Quick play's own ground: the player at its edge and everyone who holds it. */
export function district({ seed, kit = 'operator', weather = null, others = true }) {
  const { g, rng } = streetsOf(seed, weather), { world } = g;
  const me = world.add({ team: 'player', x: g.start.x, y: g.start.y, player: true, face: Math.atan2(g.exit.y - g.start.y, g.exit.x - g.start.x) });
  issue(world, me, kit, { rng, band: 'armband.blue' });
  let left = MOST_PEOPLE - PATROLS * PATROL - g.holds.length * IN_HOLD;
  const counts = g.rooms.map((r) => {
    if (r.hold) return IN_HOLD;
    const n = Math.min(left, rng.int(3, 5));
    left -= n;
    return n;
  });
  garrison(g, { rng, counts, minimum: 24 });
  patrol(g, rng, { squads: PATROLS, size: PATROL, team: 'hostile', band: g.band });
  if (others) {
    world.peace = ['player', 'others'];
    const dice = new Rng(hash(seed, 'others'));
    g.others = { band: dice.pick(BANDS.slice(1).filter((b) => b !== g.band)), at: dice.range(45, 90), dice, came: false };
  }
  stock(world, rng, g.holds);
  if (world.sky.daylight < 0.2) for (const p of world.people) p.torch = p === me;
  return g;
}

/** The other band comes in together, at the edge of the ground: where the player neither is near nor sees, seen by as few as may be and far from them all. Returns whether there was such a place. */
export function comeIn(g) {
  const { world: w, others } = g, me = w.player, up = w.people.filter((p) => p !== me && p.state !== 'dead'), spots = [];
  for (let d = 4; d < w.w + w.h; d += 5) {
    for (const [x, y] of d < w.w ? [[d, 2.5], [d, w.h - 2.5]] : [[2.5, d - w.w], [w.w - 2.5, d - w.w]]) {
      const near = w.nav.near(x, y, 3), at = near && { x: near[0], y: near[1] };
      if (!at || !w.nav.reached(g.reach, at.x, at.y) || apart(at, me) < 45 || w.clearLine(me.x, me.y, 1.6, at.x, at.y, 1.6)) continue;
      const seen = up.filter((p) => w.clearLine(p.x, p.y, 1.6, at.x, at.y, 1.6)).length;
      spots.push({ ...at, seen, far: Math.min(Infinity, ...up.map((p) => apart(p, at))) });
    }
  }
  const [from] = spots.sort((a, b) => a.seen - b.seen || b.far - a.far);
  if (!from) return false;
  patrol(g, others.dice, { squads: OTHERS, size: OF_THEM, team: 'others', band: others.band, from });
  others.came = true;
  return true;
}

/** Squads of a band that walk the streets, from crossing to crossing, or first of all come in together `from` a place. */
function patrol(g, rng, { squads, size, team, band, from = null }) {
  const { world, L } = g, spots = [];
  for (const [x0, y0, x1, y1] of g.streets) {
    const n = Math.max(1, Math.round(Math.max(x1 - x0, y1 - y0) / 9)), along = x1 - x0 > y1 - y0;
    for (let k = 0; k <= n; k++) {
      const near = world.nav.near(...L.at(along ? x0 + ((x1 - x0) * k) / n : (x0 + x1) / 2, along ? (y0 + y1) / 2 : y0 + ((y1 - y0) * k) / n), 3);
      if (near && world.nav.reached(g.reach, ...near)) spots.push({ x: near[0], y: near[1] });
    }
  }
  const open = rng.shuffle(spots.filter((q) => apart(q, g.start) > 34 && !world.clearLine(g.start.x, g.start.y, 1.6, q.x, q.y, 1.6)));
  for (let k = 0; k < squads && open.length > 0; k++) {
    const at = from ?? open.pop(), round = [...spots].sort((a, b) => apart(a, at) - apart(b, at)).slice(2, 14);
    const beat = [at, ...Array.from({ length: 3 }, () => rng.pick(round))].map((q) => [q.x, q.y]);
    const squad = Array.from({ length: size }, () => {
      const [x, y] = world.nav.near(at.x + rng.range(-2, 2), at.y + rng.range(-2, 2), 4) ?? [at.x, at.y];
      return addHostile(world, rng, { x, y, kind: rng.weighted([['rifleman', 3], ['militia', 2], ['smg_rusher', 1.5]]), boost: 0.4, band, room: -1, beat, team });
    });
    // One leads; the others go where that one goes.
    for (const p of squad.slice(1)) p.mind.beat = null;
    muster(world, squad, { reach: 75, walks: true });
  }
}
