// Leaving a ground and coming to it: whoever goes keeps the same numbers
// on both sides of a road.

import { refresh } from './items.js';

/** Takes someone and everything on them off a ground. */
export function depart(from, p) {
  const items = from.items.ownedBy(p);
  from.people.splice(from.people.indexOf(p), 1);
  for (const q of from.squads) q.of = q.of.filter((id) => id !== p.id);
  // Nobody takes along what they have hold of.
  p.grip = null;
  for (const i of items) from.items.list.delete(i.id);
  if (!items.includes(p.lastGun)) p.lastGun = null;
  return items;
}

/** Puts them and their kit on another. */
export function bring(to, p, items) {
  to.people.push(p);
  for (const i of items) to.items.list.set(i.id, i);
  refresh(to, p);
}
