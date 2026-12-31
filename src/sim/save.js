// A world as plain data and back. Everything but the walking grid and the
// mode's own hooks is kept, so a fight goes on exactly where it stopped. In a
// save, items and people are pointed at by number.

import { World } from './world.js';
import { Items } from './items.js';
import { RES, Voxels } from './voxels.js';
import { Rng, hash } from '../core/rng.js';
import { ITEMS } from '../data/catalogue.js';

export const FORMAT = 2;
/** Changes whenever an item is added, dropped or changed. */
export const CONTENT = hash(...[...ITEMS.values()].map((d) => JSON.stringify(d)));

const SKIP = new Set(['nav', 'onInteract', 'probe', 'vox', 'rng', 'events', 'sounds']);

/** The moving part of a world, for grounds whose matter is kept separately. */
export function packState(world) {
  const out = {};
  for (const [k, v] of Object.entries(world)) if (!SKIP.has(k) && k !== 'ground' && k !== 'roof') out[k] = v;
  out.rng = world.rng.s;
  return number(structuredClone(out), world.vox);
}

export function pack(world) {
  const out = {};
  for (const [k, v] of Object.entries(world)) if (!SKIP.has(k)) out[k] = v;
  const v = world.vox;
  out.vox = { w: v.w, h: v.h, index: v.index, store: v.store.slice(0, v.used * 512), used: v.used, free: v.free, edits: v.edits };
  out.rng = world.rng.s;
  return number(structuredClone(out));
}

export function unpack(data) {
  const kept = unnumber(structuredClone(data));
  const world = Object.create(World.prototype);
  Object.assign(world, kept);
  const { w, h, ...vox } = kept.vox;
  world.vox = Object.assign(new Voxels(w, h, 1), vox, { dirty: new Set(), columns: new Set() });
  world.items = Object.assign(new Items(), kept.items);
  world.rng = new Rng(kept.rng);
  world.events = [];
  world.sounds = [];
  world.onInteract = null;
  world.probe = null;
  world.ready();
  return world;
}

/** Everything in a world that points at an item, bar where items are: [object, key]. */
export function* links(world) {
  const all = function* (o, keys = Object.keys(o ?? {})) { for (const k of keys) if (o?.[k] !== undefined) yield [o, k]; };
  for (const i of world.items.list.values()) {
    yield* all(i, ['mag']);
    yield* all(i.parts);
  }
  for (const p of world.people) {
    yield* all(p, ['hands', 'lastGun']);
    yield* all(p.slots);
    yield* all(p.worn);
    for (const t of [p.task, p.intent.act]) {
      yield* all(t, ['item', 'from', 'next']);
      yield* all(t?.to, ['item', 'in']);
    }
  }
  for (const door of world.doors) yield* all(door, ['grenade']);
  for (const t of world.thrown) yield [t, 'item'];
}

/** How many bricks a kept world is across, from its size in metres. */
const bricksOf = ({ w, h }) => ({ bx: Math.round((w * RES) / 8), by: Math.round((h * RES) / 8) });

/** Turns what a world's copy points at into numbers. */
function number(world, vox = world.vox) {
  for (const i of world.items.list.values()) {
    const { in: on, ...rest } = i.place ?? {};
    if (on) i.place = { ...rest, [on.worn ? 'by' : 'in']: on.id };
  }
  for (const t of world.thrown) t.def = t.item.def;
  for (const p of world.people) if (p.held) p.held.item = p.hands.id;
  for (const [o, k] of links(world)) o[k] = o[k]?.id ?? null;
  const { player, asking, loosened, squads, ...rest } = world;
  // Kept as voxels, every one of the bricks still to be asked about.
  const { bx, by } = bricksOf(vox), cells = [];
  for (const b of new Set([...loosened, ...(asking ? [...asking.bricks, ...[...asking.starts, ...asking.seen.keys()].map((n) => Math.floor(n / 256))] : [])])) {
    for (let i = 0; i < 512; i++) cells.push([(b % bx) * 8 + (i & 7), (Math.floor(b / bx) % by) * 8 + ((i >> 3) & 7), Math.floor(b / (bx * by)) * 8 + (i >> 6)]);
  }
  return { ...rest, ...(squads.length > 0 && { squads }), loosened: cells, playerId: player?.id ?? null };
}

/** And back. */
function unnumber({ playerId, ...world }) {
  const item = (id) => world.items.list.get(id) ?? null, person = (id) => world.people.find((p) => p.id === id) ?? null;
  for (const [o, k] of links(world)) o[k] = item(o[k]);
  for (const i of world.items.list.values()) {
    const { by, ...rest } = i.place ?? {};
    if (by !== undefined) i.place = { ...rest, in: person(by) };
    else if (rest.in !== undefined) i.place.in = rest.at === 'door' ? world.doors.find((d) => d.id === rest.in) : item(rest.in);
  }
  const { bx, by } = bricksOf(world.vox);
  for (const p of world.people) {
    // In a build before this one those who got away were out of the fight for good.
    if (p.escaped) p.surrendered = true;
    delete p.escaped;
  }
  const loosened = new Set(world.loosened.map(([x, y, z]) => (x >> 3) + bx * ((y >> 3) + by * (z >> 3))));
  return { squads: [], ...world, loosened, asking: null, player: person(playerId) };
}

/** Says why a saved journey cannot be opened, or '' if it can. */
export function refused(data) {
  if (!data || typeof data !== 'object') return 'there is no saved journey';
  if (data.format !== FORMAT) return 'it was saved by another version of the game';
  if (data.content !== CONTENT) return 'the game\'s items have changed since it was saved';
  if (!Array.isArray(data.storeys) || data.storeys.length === 0) return 'the save is damaged';
  if (!(data.day >= 1 && data.day <= 10)) return 'the save is damaged';
  return '';
}
