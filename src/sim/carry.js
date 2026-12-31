// Crossing between grounds: a region has one clock and keeps the same numbers
// on both sides of a road.

import { refresh } from './items.js';

/** Takes someone and everything on them off a ground. */
export function depart(from, p, items = from.items.ownedBy(p)) {
  from.people.splice(from.people.indexOf(p), 1);
  // Nobody takes along what they have hold of.
  p.grip = null;
  for (const i of items) from.items.list.delete(i.id);
  if (!items.includes(p.lastGun)) p.lastGun = null;
  return items;
}

/** Puts them and their kit on another. */
export function bring(to, p, items) {
  for (const i of items) to.items.list.set(i.id, i);
  refresh(to, p);
}
