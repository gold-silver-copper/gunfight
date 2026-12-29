// A world as plain data and back. Everything but the walking grid and the
// mode's own hooks is kept, so a fight goes on exactly where it stopped.

import { World } from './world.js';
import { Items } from './items.js';
import { Voxels } from './voxels.js';
import { Rng } from '../core/rng.js';
import { ITEMS } from '../data/catalogue.js';
import { hash } from '../core/rng.js';

export const FORMAT = 1;
/** Changes whenever an item is added, dropped or changed. */
export const CONTENT = hash(...[...ITEMS.values()].map((d) => JSON.stringify(d)));

const SKIP = new Set(['nav', 'onInteract', 'onEat', 'probe', 'vox', 'items', 'rng', 'events', 'sounds', 'player']);

export function pack(world) {
  const out = {};
  for (const [k, v] of Object.entries(world)) if (!SKIP.has(k)) out[k] = v;
  const v = world.vox;
  out.vox = { w: v.w, h: v.h, index: v.index, store: v.store.slice(0, v.used * 512), used: v.used, free: v.free, edits: v.edits };
  out.items = { list: world.items.list, next: world.items.next };
  out.rng = world.rng.s;
  out.playerId = world.player?.id ?? null;
  return structuredClone(out);
}

export function unpack(data) {
  const kept = structuredClone(data);
  const world = Object.create(World.prototype);
  Object.assign(world, kept);
  const v = Object.create(Voxels.prototype);
  const fresh = new Voxels(kept.vox.w, kept.vox.h, 1);
  Object.assign(v, fresh, { index: kept.vox.index, store: kept.vox.store, used: kept.vox.used, free: kept.vox.free, edits: kept.vox.edits, dirty: new Set(), columns: new Set() });
  world.vox = v;
  world.items = Object.assign(new Items(), kept.items);
  world.rng = new Rng(kept.rng);
  world.events = [];
  world.sounds = [];
  world.onInteract = null;
  world.onEat = null;
  world.probe = null;
  delete world.playerId;
  world.player = world.people.find((p) => p.id === kept.playerId) ?? null;
  world.ready();
  return world;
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
