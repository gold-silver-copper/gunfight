// The world: every fact of a fight in one object, moved on in fixed steps of a
// sixtieth of a second. The same seed and the same intents give the same fight.

import { apart, clamp } from '../core/math.js';
import { Rng } from '../core/rng.js';
import { BREAK, GROUND, MAT, MATERIALS, OPAQUE } from './materials.js';
import { Voxels } from './voxels.js';
import { load, slide, tile } from './strips.js';
import { Nav } from './nav.js';
import { makePerson, settleBody, walk } from './people.js';
import { pose } from './pose.js';
import { Items, near } from './items.js';
import { collapse } from './matter.js';
import { letGo, pieces } from './bodies.js';
import { along, doors, doorTask, handle, nearestDoor } from './doors.js';
import { rounds } from './rounds.js';
import { drift, explode, thrown, waves } from './blasts.js';
import { vitals } from './health.js';
import { ragdoll } from './ragdoll.js';
import { hands } from './weapon.js';
import { hear } from './hearing.js';
import { sense, unlit } from './sight.js';
import { think } from './bots.js';

export const DT = 1 / 60;
const CELL = 8;

export class World {
  constructor({ w, h, seed, x = 0, y = 0 }) {
    this.seed = seed;
    this.rng = new Rng(seed ^ 0x5bd1e995);
    this.vox = new Voxels(w, h, MAT.earth, x, y);
    this.w = this.vox.w;
    this.h = this.vox.h;
    /** What the ground is surfaced with, eight cells a metre. */
    this.gw = Math.round(this.w * CELL);
    this.gh = Math.round(this.h * CELL);
    this.ground = new Uint8Array(this.gw * this.gh).fill(GROUND.turf);
    /** Which floor is under a roof (rain, echo and daylight ask). */
    this.roof = new Uint8Array(this.gw * this.gh);
    this.nav = null;
    this.people = [];
    this.squads = [];
    this.player = null;
    this.items = new Items();
    /** Lockers and crates that hold things. */
    this.stores = [];
    /** Loose things, each the box of matter it is. A ground from an older save has none. */
    this.things = [];
    this.doors = [];
    this.lamps = [];
    this.rounds = [];
    this.thrown = [];
    this.pieces = [];
    this.smokes = [];
    this.strain = new Map();
    /** Bricks that have lost matter, and the question of what still stands round them. */
    this.loosened = new Set();
    this.asking = null;
    this.falling = [];
    /** The last blast, while it can still throw what comes loose. */
    this.gust = null;
    /** Blasts whose shock has not reached the walls yet. */
    this.waves = [];
    this.events = [];
    this.sounds = [];
    this.stains = [];
    this.trails = [];
    this.glass = new Set();
    /** When each band last sent a squad to help another. */
    this.sentAt = {};
    this.notes = [];
    this.fuel = new Map();
    this.nextId = 1;
    this.steps = 0;
    this.time = 0;
    this.shots = 0;
    this.sightVersion = 0;
    this.sky = { name: 'noon', daylight: 0.9, cloud: 0.3, warmth: 0, green: 0, fog: 0, rain: 0, snow: 0 };
    /** Set by a mode to answer F where there is no item or door. */
    this.onInteract = null;
    /** Called with each stage's name as it ends, when something measures. */
    this.probe = null;
  }

  /** Lay the first tiles before ready(). False while the source is fetching. */
  load(source) {
    return load(this, source);
  }

  /** Move one tile along either axis. Retire distant actors first. */
  slide(dx, dy) {
    return slide(this, dx, dy);
  }

  get sliding() { return !!this.moving; }

  /** Before a save: cancel a request still waiting, or finish with the tiles in hand. */
  finishSlide() {
    if (this.right - this.x === this.w && this.top - this.y === this.h) this.moving = null;
    else while (!this.advance()) continue;
  }

  tile(rect) {
    return tile(this, rect);
  }

  /** Whether matter in this tile was written since it came in. */
  touched({ x, y }) {
    return this.vox.tiles?.has(this.vox.tileAt(x * 4, y * 4)) ?? false;
  }

  /** One slice per step. True when the whole new strip is open. */
  advance() {
    if (this.moving && !this.moving.next().done) return false;
    this.moving = null;
    return true;
  }

  /** Reads the walking grid once the matter is laid. */
  ready() {
    this.nav = new Nav(this.vox);
  }

  emit(event) {
    event.step = this.steps;
    this.events.push(event);
  }

  /** Dust from a blast or a piece hitting the ground. A handful makes only chips. */
  dust(x, y, m, count) {
    const kind = MATERIALS[m].breaks;
    if (count < 100 || (kind !== BREAK.masonry && kind !== BREAK.plaster && m !== MAT.earth)) return;
    let clouds = 0, oldest, near;
    for (const s of this.smokes) {
      if (!s.dust) continue;
      oldest ??= s;
      clouds++;
      if ((s.x - x) ** 2 + (s.y - y) ** 2 < Math.max(1.2, s.r) ** 2) near = s;
    }
    // Replace at the tail so the page hears even a change in size alone.
    if (near) {
      this.smokes.splice(this.smokes.indexOf(near), 1);
      const left = near.count * (1 - (this.time - near.born) / near.life);
      x = (x * count + (near.x + drift(near, this.time - near.born)) * left) / (count + left);
      y = (y * count + near.y * left) / (count + left);
      if (left > count) m = near.dust;
      count += left;
    } else if (clouds >= 12) this.smokes.splice(this.smokes.indexOf(oldest), 1);
    const r = Math.min(2.2, 0.14 * Math.cbrt(count));
    const seed = near?.seed ?? this.rng.next();
    const born = near && this.time - near.born < 0.6 ? near.born : this.time;
    this.smokes.push({ x, y, r, born, life: 5, seed, dust: m, count });
  }

  /** Notes a voxel gone, for asking later what still stands. */
  loosen(x, y, z) {
    if (!this.vox.contains(x / 32, y / 32)) return;
    this.loosened.add(this.vox.brickAt(x >> 3, y >> 3, z >> 3));
  }

  /** A sound someone makes, `z` metres up. */
  sound(p, kind, z, more) {
    this.emit({ kind, x: p.x, y: p.y, z, by: p.id, ...more });
  }

  /** Someone by number. Where each stood in the list last is tried first, as most are asked for again and again. */
  person(id) {
    if (id == null) return null;
    const { people } = this, p = people[this.order?.get(id)];
    if (p?.id === id) return p;
    const at = people.findIndex((q) => q.id === id);
    if (at < 0) return null;
    this.order = new Map(people.map((q, n) => [q.id, n]));
    return people[at];
  }

  add(options) {
    const p = makePerson(this, options);
    this.people.push(p);
    if (options.player) this.player = p;
    return p;
  }

  /** A line to the person at the keyboard. */
  say(p, text) {
    if (p === this.player) this.notes.push({ text });
  }

  get x() { return this.vox.x0 / 32; }
  get y() { return this.vox.y0 / 32; }
  get right() { return this.vox.x1 / 32; }
  get top() { return this.vox.y1 / 32; }

  groundAt(x, y) {
    const a = Math.floor(x * CELL), b = Math.floor(y * CELL);
    return !this.vox.contains(x, y) ? 0 : this.ground[this.vox.fineAt(a, b)];
  }

  roofed(x, y) {
    const a = Math.floor(x * CELL), b = Math.floor(y * CELL);
    return this.vox.contains(x, y) && this.roof[this.vox.fineAt(a, b)] === 1;
  }

  surface(x0, y0, x1, y1, ground, roof = null) {
    for (let b = Math.max(this.y * CELL, Math.round(y0 * CELL)); b < Math.min(this.top * CELL, Math.round(y1 * CELL)); b++) {
      for (let a = Math.max(this.x * CELL, Math.round(x0 * CELL)); a < Math.min(this.right * CELL, Math.round(x1 * CELL)); a++) {
        const i = this.vox.fineAt(a, b);
        if ((ground !== null && ground !== this.ground[i]) || (roof !== null && roof !== this.roof[i])) this.vox.tiles?.add(this.vox.tileAt(a >> 1, b >> 1));
        if (ground !== null) this.ground[i] = ground;
        if (roof !== null) this.roof[i] = roof;
      }
    }
  }

  strainKey(x, y, z) {
    return this.source ? `${x},${y},${z}` : x + this.vox.nx * (y + this.vox.ny * z);
  }

  glassKey(x, y) {
    const a = Math.floor(x * 2), b = Math.floor(y * 2);
    return this.source ? `${a},${b}` : a + 10000 * b;
  }

  glassAt(x, y) {
    return this.glass.has(this.glassKey(x, y));
  }

  /** Whether a leaf crosses the way between two points at chest height. */
  doorBetween(ax, ay, bx, by, z = 1.2) {
    const l = Math.hypot(bx - ax, by - ay);
    if (l < 1e-4 || this.doors.length === 0) return false;
    return nearestDoor(this, ax, ay, z, (bx - ax) / l, (by - ay) / l, 0, l) !== null;
  }

  /** How far a look or a barrel reaches before matter or a leaf (m). */
  seeFar(ox, oy, oz, dx, dy, dz, most) {
    let t = this.vox.see(ox, oy, oz, dx, dy, dz, most);
    const d = nearestDoor(this, ox, oy, oz, dx, dy, dz, t);
    if (d && OPAQUE[d.m]) t = d.t;
    return t;
  }

  /** Whether one point sees another past matter and leaves (smoke apart). */
  clearLine(ax, ay, az, bx, by, bz) {
    const dx = bx - ax, dy = by - ay, dz = bz - az, l = Math.hypot(dx, dy, dz);
    if (l < 1e-4) return true;
    // Most looks end at a wall, and then no leaf matters.
    if (this.vox.see(ax, ay, az, dx / l, dy / l, dz / l, l) < l - 0.02) return false;
    const d = nearestDoor(this, ax, ay, az, dx / l, dy / l, dz / l, l);
    return !d || !OPAQUE[d.m] || d.t >= l - 0.02;
  }

  addLamp(x, y, { kind = 'warm', z = 2.25, on = true, power = 1 } = {}) {
    this.lamps.push({ id: this.nextId++, x, y, z, kind, on, power });
  }

  /** The lamp a round's way passes within a hand of, or null. */
  lampHit(ox, oy, oz, dx, dy, dz, most) {
    for (const l of this.lamps) {
      if (!l.on && l.broken) continue;
      const t = clamp((l.x - ox) * dx + (l.y - oy) * dy + (l.z - oz) * dz, 0, most);
      if (Math.hypot(ox + dx * t - l.x, oy + dy * t - l.y, oz + dz * t - l.z) < 0.28) return l;
    }
    return null;
  }

  breakLamp(l, push) {
    if (l.broken) return;
    const lit = l.on;
    l.broken = true;
    l.on = false;
    this.sightVersion++;
    this.emit({ kind: 'broke', x: l.x, y: l.y, z: l.z, m: MAT.glass, count: 8, push, lit });
  }

  /** A mark on the ground; the picture paints it once and keeps it. */
  stain(x, y, r, kind, more = {}) {
    const mark = { x, y, r, kind, seed: this.rng.next(), ...more };
    this.stains.push(mark);
    this.emit({ ...mark, kind: 'stain', mark: kind });
    if (this.stains.length > 3000) this.stains.splice(0, 500);
  }

  rubble(x, y, m) {
    this.stain(x + this.rng.range(-0.2, 0.2), y + this.rng.range(-0.2, 0.2), this.rng.range(0.2, 0.45), 'rubble', { m });
  }

  /** Blood spreading under someone who lies dead. */
  pool(p) {
    if (this.steps % 24 !== p.id % 24 || !p.wounds.length || (p.pooled ?? 0) >= 14 || this.time - p.diedAt < 0.8) return;
    p.pooled = (p.pooled ?? 0) + 1;
    const at = p.parts[1].a, r = 0.05 + p.pooled * 0.016;
    this.stain(at[0] + this.rng.normal() * r * 0.5, at[1] + this.rng.normal() * r * 0.5, r, 'blood');
  }

  /** Blood thrown on past a body by what went through it. */
  spray(x, y, z, dx, dy, damage) {
    const n = Math.min(7, 2 + Math.floor(damage / 8));
    for (let i = 0; i < n; i++) {
      const d = this.rng.range(0.15, 0.5 + damage * 0.03), off = this.rng.normal() * 0.12 * d;
      this.stain(x + dx * d - dy * off, y + dy * d + dx * off, this.rng.range(0.03, 0.1), 'blood', { smear: Math.atan2(dy, dx) });
    }
  }

  /** Remembers fresh blood for those who track by it. */
  trail(p) {
    this.trails.push({ x: p.x, y: p.y, at: this.time, of: p.id, team: p.team });
    if (this.trails.length > 160) this.trails.shift();
  }

  casing(p, d, ammo) {
    const a = p.face - Math.PI / 2 + this.rng.range(-0.4, 0.4), v = this.rng.range(1.5, 3.2);
    this.emit({ kind: 'case', x: p.hold.at[0], y: p.hold.at[1], z: p.hold.at[2], vx: Math.cos(a) * v, vy: Math.sin(a) * v, vz: this.rng.range(1, 2.4), shell: ammo.cartridge.endsWith('ga'), long: ammo.kg > 0.011 });
  }

  /** Fuel in a drum or a tank: holed, it leaks fire. */
  ruptures() {
    for (const e of this.events) {
      if (e.kind !== 'broke' || !e.fuel) continue;
      const tank = [...this.fuel.values()].find((f) => !f.gone && apart(f, e) < f.r + 0.4);
      if (!tank) continue;
      tank.gone = true;
      tank.lit = this.time + 0.12 + this.rng.next() * 0.25;
      tank.by = e.by ?? this.lastShooter ?? null;
    }
    for (const [key, f] of this.fuel) {
      if (!f.gone || f.lit > this.time) continue;
      this.fuel.delete(key);
      explode(this, { x: f.x, y: f.y, z: 0.5, charge: 0.3, by: f.by, name: 'burning fuel', heat: 78 });
      this.smokes.push({ x: f.x, y: f.y, r: 2.8, born: this.time, life: 7, seed: this.rng.next(), dark: true });
    }
  }

  /** F: what lies under the hand, a door, or whatever the mode answers. */
  interact(p) {
    const it = this.underHand(p);
    if (it) {
      p.task = { kind: 'carry', item: it, to: { at: 'any' }, t: 0, time: 0.45, slow: 0.7 };
      return;
    }
    const d = this.doorNear(p), kind = doorTask(p, d);
    if (kind) {
      const item = d.grenade ?? p.hands;
      p.task = { kind, item, door: d.id, target: along(d, 0.6), t: 0, time: kind === 'rig' ? 1.2 : 1, slow: 0.4 };
      if (kind === 'rig') this.sound(p, 'handled', 1.15, { what: 'selector', db: 52 });
      return;
    }
    if (d) return handle(this, p, d);
    if (this.onInteract) this.onInteract(p);
  }

  /** The item on the floor nearest the point looked at, within reach. */
  underHand(p) {
    let best = null, score = Infinity;
    for (const i of this.items.list.values()) {
      const q = i.place;
      if (!q || q.at !== 'floor') continue;
      const d = apart(q, p);
      if (d > 1.35) continue;
      const s = d + 0.8 * Math.min(1.5, Math.hypot(q.x - p.aimX, q.y - p.aimY));
      if (s < score && near(this, p, q.x, q.y, 1.35)) { score = s; best = i; }
    }
    return best;
  }

  doorNear(p) {
    let best = null, score = 1.35;
    for (const d of this.doors) {
      if (d.gone) continue;
      const m = along(d, 0.6), s = apart(m, p);
      const ahead = (m.x - p.x) * Math.cos(p.face) + (m.y - p.y) * Math.sin(p.face);
      if (s < score && ahead > -0.2) { score = s; best = d; }
    }
    return best;
  }

  /** One step: every stage in order. */
  step() {
    this.events = [];
    // Long searches are shared out over steps, so a shout is not a stutter.
    this.searches = 2;
    this.smokes = this.smokes.filter((s) => this.time - s.born < s.life);
    this.lit = unlit(this);
    think(this, DT);
    this.lit = null;
    this.probe?.('minds');
    for (const p of this.people) hands(this, p, DT);
    for (const p of this.people) walk(this, p, DT);
    this.probe?.('bodies');
    doors(this, DT);
    thrown(this, DT);
    this.probe?.('doors and throws');
    rounds(this, DT);
    this.probe?.('rounds');
    // A step that breaks walls leaves asking what still stands to the next.
    const struck = waves(this);
    this.ruptures();
    this.probe?.('shock');
    if (!struck) {
      collapse(this);
      this.probe?.('collapse');
      letGo(this);
      this.probe?.('letting go');
    }
    this.probe?.('collapse');
    pieces(this, DT);
    this.probe?.('pieces');
    for (const p of this.people) {
      vitals(this, p, DT);
      settleBody(this, p, DT);
      if (p.state === 'dead') this.pool(p);
      if (p.ragdoll) ragdoll(this, p, DT);
      else pose(this, p, DT);
    }
    this.probe?.('vitals and poses');
    for (const e of this.events) {
      if (e.kind === 'broke' && e.m === MAT.glass) this.glass.add(this.glassKey(e.x, e.y));
      if (e.kind === 'broke' && e.m !== MAT.glass && e.count > 3 && e.z < 2.6) this.rubble(e.x, e.y, e.m);
      if (e.kind === 'shot') {
        this.lastShooter = e.by;
        this.person(e.by).firedAt = this.time;
      }
    }
    if (this.vox.columns.size > 0) {
      this.nav.follow();
      this.sightVersion++;
    }
    this.probe?.('walking grid');
    this.lit = unlit(this);
    sense(this, DT);
    this.lit = null;
    this.probe?.('sight');
    hear(this);
    this.probe?.('hearing');
    this.steps++;
    this.time = this.steps * DT;
  }

  /** Every place still a number: what the soak tests ask. */
  finite() {
    const ok = (...v) => v.every(Number.isFinite);
    return this.people.every((p) => ok(p.x, p.y, p.z, p.hp, p.face) && p.parts.every((c) => ok(...c.a, ...c.b)))
      && this.rounds.every((r) => ok(r.x, r.y, r.z, r.vx, r.vy, r.vz)) && this.pieces.every((p) => ok(p.x, p.y, p.z, ...p.q));
  }

  /** A short digest of the fight's state, to compare two runs by. */
  digest() {
    let h = 2166136261;
    const add = (v) => {
      h = Math.imul(h ^ (Math.round(v * 1e4) | 0), 16777619);
    };
    for (const p of this.people) for (const v of [p.x, p.y, p.hp, p.face, p.stamina]) add(v);
    add(this.vox.edits); add(this.shots); add(this.items.list.size); add(this.rng.s / 1e5);
    return h >>> 0;
  }
}

/** Whether someone of the band that holds a place can still fight. */
export const fighting = (p) => p.team === 'hostile' && p.state !== 'dead' && !p.surrendered;
