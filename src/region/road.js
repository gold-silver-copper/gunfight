// A road has the same bearing on both grounds, reversed on the way back.

import { apart } from '../core/math.js';
import { bring, depart } from '../sim/carry.js';
import { idle } from '../sim/people.js';
import { pose } from '../sim/pose.js';
import { links } from '../sim/save.js';

export function gate(w, { dx, dy }) {
  const x = w.w / 2 + dx * (w.w / 2 - 2.6), y = w.h / 2 + dy * (w.h / 2 - 2.6);
  const [a, b] = w.nav.near(x, y, 5);
  return { x: a, y: b };
}

/** Restore just the links inside a traveller, without building a walking grid. */
function unbundle(w, p) {
  const list = new Map();
  for (const i of w.items.list.values()) {
    let root = i;
    while (root.place?.in !== undefined && root.place.at !== 'door') root = w.items.list.get(root.place.in);
    if (root.place?.by === p.id) list.set(i.id, i);
  }
  for (const i of list.values()) {
    const { by, ...place } = i.place;
    i.place = { ...place, in: by === p.id ? p : list.get(place.in) };
  }
  for (const [o, k] of links({ people: [p], items: { list }, doors: [], thrown: [] })) o[k] = list.get(o[k]) ?? null;
  return [...list.values()];
}

/** Take a person off the roster and, if already met, off the ground too. */
export function leave(d, p, awake) {
  if (!awake) d.people.splice(d.people.indexOf(p), 1);
  const w = awake ?? d.kept;
  if (w && !p.kit && p.hands !== undefined) {
    p.kit = depart(w, p, awake ? undefined : unbundle(w, p));
    for (const q of w.squads ?? []) q.of = q.of.filter((id) => id !== p.id);
    if (w.player === p) w.player = null;
    p.intent = idle();
    p.task = p.vault = null;
  }
  p.from = d.n;
  return p;
}

/** Spread those coming in along the verge of their own road. */
export function crossing(w, road) {
  const at = gate(w, road);
  for (let n = 0; n < 18; n++) {
    const by = Math.ceil(n / 2) * (n % 2 ? -1 : 1);
    const near = w.nav.near(at.x - road.dy * by, at.y + road.dx * by, 1);
    const q = near && { x: near[0], y: near[1] };
    if (q && w.people.every((p) => apart(p, q) > 0.85)) return q;
  }
  return at;
}

export function arrive(w, p, { x, y }) {
  w.people.push(p);
  bring(w, p, p.kit);
  delete p.kit;
  delete p.from;
  Object.assign(p, { x, y, z: w.nav.levelAt(x, y), vx: 0, vy: 0, speed: 0, room: -1, face: Math.atan2(w.h / 2 - y, w.w / 2 - x) });
  if (p.mind) Object.assign(p.mind, { home: [x, y], beat: [[w.w / 2, w.h / 2], [x, y]], path: null, goal: null, cover: null, foe: null, order: null });
  pose(w, p);
  return p;
}
