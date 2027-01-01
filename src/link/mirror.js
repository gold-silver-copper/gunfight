// The page's own copy of a session, kept in step by what it is told. Its world
// is a real one, so all that only looks at a world works on it as it is; it
// is never stepped, and what the page wants done is asked of the host.

import { put } from '../sim/items.js';
import { Nav } from '../sim/nav.js';
import { PARTS, idle } from '../sim/people.js';
import { apply } from '../sim/strips.js';
import { World } from '../sim/world.js';

/** Takes news of a list into it: each thing stays the object it was. */
function merge(list, { put: rows, gone }, id = 'id') {
  const left = gone.length > 0 ? list.filter((o) => !gone.includes(o[id])) : list;
  if (rows.length === 0) return left;
  const by = new Map(left.map((o) => [o[id], o]));
  for (const row of rows) {
    const had = by.get(row[id]);
    if (had) Object.assign(had, row);
    else left.push(row);
  }
  return left;
}

/** Someone of whom nothing is known yet. */
const stranger = (id) => ({ id, worn: {}, slots: [null, null, null], hands: null, held: null, task: null, wounds: [], quick: [], intent: idle(), parts: PARTS.map(() => ({ a: [0, 0, 0], b: [0, 0, 0] })) });

export class Mirror {
  /** The ground it opens on, and the first news of it. */
  constructor({ ground: g, ...first }) {
    const w = (this.world = new World({ x: g.x, y: g.y, w: g.w, h: g.h, seed: 0 }));
    Object.assign(w, { ground: g.ground, roof: g.roof, paint: [], nav: new Nav(Object.assign(w.vox, g.vox), g.ground, g.nav) });
    this.take(first);
  }

  get me() {
    return this.world.player;
  }

  /** Takes in one step's news, and the facts of the session. */
  take({ facts, news: n }) {
    const w = this.world, { steps, time, shots, sightVersion, mySight, events, sounds } = n;
    Object.assign(this, facts);
    w.notes.push(...n.notes);
    for (const change of n.changes ?? []) apply(w, change);
    this.takeBricks(n.bricks);
    // After the matter, which counts them anew.
    Object.assign(w, { steps, time, shots, sightVersion, mySight, events, sounds, sky: n.sky ?? w.sky, smokes: n.smokes ?? w.smokes });
    w.vox.edits = n.edits;
    w.doors = merge(w.doors, n.doors);
    w.lamps = merge(w.lamps, n.lamps);
    w.stains = merge(w.stains, n.stains, 'seed');
    if (n.stains.put.length > 0) w.paint.push({ marks: n.stains.put });
    w.pieces = merge(w.pieces, n.pieces);
    for (const key of n.fuel.gone) w.fuel.delete(key);
    for (const row of n.fuel.put) w.fuel.set(row.id, Object.assign(w.fuel.get(row.id) ?? {}, row));
    this.takePeople(n.people, n.items);
    for (const row of n.thrown.put) if ('item' in row) row.item = w.items.get(row.item);
    w.thrown = merge(w.thrown, n.thrown);
    w.stores = w.stores.filter((i) => !n.stores.gone.includes(i.id)).concat(n.stores.put.map(({ id }) => w.items.get(id)));
  }

  takeBricks(bricks) {
    if (!bricks) return;
    const { vox, nav } = this.world;
    let k = 0;
    bricks.at.forEach((b, n) => {
      vox.brick(b, bricks.is[n], bricks.is[n] > 0 ? bricks.cells.subarray(k * 512, ++k * 512) : null);
    });
    nav.follow();
  }

  takePeople({ everyone, put: rows, parts, player, mine }, items) {
    const w = this.world, were = new Map(w.people.map((p) => [p.id, p])), by = new Map(everyone.map((id) => [id, were.get(id) ?? stranger(id)]));
    w.people = [...by.values()];
    w.player = by.get(player) ?? null;
    // Putting a thing somewhere moves the hands that had it, so what is told of them comes after.
    this.takeItems(items);
    for (const row of rows) Object.assign(by.get(row.id), row);
    if (w.player) Object.assign(w.player, mine);
    w.people.forEach((p, n) => p.parts.forEach((c, k) => {
      const at = n * 90 + k * 6;
      for (let j = 0; j < 3; j++) { c.a[j] = parts[at + j]; c.b[j] = parts[at + 3 + j]; }
    }));
  }

  takeItems({ put: rows, gone }) {
    const w = this.world, { list } = w.items;
    // Every thing first, then where each is: one may be in another.
    for (const { id } of rows) if (!list.has(id)) list.set(id, { id, place: null, mag: null, parts: {} });
    for (const { place, ...facts } of rows) {
      const i = Object.assign(list.get(facts.id), facts);
      if (place === undefined) continue;
      const { by, in: on, ...rest } = place ?? {};
      put(i, by !== undefined ? { ...rest, in: w.person(by) } : on !== undefined ? { ...rest, in: rest.at === 'door' ? w.doors.find((d) => d.id === on) : list.get(on) } : place);
    }
    for (const id of gone) w.items.drop(list.get(id));
  }
}
