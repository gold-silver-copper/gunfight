// Crossing between grounds. A journey issues fresh numbers each day; a
// region has one clock and keeps the same numbers on both sides of a road.

import { STORES } from './body.js';
import { put, refresh } from './items.js';

const BODY = ['hp', ...STORES, 'wounds', 'limbs', 'state', 'quick', 'stance', 'torch', 'crouch'];

/** Takes someone and everything on them off a ground. */
export function depart(from, p, items = from.items.ownedBy(p)) {
  from.people.splice(from.people.indexOf(p), 1);
  // Nobody takes along what they have hold of.
  p.grip = null;
  for (const i of items) from.items.list.delete(i.id);
  if (!items.includes(p.lastGun)) p.lastGun = null;
  return items;
}

/** Puts their kit back on the same person, or on a new day's copy. */
export function bring(to, p, items, old = p) {
  for (const i of items) {
    if (old === p) to.items.list.set(i.id, i);
    else {
      to.items.admit(i);
      if (i.next) i.next = 0;
      if (i.place.in === old) put(i, { ...i.place, in: p });
    }
  }
  refresh(to, p);
}

export function carry(from, to, at) {
  const old = from.player, items = depart(from, old);
  const me = to.add({ team: 'player', x: at.x, y: at.y, player: true, look: old.look });
  for (const k of BODY) me[k] = old[k];
  me.lastGun = old.lastGun;
  bring(to, me, items, old);
  for (const w of me.wounds) w.at = 0;
  return me;
}
