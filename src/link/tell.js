// What the page is told of a world: the ground whole when it is come to, then
// after each step only what has changed since it was last told.

import { boxes } from '../sim/bodies.js';
import { STORES } from '../sim/body.js';
import { count } from '../sim/items.js';

/** What the page knows of everyone, and besides that of the player. */
const SHOWN = ['x', 'y', 'z', 'face', 'aimX', 'aimY', 'state', 'crouch', 'lean', 'vis', 'torch', 'surrendered', 'hold', 'held', 'carry', 'look', 'name', 'kind', 'team'];
const MINE = ['hp', ...STORES, 'deaf', 'load', 'stance', 'speed', 'ears', 'ready', 'quick', 'killedBy'];
/** The player's own that change in place, so are told every time. */
const LIVE = ['wounds', 'limbs', 'recoil'];
const FACTS = ['n', 'chamber', 'uses', 'wear', 'clean', 'mode', 'cocked', 'loose', 'place'];

const numbered = (place) => {
  const { in: on, ...rest } = place ?? {};
  return on ? { ...rest, [on.worn ? 'by' : 'in']: on.id } : place;
};

export class Teller {
  constructor(world) {
    this.world = world;
    this.people = new Map();
    this.items = new Map();
    this.doors = new Map();
    this.lamps = new Map();
    this.pieces = new Set();
    this.last = {};
  }

  /** The ground whole, for a page that has not seen it. */
  ground() {
    const w = this.world, v = w.vox, n = w.nav;
    v.dirty.clear();
    if (w.source) w.changes = [];
    this.last.sky = w.sky;
    // With room for more, so the first hole does not make the page copy it all.
    const store = new Uint8Array(Math.ceil(v.used * 1.25 + 1024) * 512);
    store.set(v.store.subarray(0, v.used * 512));
    return {
      x: w.x, y: w.y, w: w.w, h: w.h, ground: w.ground.slice(), roof: w.roof.slice(), sky: w.sky, stains: w.stains, stores: w.stores.map((i) => i.id),
      vox: { index: v.index.slice(), store, used: v.used, free: v.free, patterns: v.patterns, shared: v.shared }, nav: { fine: n.fine.slice(), level: n.level.slice(), way: n.way.slice() },
    };
  }

  /** Whether something kept under a name has changed since it was told. */
  news(name, value) {
    if (this.last[name] === value) return false;
    this.last[name] = value;
    return true;
  }

  /** What has changed: plain values, safe to send. */
  tell() {
    const w = this.world, smoke = w.smokes[w.smokes.length - 1];
    let fuel = w.fuel.size * 1000;
    // A tank on the move is news as well.
    for (const f of w.fuel.values()) fuel += (f.gone ? 1 : 0) + f.x / 7 + f.y / 11;
    return {
      steps: w.steps, time: w.time, shots: w.shots, sightVersion: w.sightVersion, edits: w.vox.edits, mySight: w.mySight, notes: w.notes.splice(0), events: w.events, sounds: w.sounds,
      sky: this.news('sky', w.sky) ? w.sky : null,
      changes: w.changes?.splice(0), bricks: this.tellBricks(), items: this.tellItems(), people: this.tellPeople(), doors: this.tellDoors(), lamps: this.tellLamps(), pieces: this.tellPieces(),
      thrown: w.thrown.map((t) => ({ id: t.id, item: t.item.id, x: t.x, y: t.y, z: t.z, spin: t.spin })),
      smokes: this.news('smokes', w.smokes.length) | this.news('smoke', smoke) ? w.smokes : null, fuel: this.news('fuel', fuel) ? [...w.fuel.values()] : null,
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
    const { list } = this.world.items, out = [], gone = [];
    for (const i of list.values()) {
      let had = this.items.get(i.id);
      const rounds = i.rounds ? count(i) : 0;
      if (had && had.rounds === rounds && FACTS.every((k) => had[k] === i[k])) continue;
      const moved = had?.place !== i.place;
      if (!had) this.items.set(i.id, (had = {}));
      had.rounds = rounds;
      for (const k of FACTS) had[k] = i[k];
      const { place, ...facts } = had;
      out.push({ ...facts, id: i.id, def: i.def, rounds: i.rounds, moved, place: moved ? numbered(place) : null });
    }
    if (this.items.size > list.size) for (const id of this.items.keys()) if (!list.has(id)) { gone.push(id); this.items.delete(id); }
    return { out, gone };
  }

  tellPeople() {
    const { people, player } = this.world, parts = new Float32Array(people.length * 90), out = [];
    people.forEach((p, n) => {
      let had = this.people.get(p);
      if (!had) this.people.set(p, (had = {}));
      const more = { id: p.id };
      const say = (k, v) => { if (had[k] !== v) more[k] = had[k] = v; };
      for (const k of SHOWN) say(k, p[k]);
      say('fallen', !!p.ragdoll);
      if (p === player) {
        for (const k of MINE) say(k, p[k]);
        for (const k of LIVE) more[k] = p[k];
        const t = p.task;
        more.task = t && { kind: t.kind, key: t.key, t: t.t, time: t.time };
      }
      let at = n * 90;
      for (const c of p.parts) {
        parts.set(c.a, at);
        parts.set(c.b, at + 3);
        at += 6;
      }
      out.push(more);
    });
    return { out, parts, player: player?.id };
  }

  tellDoors() {
    const out = [];
    this.world.doors.forEach((d) => {
      const had = this.doors.get(d.id);
      if (!had) out.push({ id: d.id, x: d.x, y: d.y, a: d.a, length: d.length, kind: d.kind, m: d.m, w: d.w, h: d.h, swing: d.swing, gone: d.gone, version: d.version, cells: d.cells });
      else if (had.version !== d.version) out.push({ id: d.id, swing: d.swing, gone: d.gone, version: d.version, cells: d.cells });
      else if (had.swing !== d.swing || had.speed !== d.speed) out.push({ id: d.id, swing: d.swing });
      else return;
      out.at(-1).speed = d.speed;
      this.doors.set(d.id, { swing: d.swing, version: d.version, speed: d.speed });
    });
    return out;
  }

  tellLamps() {
    const out = this.world.lamps.filter((l) => this.lamps.get(l.id) !== l.on);
    for (const l of out) this.lamps.set(l.id, l.on);
    return out;
  }

  tellPieces() {
    const { pieces } = this.world, was = this.pieces;
    this.pieces = new Set(pieces.map((p) => p.id));
    return pieces.map((p) => ({ id: p.id, x: p.x, y: p.y, z: p.z, q: p.q, boxes: was.has(p.id) ? undefined : boxes(p.cells) }));
  }
}
