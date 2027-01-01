// Items: each in exactly one place, `item.place`, an { at, in } and whatever
// says where in it. `in` is the person, door or item it is on. `put` alone changes a
// place, and keeps what points back at the item in step. A move is checked
// first and refused with a reason, or done whole.

import { ITEMS, def, spec } from '../data/catalogue.js';

/** How near (m) a thing on the floor or a body must be to reach it. */
const REACH = 1.7;

export class Items {
  constructor() {
    this.list = new Map();
    this.next = 1;
  }

  make(id, more = {}) {
    const d = def(id);
    const item = { def: id, place: null, n: 1, ...more };
    if (d.kind === 'gun') Object.assign(item, { rounds: [], chamber: null, cocked: true, mode: 0, clean: 1, parts: {}, mag: null, ...more });
    if (d.kind === 'magazine') item.rounds = more.rounds ?? [];
    if (d.armour) item.wear = more.wear ?? 0;
    if (d.uses) item.uses = more.uses ?? d.uses;
    return this.admit(item);
  }

  /** Takes in an item, new or from another ground, under a number of its own. */
  admit(item) {
    item.id = this.next++;
    this.list.set(item.id, item);
    return item;
  }

  get(id) {
    return this.list.get(id) ?? null;
  }

  /** An item is no more. */
  drop(item) {
    put(item, null);
    this.list.delete(item.id);
  }

  /** Items whose place matches. */
  where(test) {
    const out = [];
    for (const i of this.list.values()) if (i.place && test(i.place, i)) out.push(i);
    return out;
  }

  inGrid(holder, g) {
    return this.where((p) => p.at === 'grid' && p.in === holder && (g === undefined || p.g === g));
  }

  /** Everything on a person or in an item, what is inside things included. */
  ownedBy(on) {
    return this.where((p) => p.in === on).flatMap((i) => [i, ...this.ownedBy(i)]);
  }

  weight(item) {
    const d = spec(item);
    let kg = d.kg * item.n;
    for (const [ammo, n] of item.rounds ?? []) kg += ITEMS.get(ammo).kg * n;
    if (item.chamber) kg += ITEMS.get(item.chamber).kg;
    return kg;
  }

  load(person) {
    return this.ownedBy(person).reduce((kg, i) => kg + this.weight(i), 0);
  }
}

/** What points back at an item in a place: [object, key], or null. */
function pointer(place) {
  const on = place?.in;
  switch (place?.at) {
    case 'door': return [on, 'grenade'];
    case 'hands': return [on, 'hands'];
    case 'mag': return [on, 'mag'];
    case 'sling': return [on.slots, place.n];
    case 'worn': return [on.worn, place.slot];
    case 'part': return [on.parts, place.socket];
    default: return null;
  }
}

/** Puts an item somewhere, out of wherever it was; null is nowhere, as in the air. */
export function put(item, place) {
  const was = pointer(item.place), now = pointer(place);
  if (was && was[0][was[1]] === item) {
    const [on, key] = was;
    // Worn things and parts are listed only while they are there.
    if (on === item.place.in || Array.isArray(on)) on[key] = null;
    else delete on[key];
    if (key === 'hands' && on === item.place.in) on.held = null;
  }
  item.place = place;
  if (now) now[0][now[1]] = item;
}

/** The person an item is on, or the outermost thing it is in, or itself. */
function outermost(item) {
  let i = item;
  while (i.place?.in) i = i.place.in;
  return i;
}

/** Whether a person has an item on them, through whatever it is in. */
export const has = (person, item) => outermost(item) === person;

export const count = (item) => (item.rounds ?? []).reduce((n, r) => n + r[1], 0);

/** Takes the top round off a feed; null when it is empty. */
export function takeRound(feed) {
  const top = feed.rounds[feed.rounds.length - 1];
  if (!top) return null;
  if (--top[1] === 0) feed.rounds.pop();
  return top[0];
}

export function addRound(feed, ammo, n = 1) {
  const top = feed.rounds[feed.rounds.length - 1];
  if (top && top[0] === ammo) top[1] += n;
  else feed.rounds.push([ammo, n]);
}

export const cellsOf = (d, turned) => (turned ? [d.cells[1], d.cells[0]] : d.cells);

/** Whether an item fits a grid of its holder at a cell. */
export function fits(items, item, holder, g, x, y, turned) {
  const hd = spec(holder), d = spec(item);
  const grid = hd.grids?.[g];
  if (!grid) return false;
  const [w, h] = cellsOf(d, turned);
  if (x < 0 || y < 0 || x + w > grid[0] || y + h > grid[1]) return false;
  for (const o of items.inGrid(holder, g)) {
    if (o === item) continue;
    const [ow, oh] = cellsOf(spec(o), o.place.r);
    if (x < o.place.x + ow && o.place.x < x + w && y < o.place.y + oh && o.place.y < y + h) return false;
  }
  return true;
}

/** Whether `inner` is, or is somewhere in, `item`: a bag cannot go into itself. */
const within = (item, inner) => inner === item || (!!inner.place?.in && within(item, inner.place.in));

/** The first free place for an item in a holder's grids, or null. */
export function room(items, item, holder) {
  const d = spec(item), grids = spec(holder).grids ?? [];
  if (d.kind === 'furniture' || within(item, holder)) return null;
  if (d.kind === 'carry' && items.where((p) => p.in === item).length > 0) return null;
  for (let g = 0; g < grids.length; g++) {
    for (const r of d.cells[0] === d.cells[1] ? [false] : [false, true]) {
      for (let y = 0; y < grids[g][1]; y++) {
        for (let x = 0; x < grids[g][0]; x++) if (fits(items, item, holder, g, x, y, r)) return { at: 'grid', in: holder, g, x, y, r };
      }
    }
  }
  return null;
}

/** The things on a person that hold others, likeliest pocket first. */
export function holders(person) {
  return ['rig', 'carrier', 'legs', 'coat', 'top', 'pack'].map((slot) => person.worn[slot]).filter((i) => i && spec(i).grids?.length);
}

/** Puts an item away on a person, merging heaps. Returns whether it had room. */
export function stow(world, person, item, { packFirst = false } = {}) {
  const { items } = world;
  const d = spec(item);
  if (d.heap) {
    for (const o of items.ownedBy(person)) {
      if (o === item || o.def !== item.def || o.place.at !== 'grid') continue;
      const n = Math.min(item.n, d.heap - o.n);
      o.n += n;
      item.n -= n;
      if (item.n <= 0) {
        items.drop(item);
        return true;
      }
    }
  }
  const list = holders(person);
  if (packFirst) list.reverse();
  for (const h of list) {
    const free = room(items, item, h);
    if (free) {
      put(item, free);
      return true;
    }
  }
  return false;
}

export function dropAt(world, item, x, y) {
  put(item, { at: 'floor', x, y, a: world.rng.range(0, Math.PI * 2) });
}

export function wear(person, item) {
  const { slot } = spec(item);
  if (!slot || slot === 'plate' || slot === 'side') return refuse('not worn');
  if (person.worn[slot]) return refuse('something is already worn there');
  if (slot === 'hat' && person.worn.head) return refuse('a helmet is in the way');
  put(item, { at: 'worn', in: person, slot });
  return OK;
}

/** Done: put somewhere, or put to another thing. */
const OK = { ok: true }, JOINED = { ok: true };
const refuse = (why) => ({ ok: false, why });

/** What a person can get at: their own things, the floor near, open stores. */
export function canReach(world, person, item) {
  const top = outermost(item);
  if (top === person) return true;
  if (top.worn) return top.state !== 'up' && near(world, person, top.x, top.y);
  return (top.place?.at === 'floor' || top.place?.at === 'fixture') && near(world, person, top.place.x, top.place.y);
}

export function near(world, person, x, y, reach = REACH) {
  const d = Math.hypot(x - person.x, y - person.y);
  if (d > reach) return false;
  if (d < 0.5) return true;
  // A wall or a shut door keeps the hand out; the thing's own top does not.
  const z = 1.35, k = Math.max(0, d - 0.45) / d;
  return world.vox.clear(person.x, person.y, z, person.x + (x - person.x) * k, person.y + (y - person.y) * k, z)
    && !world.doorBetween(person.x, person.y, x, y);
}

/**
 * Moves an item to a wanted place, or says why not. `to` is a place without
 * its owner's checks made: floor, grid, worn, hands, sling, { at: 'on', item }
 * for whatever one thing does to another, or { at: 'any' } for wherever it
 * goes on the person.
 */
export function move(world, person, item, to) {
  const r = person.task ? refuse('hands are busy') : attempt(world, person, item, to);
  if (r.ok) {
    if (r !== JOINED) world.sound(person, 'cloth', 1);
    refresh(world, person);
  }
  return r;
}

function attempt(world, person, item, to) {
  const d = spec(item);
  if (!canReach(world, person, item) || [to.in, to.item].some((i) => i && !canReach(world, person, i))) return refuse('out of reach');
  switch (to.at) {
    case 'floor':
      if (d.paper) return refuse('it stays inside your jacket');
      dropAt(world, item, person.x + Math.cos(person.face) * 0.5, person.y + Math.sin(person.face) * 0.5);
      return OK;
    case 'grid': {
      const holder = to.in;
      if (within(item, holder)) return refuse('it cannot go inside itself');
      if (d.kind === 'carry' && world.items.where((p) => p.in === item).length > 0) return refuse('empty it first');
      if (!fits(world.items, item, holder, to.g, to.x, to.y, to.r)) {
        const on = world.items.inGrid(holder, to.g).find((o) => {
          const [w, h] = cellsOf(spec(o), o.place.r);
          return to.x >= o.place.x && to.x < o.place.x + w && to.y >= o.place.y && to.y < o.place.y + h;
        });
        return on ? combine(world, person, item, on) : refuse('no room there');
      }
      put(item, { at: 'grid', in: holder, g: to.g, x: to.x, y: to.y, r: !!to.r });
      return OK;
    }
    case 'worn':
      return wear(person, item);
    case 'hands':
      if (d.kind === 'furniture') return refuse('too big to hold');
      if (person.hands) return refuse('hands are full');
      hold(world, person, item);
      return OK;
    case 'sling':
      if (d.kind !== 'gun' && d.kind !== 'melee') return refuse('that cannot be slung');
      if (person.slots[to.n]) return refuse('that sling is taken');
      if (to.n === 2 && d.long) return refuse('the holster takes a pistol');
      put(item, { at: 'sling', in: person, n: to.n });
      return OK;
    case 'on':
      return combine(world, person, item, to.item);
    default: {
      if (d.slot && wear(person, item).ok) return OK;
      const free = !person.hands;
      if (d.kind === 'gun' || d.kind === 'melee') {
        const n = sling(person, d);
        if (free && !person.slots.some(Boolean)) return attempt(world, person, item, { at: 'hands' });
        if (n !== undefined && (d.long || n === 2)) return attempt(world, person, item, { at: 'sling', n });
      }
      if (stow(world, person, item, { packFirst: d.kind !== 'magazine' && d.kind !== 'grenade' })) return OK;
      return free ? attempt(world, person, item, { at: 'hands' }) : refuse('no room');
    }
  }
}

/** The free sling a gun goes to, the holster first for a short one. */
export const sling = (person, d) => (d.long ? [0, 1] : [2, 0, 1]).find((n) => !person.slots[n]);

/** One thing put to another: heaps, rounds to a feed, a part, a plate. */
export function combine(world, person, item, on) {
  const d = spec(item), o = spec(on);
  if (item === on) return refuse('no room there');
  if (d.heap && item.def === on.def) {
    const n = Math.min(item.n, d.heap - on.n);
    if (n <= 0) return refuse('that heap is full');
    on.n += n;
    item.n -= n;
    if (item.n <= 0) world.items.drop(item);
    return JOINED;
  }
  if (d.kind === 'ammo' && (o.kind === 'magazine' || (o.kind === 'gun' && o.holds))) {
    if (d.cartridge !== o.cartridge) return refuse('wrong cartridge');
    const n = Math.min(item.n, (o.rounds ?? o.holds) - count(on));
    if (n <= 0) return refuse('it is full');
    person.task = { kind: 'load', item: on, from: item, left: n, t: 0, time: 0.35, slow: 0.7 };
    return JOINED;
  }
  if (d.kind === 'magazine' && o.kind === 'gun') {
    if (d.family !== o.family || d.cartridge !== o.cartridge) return refuse('it does not fit that gun');
    if (on.mag) return refuse('a magazine is seated');
    put(item, { at: 'mag', in: on });
    world.sound(person, 'handled', 1.2, { what: 'magIn' });
    return JOINED;
  }
  if (d.kind === 'part' && o.kind === 'gun') {
    const socket = Object.keys(o.sockets).find((s) => o.sockets[s] === d.fits && !on.parts[s]);
    if (!socket) return refuse(Object.values(o.sockets).includes(d.fits) ? 'that mount is taken' : 'it does not fit that gun');
    put(item, { at: 'part', in: on, socket });
    return JOINED;
  }
  if ((d.slot === 'plate' || d.slot === 'side') && o.plates) {
    const kept = world.items.where((p) => p.at === 'plate' && p.in === on).map((i) => i.place.n);
    const n = (d.slot === 'plate' ? [0, 1] : [2, 3]).find((k) => k < o.plates && !kept.includes(k));
    if (n === undefined) return refuse('no plate pocket is free');
    put(item, { at: 'plate', in: on, n });
    return JOINED;
  }
  if (o.grids) {
    const free = room(world.items, item, on);
    if (!free) return refuse('no room in it');
    put(item, free);
    return JOINED;
  }
  return refuse('no room there');
}

/** Splits a heap in two; the new half goes beside it. */
export function split(world, person, item) {
  if (!spec(item).heap || item.n < 2) return refuse('nothing to split');
  if (!canReach(world, person, item)) return refuse('out of reach');
  const half = world.items.make(item.def, { n: Math.floor(item.n / 2) });
  const { at } = item.place, beside = at === 'grid' ? room(world.items, half, item.place.in) : at === 'floor' ? { ...item.place, x: item.place.x + 0.15 } : null;
  if (!beside) {
    world.items.drop(half);
    return refuse('no room for the other half');
  }
  item.n -= half.n;
  put(half, beside);
  return OK;
}

/** Empties a feed, or a gun's chamber and tube, into loose rounds. */
export function unload(world, person, item) {
  if (!canReach(world, person, item)) return refuse('out of reach');
  if (!item.rounds || (count(item) === 0 && !item.chamber)) return refuse('nothing in it');
  const all = [...item.rounds];
  if (item.chamber) all.push([item.chamber, 1]);
  item.rounds = [];
  item.chamber = null;
  for (const [ammo, n] of all) giveRounds(world, person, ammo, n);
  world.sound(person, 'handled', 1, { what: 'roundIn' });
  return OK;
}

export function giveRounds(world, person, ammo, n) {
  const heap = ITEMS.get(ammo).heap;
  while (n > 0) {
    const k = Math.min(n, heap);
    const pile = world.items.make(ammo, { n: k });
    if (!stow(world, person, pile)) dropAt(world, pile, person.x, person.y);
    n -= k;
  }
}

/** Puts an item in a person's hands. */
export function hold(world, person, item) {
  put(item, { at: 'hands', in: person });
  refresh(world, person);
}

/** A gun's figures with its parts counted. */
export function figures(gun) {
  const d = spec(gun);
  const f = { quiet: d.quiet ? 26 : 0, length: d.length, recoil: 1, moa: d.moa, ready: 1, sway: 1, aim: 1, mps: 1, rate: 1, zoom: 1, rest: 1, flash: 1, loud: 0, light: 0, laser: 0 };
  for (const part of Object.values(gun.parts)) {
    for (const [k, v] of Object.entries(spec(part).does)) {
      if (k === 'length' || k === 'loud' || k === 'light' || k === 'laser') f[k] += v;
      else if (k === 'quiet') f.quiet = Math.max(f.quiet, v);
      else f[k] *= v;
    }
  }
  if (f.quiet) f.flash *= 0.15;
  return f;
}

/** Works out again what depends on what a person has: the load, the held gun. */
export function refresh(world, person) {
  person.load = world.items.load(person);
  person.ears = Math.max(0, ...Object.values(person.worn).map((i) => spec(i).ears ?? 0));
  const item = person.hands;
  if (!item) return;
  const d = spec(item);
  if (d.kind === 'gun') {
    const f = figures(item);
    const barrel = Math.max(0.1, f.length * (d.shape === 'bullpup' ? 0.72 : d.long ? 0.6 : 0.8));
    person.held = { long: d.long, barrel, support: d.long ? Math.min(0.38, barrel * 0.62) : 0.05, shape: d.shape, f, kg: world.items.weight(item) + (item.mag ? world.items.weight(item.mag) : 0) };
  } else person.held = { long: !!d.long, barrel: d.length ?? 0.15, support: 0.15, shape: d.kind, f: null, kg: d.kg };
}

/** Whether an action fires straight from its feed, chambering nothing. */
export const chamberless = (action) => action === 'open' || action === 'belt' || action === 'revolver' || action === 'break';
