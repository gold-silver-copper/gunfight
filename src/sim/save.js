// A world as plain data and back. Everything but its ground, the walking grid
// and the mode's own hooks is kept as it is, every pointer and all, so a fight
// goes on exactly where it stopped.

import { World } from './world.js';
import { Items } from './items.js';
import { Rng, hash } from '../core/rng.js';
import { ITEMS } from '../data/catalogue.js';

/** Changes whenever an item is added, dropped or changed. */
export const CONTENT = hash(...[...ITEMS.values()].map((d) => JSON.stringify(d)));

const SKIP = new Set(['source', 'changes', 'moving', 'paint', 'nav', 'onInteract', 'probe', 'vox', 'rng', 'events', 'sounds', 'order', 'lit', 'ground', 'roof']);

/** All of a world that moves. Its ground is kept apart, as tiles. */
export function pack(world) {
  const kept = Object.fromEntries(Object.entries(world).filter(([k]) => !SKIP.has(k)));
  return structuredClone({ ...kept, rng: world.rng.s });
}

/** And back, onto the same ground. */
export function unpack(data, { vox, ground, roof }) {
  const kept = structuredClone(data);
  const world = Object.assign(Object.create(World.prototype), kept, { vox, ground, roof, events: [], sounds: [], onInteract: null, probe: null });
  world.items = Object.assign(new Items(), kept.items);
  world.rng = new Rng(kept.rng);
  world.ready();
  return world;
}
