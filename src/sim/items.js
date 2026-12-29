// Items: each in exactly one place. A move is checked first and refused with a
// reason, or done whole.

import { ITEMS, def } from '../data/catalogue.js';

export const WORN = ['head', 'face', 'ears', 'hat', 'under', 'top', 'coat', 'vest', 'carrier', 'rig', 'pack', 'legs', 'feet', 'hands', 'band', 'tape'];
/** How near (m) a thing on the floor or a body must be to reach it. */
export const REACH = 1.7;

export class Items {
  constructor() {
    this.list = new Map();
    this.next = 1;
  }

  make(id, more = {}) {
    const d = def(id);
    const item = { id: this.next++, def: id, place: null, n: 1, ...more };
    if (d.kind === 'gun') Object.assign(item, { rounds: [], chamber: null, spent: false, cocked: true, mode: 0, clean: 1, parts: {}, mag: null, ...more });
    if (d.kind === 'magazine') item.rounds = more.rounds ?? [];
    if (d.armour) item.wear = more.wear ?? 0;
    if (d.uses) item.uses = more.uses ?? d.uses;
    this.list.set(item.id, item);
    return item;
  }

  get(id) {
    return this.list.get(id) ?? null;
  }

  drop(item) {
    this.list.delete(item.id);
  }

  /** Items whose place matches. */
  where(test) {
    const out = [];
    for (const i of this.list.values()) if (i.place && test(i.place, i)) out.push(i);
    return out;
  }

  inGrid(holder, g) {
    return this.where((p) => p.at === 'grid' && p.in === holder.id && (g === undefined || p.g === g));
  }

  /** Everything a person has in any way, what is inside things included. */
  ownedBy(person) {
    const out = [];
    const seen = new Set();
    const add = (i) => {
      if (seen.has(i.id)) return;
      seen.add(i.id);
      out.push(i);
      for (const k of this.where((p) => p.in === i.id)) add(k);
    };
    for (const i of this.where((p) => p.by === person.id)) add(i);
    return out;
  }

  /** Who has this item on them, through whatever it is in. */
  owner(item) {
    let i = item;
    for (let n = 0; i && n < 8; n++) {
      if (!i.place) return null;
      if (i.place.by !== undefined) return i.place.by;
      if (i.place.in === undefined) return null;
      i = this.get(i.place.in);
    }
    return null;
  }

  weight(item) {
    const d = ITEMS.get(item.def);
    let kg = d.kg * item.n;
    for (const [ammo, n] of item.rounds ?? []) kg += ITEMS.get(ammo).kg * n;
    if (item.chamber) kg += ITEMS.get(item.chamber).kg;
    return kg;
  }

  load(person) {
    let kg = 0;
    for (const i of this.ownedBy(person)) kg += this.weight(i);
    return kg;
  }
}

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
  const hd = ITEMS.get(holder.def), d = ITEMS.get(item.def);
  const grid = hd.grids?.[g];
  if (!grid) return false;
  const [w, h] = cellsOf(d, turned);
  if (x < 0 || y < 0 || x + w > grid[0] || y + h > grid[1]) return false;
  for (const o of items.inGrid(holder, g)) {
    if (o === item) continue;
    const [ow, oh] = cellsOf(ITEMS.get(o.def), o.place.r);
    if (x < o.place.x + ow && o.place.x < x + w && y < o.place.y + oh && o.place.y < y + h) return false;
  }
  return true;
}

/** Whether `inner` is, or holds, `item`: a bag cannot go into itself. */
function within(items, item, inner) {
  let i = inner;
  for (let n = 0; i && n < 8; n++) {
    if (i === item) return true;
    i = i.place?.in !== undefined ? items.get(i.place.in) : null;
  }
  return false;
}

/** The first free place for an item in a holder's grids, or null. */
export function room(items, item, holder) {
  const d = ITEMS.get(item.def), grids = ITEMS.get(holder.def).grids ?? [];
  if (d.kind === 'furniture' || within(items, item, holder)) return null;
  if (d.kind === 'carry' && items.where((p) => p.in === item.id).length > 0) return null;
  for (let g = 0; g < grids.length; g++) {
    for (const r of d.cells[0] === d.cells[1] ? [false] : [false, true]) {
      for (let y = 0; y < grids[g][1]; y++) {
        for (let x = 0; x < grids[g][0]; x++) if (fits(items, item, holder, g, x, y, r)) return { at: 'grid', in: holder.id, g, x, y, r };
      }
    }
  }
  return null;
}

/** The things on a person that hold others, likeliest pocket first. */
export function holders(items, person) {
  const order = { rig: 0, carrier: 1, legs: 2, coat: 3, top: 4, pack: 5 };
  return Object.entries(person.worn)
    .filter(([slot, id]) => id && order[slot] !== undefined && items.get(id) && ITEMS.get(items.get(id).def).grids?.length)
    .sort((a, b) => order[a[0]] - order[b[0]])
    .map(([, id]) => items.get(id));
}

/** Puts an item away on a person, merging heaps. Returns whether it had room. */
export function stow(world, person, item, { packFirst = false } = {}) {
  const { items } = world;
  const d = ITEMS.get(item.def);
  if (d.heap) {
    for (const o of items.ownedBy(person)) {
      if (o === item || o.def !== item.def || o.place.at !== 'grid') continue;
      const n = Math.min(item.n, d.heap - o.n);
      o.n += n;
      item.n -= n;
      if (item.n <= 0) {
        lift(world, item);
        items.drop(item);
        return true;
      }
    }
  }
  const list = holders(items, person);
  if (packFirst) list.reverse();
  for (const h of list) {
    const place = room(items, item, h);
    if (place) {
      lift(world, item);
      item.place = place;
      return true;
    }
  }
  return false;
}

/** Takes an item out of whatever refers to it by id. */
export function lift(world, item) {
  const p = item.place;
  if (!p) return;
  if (p.by !== undefined) {
    const who = world.person(p.by);
    if (who) {
      if (p.at === 'worn' && who.worn[p.slot] === item.id) delete who.worn[p.slot];
      if (p.at === 'hands' && who.hands === item.id) {
        who.hands = null;
        who.held = null;
      }
      if (p.at === 'sling' && who.slots[p.n] === item.id) who.slots[p.n] = null;
    }
  }
  if (p.at === 'mag') items(world, p.in).mag = null;
  if (p.at === 'part') delete items(world, p.in).parts[p.socket];
  item.place = null;
}

const items = (world, id) => world.items.get(id) ?? {};

export function dropAt(world, item, x, y) {
  lift(world, item);
  const a = world.rng.range(0, Math.PI * 2);
  item.place = { at: 'floor', x, y, a };
}

export function wear(world, person, item) {
  const d = ITEMS.get(item.def);
  if (!d.slot || d.slot === 'plate' || d.slot === 'side') return refuse('not worn');
  if (person.worn[d.slot]) return refuse('something is already worn there');
  if (d.slot === 'hat' && person.worn.head) return refuse('a helmet is in the way');
  lift(world, item);
  person.worn[d.slot] = item.id;
  item.place = { at: 'worn', by: person.id, slot: d.slot };
  return OK;
}

const OK = { ok: true };
const refuse = (why) => ({ ok: false, why });

/** What a person can get at: their own things, the floor near, open stores. */
export function canReach(world, person, item) {
  const own = world.items.owner(item);
  if (own === person.id) return true;
  if (own !== null) {
    const who = world.person(own);
    return !!who && who.state !== 'up' && near(world, person, who.x, who.y);
  }
  let i = item;
  while (i?.place?.in !== undefined) i = world.items.get(i.place.in);
  const p = i?.place;
  return !!p && (p.at === 'floor' || p.at === 'fixture') && near(world, person, p.x, p.y);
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
 * its owner's checks made: floor, grid, worn, hands, sling, part, mag, plate,
 * or { at: 'any' } for wherever it goes on the person.
 */
export function move(world, person, item, to) {
  const { items: all } = world;
  const d = ITEMS.get(item.def);
  if (!canReach(world, person, item)) return refuse('out of reach');
  if (d.paper && to.at === 'floor') return refuse('it stays inside your jacket');
  if (person.task) return refuse('hands are busy');
  switch (to.at) {
    case 'floor':
      dropAt(world, item, person.x + Math.cos(person.face) * 0.5, person.y + Math.sin(person.face) * 0.5);
      break;
    case 'grid': {
      const holder = all.get(to.in);
      if (!holder || !canReach(world, person, holder)) return refuse('out of reach');
      if (within(all, item, holder)) return refuse('it cannot go inside itself');
      if (d.kind === 'carry' && all.where((p) => p.in === item.id).length > 0) return refuse('empty it first');
      if (!fits(all, item, holder, to.g, to.x, to.y, to.r)) {
        const on = all.inGrid(holder, to.g).find((o) => {
          const [w, h] = cellsOf(ITEMS.get(o.def), o.place.r);
          return to.x >= o.place.x && to.x < o.place.x + w && to.y >= o.place.y && to.y < o.place.y + h;
        });
        return on && on !== item ? combine(world, person, item, on) : refuse('no room there');
      }
      lift(world, item);
      item.place = { at: 'grid', in: holder.id, g: to.g, x: to.x, y: to.y, r: !!to.r };
      break;
    }
    case 'worn': {
      const r = wear(world, person, item);
      if (!r.ok) return r;
      break;
    }
    case 'hands': {
      if (d.kind === 'furniture') return refuse('too big to hold');
      if (person.hands) return refuse('hands are full');
      lift(world, item);
      hold(world, person, item);
      break;
    }
    case 'sling':
      if (d.kind !== 'gun') return refuse('only a gun is slung');
      if (person.slots[to.n]) return refuse('that sling is taken');
      if (to.n === 2 && d.long) return refuse('the holster takes a pistol');
      lift(world, item);
      person.slots[to.n] = item.id;
      item.place = { at: 'sling', by: person.id, n: to.n };
      break;
    case 'on': {
      const target = all.get(to.item);
      if (!target || !canReach(world, person, target)) return refuse('out of reach');
      return combine(world, person, item, target);
    }
    default:
      if (d.slot && !person.worn[d.slot] && wear(world, person, item).ok) break;
      if (d.kind === 'gun') {
        const n = d.long ? [0, 1].find((k) => !person.slots[k]) : person.slots[2] ? undefined : 2;
        if (!person.hands && !stowed(person)) return move(world, person, item, { at: 'hands' });
        if (n !== undefined) return move(world, person, item, { at: 'sling', n });
      }
      if (stow(world, person, item, { packFirst: d.kind !== 'magazine' && d.kind !== 'grenade' })) break;
      if (!person.hands) return move(world, person, item, { at: 'hands' });
      return refuse('no room');
  }
  world.emit({ kind: 'cloth', x: person.x, y: person.y, z: 1, by: person.id });
  refresh(world, person);
  return OK;
}

const stowed = (person) => person.slots.some(Boolean);

/** One thing put to another: heaps, rounds to a feed, a part, a plate. */
export function combine(world, person, item, on) {
  const d = ITEMS.get(item.def), o = ITEMS.get(on.def);
  if (item === on) return refuse('no room there');
  if (d.heap && item.def === on.def) {
    const n = Math.min(item.n, d.heap - on.n);
    if (n <= 0) return refuse('that heap is full');
    on.n += n;
    item.n -= n;
    if (item.n <= 0) {
      lift(world, item);
      world.items.drop(item);
    }
    return OK;
  }
  if (d.kind === 'ammo' && (o.kind === 'magazine' || (o.kind === 'gun' && o.holds))) {
    if (d.cartridge !== o.cartridge) return refuse('wrong cartridge');
    const n = Math.min(item.n, (o.rounds ?? o.holds) - count(on));
    if (n <= 0) return refuse('it is full');
    person.task = { kind: 'load', item: on.id, from: item.id, left: n, t: 0, time: 0.35, slow: 0.7 };
    return OK;
  }
  if (d.kind === 'magazine' && o.kind === 'gun') {
    if (d.family !== o.family || d.cartridge !== o.cartridge) return refuse('it does not fit that gun');
    if (on.mag) return refuse('a magazine is seated');
    lift(world, item);
    on.mag = item.id;
    item.place = { at: 'mag', in: on.id };
    world.emit({ kind: 'handled', what: 'magIn', x: person.x, y: person.y, z: 1.2, by: person.id });
    return OK;
  }
  if (d.kind === 'part' && o.kind === 'gun') {
    const socket = Object.keys(o.sockets).find((s) => o.sockets[s] === d.fits && !on.parts[s]);
    if (!socket) return refuse(Object.values(o.sockets).includes(d.fits) ? 'that mount is taken' : 'it does not fit that gun');
    lift(world, item);
    on.parts[socket] = item.id;
    item.place = { at: 'part', in: on.id, socket };
    refresh(world, person);
    return OK;
  }
  if ((d.slot === 'plate' || d.slot === 'side') && o.plates) {
    const kept = world.items.where((p) => p.at === 'plate' && p.in === on.id);
    const n = d.slot === 'plate' ? [0, 1].find((k) => !kept.some((i) => i.place.n === k)) : [2, 3].find((k) => k < o.plates && !kept.some((i) => i.place.n === k));
    if (n === undefined) return refuse('no plate pocket is free');
    lift(world, item);
    item.place = { at: 'plate', in: on.id, n };
    return OK;
  }
  if (o.grids) {
    const place = room(world.items, item, on);
    if (!place) return refuse('no room in it');
    lift(world, item);
    item.place = place;
    return OK;
  }
  return refuse('no room there');
}

/** Splits a heap in two; the new half goes beside it. */
export function split(world, person, item) {
  if (!ITEMS.get(item.def).heap || item.n < 2) return refuse('nothing to split');
  if (!canReach(world, person, item)) return refuse('out of reach');
  const half = world.items.make(item.def, { n: Math.floor(item.n / 2) });
  const holder = item.place.in !== undefined ? world.items.get(item.place.in) : null;
  const place = holder ? room(world.items, half, holder) : { ...item.place, x: item.place.x + 0.15 };
  if (!place) {
    world.items.drop(half);
    return refuse('no room for the other half');
  }
  item.n -= half.n;
  half.place = place;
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
  world.emit({ kind: 'handled', what: 'roundIn', x: person.x, y: person.y, z: 1, by: person.id });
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
  person.hands = item.id;
  item.place = { at: 'hands', by: person.id };
  refresh(world, person);
}

/** A gun's figures with its parts counted. */
export function figures(world, gun) {
  const d = ITEMS.get(gun.def);
  const f = { quiet: d.quiet ? 26 : 0, length: d.length, recoil: 1, moa: d.moa, ready: 1, sway: 1, aim: 1, mps: 1, rate: 1, zoom: 1, rest: 1, flash: 1, loud: 0, light: 0, laser: 0 };
  for (const id of Object.values(gun.parts)) {
    const part = world.items.get(id);
    if (!part) continue;
    for (const [k, v] of Object.entries(ITEMS.get(part.def).does)) {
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
  person.ears = 0;
  for (const id of Object.values(person.worn)) {
    const i = world.items.get(id);
    if (i) person.ears = Math.max(person.ears, ITEMS.get(i.def).ears ?? 0);
  }
  const item = person.hands ? world.items.get(person.hands) : null;
  if (!item) {
    person.hands = null;
    person.held = null;
    return;
  }
  const d = ITEMS.get(item.def);
  if (d.kind === 'gun') {
    const f = figures(world, item);
    const barrel = Math.max(0.1, f.length * (d.shape === 'bullpup' ? 0.72 : d.long ? 0.6 : 0.8));
    person.held = { item: item.id, long: d.long, barrel, support: d.long ? Math.min(0.38, barrel * 0.62) : 0.05, shape: d.shape, f, kg: world.items.weight(item) + (item.mag ? world.items.weight(world.items.get(item.mag)) : 0) };
  } else person.held = { item: item.id, long: d.kind === 'melee', barrel: d.length ?? 0.15, support: 0.15, shape: d.kind, f: null, kg: d.kg };
}

/** Whether an action fires straight from its feed, chambering nothing. */
export const chamberless = (action) => action === 'open' || action === 'belt' || action === 'revolver' || action === 'break';
