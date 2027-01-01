// What the page is told of a world: the ground whole when it is come to, then
// after each step only what has changed since it was last told.

import { boxes } from '../sim/bodies.js';
import { STORES } from '../sim/body.js';
import { count } from '../sim/items.js';

/** How each of these is read off a thing: by its own name. */
const own = (...keys) => Object.fromEntries(keys.map((k) => [k, (o) => o[k]]));

/**
 * What the page knows of one kind of thing, by its `id`. This alone says what
 * is news: what is listed and not known is told whole, `once` and all; what is
 * known, by those of its `keys` that have changed; and what is no longer
 * listed is gone, and forgotten here as it is there.
 */
class Known {
  constructor(once, keys, id = 'id') {
    Object.assign(this, { once: Object.entries(once), keys: Object.entries(keys), id, by: new Map() });
  }

  /** What is new of one thing, or null. */
  of(o) {
    const id = o[this.id];
    let had = this.by.get(id), row = null;
    if (!had) {
      this.by.set(id, (had = {}));
      row = { [this.id]: id };
      for (const [k, read] of this.once) row[k] = read(o);
    }
    for (const [k, read] of this.keys) {
      const v = read(o);
      if (had[k] !== v) (row ??= { [this.id]: id })[k] = had[k] = v;
    }
    return row;
  }

  /** What of these is news: { put, gone }. */
  news(list) {
    const put = [], gone = [];
    for (const o of list) {
      const row = this.of(o);
      if (row) put.push(row);
    }
    // All that is listed is known by now, so there is more only if something has gone.
    if (this.by.size > list.length) {
      const here = new Set(list.map((o) => o[this.id]));
      for (const id of this.by.keys()) if (!here.has(id)) { this.by.delete(id); gone.push(id); }
    }
    return { put, gone };
  }
}

/** A place with who or what it is on by number. */
const numbered = (place) => {
  const { in: on, ...rest } = place ?? {};
  return on ? { ...rest, [on.worn ? 'by' : 'in']: on.id } : place;
};
/** The player's own, besides what is told of anyone. */
const MINE = ['hp', ...STORES, 'deaf', 'load', 'stance', 'speed', 'ears', 'ready', 'quick', 'killedBy', 'wounds', 'limbs', 'recoil', 'needs'];

export class Teller {
  constructor(world) {
    this.world = world;
    this.people = new Known({}, { ...own('x', 'y', 'z', 'face', 'aimX', 'aimY', 'state', 'crouch', 'lean', 'vis', 'torch', 'surrendered', 'hold', 'held', 'carry', 'look', 'kind', 'team'), ragdoll: (p) => !!p.ragdoll });
    // Rounds are counted, as a feed changes in place.
    this.items = new Known(own('def'), { ...own('n', 'chamber', 'uses', 'wear', 'clean', 'mode', 'cocked', 'loose', 'place', 'trade', 'keeper', 'owes', 'owed'), rounds: count });
    this.doors = new Known(own('x', 'y', 'a', 'length', 'kind', 'm', 'w', 'h'), own('swing', 'speed', 'gone', 'version'));
    this.lamps = new Known(own('x', 'y', 'z', 'kind', 'power'), own('on'));
    this.stores = new Known({}, {});
    this.fuel = new Known(own('r'), own('x', 'y', 'gone'));
    this.stains = new Known(own('x', 'y', 'r', 'kind', 'smear', 'm'), {}, 'seed');
    this.pieces = new Known({ boxes: (p) => boxes(p.cells) }, own('x', 'y', 'z', 'q'));
    this.thrown = new Known({ item: (t) => t.item.id }, own('x', 'y', 'z', 'spin'));
    this.last = {};
  }

  /** The ground whole, for a page that has not seen it. */
  ground() {
    const w = this.world, v = w.vox, n = w.nav;
    v.dirty.clear();
    if (w.source) w.changes = [];
    // With room for more, so the first hole does not make the page copy it all.
    const store = new Uint8Array(Math.ceil(v.used * 1.25 + 1024) * 512);
    store.set(v.store.subarray(0, v.used * 512));
    return {
      x: w.x, y: w.y, w: w.w, h: w.h, ground: w.ground.slice(), roof: w.roof.slice(),
      vox: { partial: v.partial, index: v.index.slice(), store, used: v.used, free: v.free, patterns: v.patterns, shared: v.shared }, nav: { fine: n.fine.slice(), level: n.level.slice(), way: n.way.slice() },
    };
  }

  /** Something kept under a name, if it is not what was told last. */
  changed(name, value) {
    if (this.last[name] === value) return null;
    this.last[name] = value;
    return value;
  }

  /** What has changed: plain values, safe to send. */
  tell() {
    const w = this.world;
    return {
      steps: w.steps, time: w.time, shots: w.shots, sightVersion: w.sightVersion, edits: w.vox.edits, mySight: w.mySight, notes: w.notes.splice(0), events: w.events, sounds: w.sounds,
      sky: this.changed('sky', w.sky), changes: w.changes?.splice(0), bricks: this.tellBricks(), smokes: this.changed('smokes', w.smokes.length) !== null | this.changed('smoke', w.smokes.at(-1)) !== null ? w.smokes : null,
      people: this.tellPeople(), items: this.tellItems(), doors: this.tellDoors(), lamps: this.lamps.news(w.lamps), stores: this.stores.news(w.stores), stains: this.stains.news(w.stains),
      fuel: this.fuel.news([...w.fuel].map(([id, f]) => ({ ...f, id }))), pieces: this.pieces.news(w.pieces), thrown: this.thrown.news(w.thrown),
    };
  }

  tellBricks() {
    const { vox: v } = this.world, { dirty } = v;
    if (dirty.size === 0) return null;
    const at = Int32Array.from(dirty), is = at.map((b) => v.index[b]), kept = is.filter((s) => s > 0), cells = new Uint8Array(kept.length * 512);
    kept.forEach((s, k) => cells.set(v.store.subarray(s * 512, s * 512 + 512), k * 512));
    dirty.clear();
    return { at, is, cells };
  }

  tellItems() {
    const { list } = this.world.items, news = this.items.news([...list.values()]);
    for (const row of news.put) {
      if ('place' in row) row.place = numbered(row.place);
      if ('rounds' in row) row.rounds = list.get(row.id).rounds;
    }
    return news;
  }

  tellDoors() {
    const news = this.doors.news(this.world.doors);
    for (const row of news.put) if ('version' in row) row.cells = this.world.doors.find((d) => d.id === row.id).cells;
    return news;
  }

  /** Everyone there is, in order, as where their limbs are goes by that: six numbers for each of fifteen. */
  tellPeople() {
    const { people, player } = this.world, parts = new Float32Array(people.length * 90);
    people.forEach((p, n) => p.parts.forEach((c, k) => {
      parts.set(c.a, n * 90 + k * 6);
      parts.set(c.b, n * 90 + k * 6 + 3);
    }));
    const t = player?.task;
    return {
      ...this.people.news(people), everyone: people.map((p) => p.id), parts, player: player?.id ?? null,
      mine: player && { ...Object.fromEntries(MINE.map((k) => [k, player[k]])), task: t && { kind: t.kind, key: t.key, t: t.t, time: t.time } },
    };
  }
}
