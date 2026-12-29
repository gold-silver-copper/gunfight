// A world as plain data and back. Everything but the walking grid and the
// mode's own hooks is kept, so a fight goes on exactly where it stopped.

import { World } from './world.js';
import { Items } from './items.js';
import { Voxels } from './voxels.js';
import { Rng, hash } from '../core/rng.js';
import { ITEMS } from '../data/catalogue.js';

export const FORMAT = 3;
/** The format before, in which items knew each other by number. */
const NUMBERED = 2;
/** Changes whenever an item is added, dropped or changed. */
export const CONTENT = hash(...[...ITEMS.values()].map((d) => JSON.stringify(d)));

const SKIP = new Set(['nav', 'onInteract', 'probe', 'vox', 'rng', 'events', 'sounds']);

export function pack(world) {
  const out = {};
  for (const [k, v] of Object.entries(world)) if (!SKIP.has(k)) out[k] = v;
  const v = world.vox;
  out.vox = { w: v.w, h: v.h, index: v.index, store: v.store.slice(0, v.used * 512), used: v.used, free: v.free, edits: v.edits };
  out.rng = world.rng.s;
  return structuredClone(out);
}

export function unpack(data, format = FORMAT) {
  const kept = structuredClone(data);
  if (format === NUMBERED) unnumber(kept);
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

/** Makes a world kept in the numbered format what one is kept as now. */
function unnumber(world) {
  const item = (id) => world.items.list.get(id) ?? null, person = (id) => world.people.find((p) => p.id === id) ?? null;
  const each = (o) => { for (const k of Object.keys(o)) o[k] = item(o[k]); };
  const goal = (to) => { if (to?.in !== undefined || to?.item !== undefined) to.in = item(to.in ?? to.item); };
  for (const i of world.items.list.values()) {
    if (i.place?.by !== undefined) i.place.in = person(i.place.by);
    else if (i.place?.in !== undefined) i.place.in = item(i.place.in);
    if (i.parts) each(i.parts);
    if (i.mag) i.mag = item(i.mag);
  }
  for (const p of world.people) {
    each(p.worn);
    each(p.slots);
    p.hands = item(p.hands);
    p.lastGun = item(p.lastGun);
    for (const t of [p.task, p.intent.act]) {
      if (!t) continue;
      for (const k of ['item', 'from', 'next']) if (t[k] !== undefined) t[k] = item(t[k]);
      goal(t.to);
    }
  }
  for (const t of world.thrown) t.item = item(t.item);
  world.player = person(world.playerId);
  delete world.playerId;
  world.notes = world.notes.map((n) => n.text);
}

/** Says why a saved journey cannot be opened, or '' if it can. */
export function refused(data) {
  if (!data || typeof data !== 'object') return 'there is no saved journey';
  if (data.format !== FORMAT && data.format !== NUMBERED) return 'it was saved by another version of the game';
  if (data.content !== CONTENT) return 'the game\'s items have changed since it was saved';
  if (!Array.isArray(data.storeys) || data.storeys.length === 0) return 'the save is damaged';
  if (!(data.day >= 1 && data.day <= 10)) return 'the save is damaged';
  return '';
}
