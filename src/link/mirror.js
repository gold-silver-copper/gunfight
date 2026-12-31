// The page's own copy of a session, kept in step by what it is told. Its world
// is a real one, so all that only looks at a world works on it as it is; it
// is never stepped, and what the page wants done is asked of the host.

import { put } from '../sim/items.js';
import { Nav } from '../sim/nav.js';
import { PARTS, idle } from '../sim/people.js';
import { apply } from '../sim/strips.js';
import { World } from '../sim/world.js';

export class Mirror {
  constructor(opening) {
    this.open(opening);
  }

  get me() {
    return this.world.player;
  }

  prompt() {
    return this.said.prompt;
  }

  /** Comes to a ground: the one it opens on, or another. */
  open({ ground: g, news }) {
    const w = new World({ x: g.x, y: g.y, w: g.w, h: g.h, seed: 0 }), { vox } = w;
    Object.assign(w, { ground: g.ground, roof: g.roof, sky: g.sky, stains: g.stains });
    Object.assign(vox, g.vox);
    w.nav = new Nav(vox, g.nav);
    w.paint = [];
    this.world = w;
    this.doors = new Map();
    this.take(news);
    w.stores = g.stores.map((id) => w.items.get(id));
  }

  /** Takes in one step's news. */
  take({ said, news: n }) {
    const w = this.world;
    this.said = said;
    Object.assign(this, said.facts);
    const { steps, time, shots, sightVersion, mySight, notes, events, sounds } = n;
    Object.assign(w, { steps, time, shots, mySight, events, sounds });
    if (n.sky) w.sky = n.sky;
    w.notes.push(...notes);
    if (n.changes) this.takeStrip(n);
    else for (const e of events) if (e.kind === 'stain') w.stains.push({ ...e, kind: e.mark });
    this.takeBricks(n.bricks);
    w.vox.edits = n.edits;
    w.sightVersion = sightVersion;
    for (const d of n.doors) {
      const had = this.doors.get(d.id);
      if (had) Object.assign(had, d);
      else {
        this.doors.set(d.id, d);
        w.doors.push(d);
      }
    }
    this.takeThings(n.people, n.items);
    if (n.edge) for (const id of n.edge.add) w.stores.push(w.items.get(id));
    for (const l of n.lamps) {
      const had = w.lamps.find((q) => q.id === l.id);
      if (had) Object.assign(had, l);
      else w.lamps.push(l);
    }
    w.pieces = this.same(w.pieces, n.pieces);
    w.thrown = this.same(w.thrown, n.thrown).map((t) => Object.assign(t, { item: w.items.get(t.item?.id ?? t.item) }));
    if (n.smokes) w.smokes = n.smokes;
    if (n.fuel) {
      for (const key of n.fuel.gone) w.fuel.delete(key);
      for (const [key, f] of n.fuel.out) w.fuel.set(key, f);
    }
  }

  takeStrip({ changes, edge, stains, things }) {
    const w = this.world;
    for (const change of changes) apply(w, change);
    if (edge) {
      for (const id of edge.doors) this.doors.delete(id);
      for (const name of ['doors', 'lamps', 'things', 'stores']) {
        const gone = new Set(edge[name]);
        w[name] = w[name].filter((o) => !gone.has(o.id));
      }
    }
    if (things.length) {
      const by = new Map(w.things.map((t) => [t.id, t]));
      for (const t of things) {
        if (by.has(t.id)) Object.assign(by.get(t.id), t);
        else w.things.push(t);
      }
    }
    if (stains) {
      const gone = new Set(stains.gone);
      if (gone.size) w.stains = w.stains.filter((_, i) => !gone.has(i));
      w.stains.push(...stains.add);
      // Fresh marks are painted from events. Restored marks have no event.
      const fresh = new Set(w.events.filter((e) => e.kind === 'stain').map((e) => e.seed));
      const marks = stains.add.filter((m) => !fresh.has(m.seed));
      if (marks.length) w.paint.push({ marks });
    }
  }

  /** A list as told, each thing in it the object it was before. */
  same(had, told) {
    return told.map(({ boxes, ...t }) => {
      const old = had.find((q) => q.id === t.id);
      return old ? Object.assign(old, t) : { ...t, boxes };
    });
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

  takeThings(people, items) {
    const w = this.world, { list } = w.items;
    const were = new Map(w.people.map((p) => [p.id, p]));
    w.people = people.out.map(({ id }) => were.get(id) ?? { id, worn: {}, slots: [null, null, null], hands: null, held: null, task: null, wounds: [], quick: [], intent: idle(), parts: PARTS.map(() => ({ a: [0, 0, 0], b: [0, 0, 0] })) });
    const by = new Map(w.people.map((p) => [p.id, p]));
    w.player = by.get(people.player) ?? null;
    // Every thing first, then where each is: one may be in another.
    for (const i of items.out) if (!list.has(i.id)) list.set(i.id, { id: i.id, def: i.def, place: null, mag: null, parts: {} });
    for (const { moved, place, ...facts } of items.out) {
      const i = Object.assign(list.get(facts.id), facts), { by: who, in: on, ...rest } = place ?? {};
      if (moved) put(i, place && (who !== undefined ? { ...rest, in: by.get(who) } : on !== undefined ? { ...rest, in: rest.at === 'door' ? this.doors.get(on) : list.get(on) } : rest));
    }
    for (const id of items.gone) w.items.drop(list.get(id));
    people.out.forEach(({ fallen, ...more }, n) => {
      const p = Object.assign(w.people[n], more);
      if (fallen !== undefined) p.ragdoll = fallen;
      p.parts.forEach((c, k) => {
        const at = n * 90 + k * 6;
        for (let j = 0; j < 3; j++) { c.a[j] = people.parts[at + j]; c.b[j] = people.parts[at + 3 + j]; }
      });
    });
  }
}
