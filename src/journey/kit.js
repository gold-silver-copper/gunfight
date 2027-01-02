// What goes along from one day to the next: a body, and all that is on it.

import { put, refresh } from '../sim/items.js';

/** What a night mends: hit points, and how much of a hurt limb is still hurt. What a wound left open costs by morning, each and at most. */
const RESTED = 30, LEFT = 0.35, OPEN = 9, OPEN_MOST = 30;

/** Everything of someone that is worth keeping, as plain data. Things still point at each other, and at `p` for what is on them. */
export function pack(world, p) {
  const { look, hp, limbs, wounds, quick } = p;
  return { p, body: { look, hp, limbs: { ...limbs }, wounds: wounds.map((w) => ({ ...w })), quick: [...quick] }, items: world.items.ownedBy(p) };
}

/** A night's rest. Whoever did not see to a wound pays for it. */
export function rested({ body, ...more }) {
  const open = body.wounds.filter((w) => w.open && !w.tied).length, limbs = Object.fromEntries(Object.entries(body.limbs).map(([k, v]) => [k, v * LEFT]));
  return { ...more, body: { ...body, limbs, wounds: [], hp: Math.max(5, Math.min(100, body.hp + RESTED - Math.min(OPEN_MOST, open * OPEN))) } };
}

/** Puts what was kept on somebody new to a ground. Numbers are this ground's own. */
export function unpack(world, me, { p, body, items }) {
  Object.assign(me, body);
  for (const i of items) {
    i.id = world.items.next++;
    world.items.list.set(i.id, i);
    // What was on them is put on again, so hands and slings know of it.
    if (i.place.in === p) {
      const place = { ...i.place, in: me };
      i.place = null;
      put(i, place);
    }
  }
  refresh(world, me);
}
