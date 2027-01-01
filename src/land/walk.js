// The open land: one world, of which a window goes with the player. What the
// window leaves behind is kept as it was left, people and all.

import { apart, clamp } from '../core/math.js';
import { Rng, hash } from '../core/rng.js';
import { addHostile } from '../map/ground.js';
import { able, bands, bury, calm } from '../region/district.js';
import { SKY_STEP, Sky } from '../region/sky.js';
import { bring, depart } from '../sim/carry.js';
import { bleeding } from '../sim/health.js';
import { issue } from '../sim/loadout.js';
import { idle } from '../sim/people.js';
import { muster } from '../sim/squads.js';
import { RES } from '../sim/voxels.js';
import { DT, World } from '../sim/world.js';
import { Ahead, key } from './ahead.js';
import { Life, numberOf, tileOf } from './life.js';
import { SIZE, TILE, planLand } from './plan.js';

/** How much of the land is there at once (m), and how far from its middle one may go before it follows. */
export const SPAN = 256;
const SLACK = TILE / 2;
/** Numbers for what comes to be in play, clear of all that was laid. */
const MADE = 5e5, THINGS = 5e9;
/** How often what lies ahead is seen to (steps). */
const LOOKS = 30;
/** How many people are met for the first time in one step: each takes a millisecond. */
const MET = 2;

const LISTS = ['doors', 'lamps', 'things', 'stains'];

export class Walk {
  constructor({ seed, size = SIZE }) {
    Object.assign(this, { kind: 'land', options: { seed, size }, over: null, g: {} });
    const land = (this.land = planLand(seed, size)), rng = new Rng(hash(seed, 'walk'));
    /** Who holds each place. Each band has a third of the land to itself, and its towns side by side. */
    const teams = rng.shuffle(Object.keys(bands)), turn = rng.range(0, Math.PI * 2), middle = (p) => ({ x: p.x + p.w / 2, y: p.y + p.h / 2 });
    const towns = land.places.filter((p) => p.kind === 'town'), round = (p) => (Math.atan2(middle(p).y - land.h / 2, middle(p).x - land.w / 2) + turn + Math.PI * 4) % (Math.PI * 2);
    const owner = new Map([...towns].sort((a, b) => round(a) - round(b)).map((p, k) => [p.n, teams[Math.floor((k * teams.length) / towns.length)]]));
    const nearest = (p) => towns.reduce((a, b) => (apart(middle(b), middle(p)) < apart(middle(a), middle(p)) ? b : a));
    this.holds = land.places.map((p) => owner.get(p.n) ?? (rng.chance(0.3) ? rng.pick(teams) : owner.get(nearest(p).n)));
    /** Tiles changed and left, what lay in every tile that was left, and those who stood in it. */
    this.changed = new Map();
    this.left = new Map();
    this.asleep = new Map();
    this.ahead = new Ahead(seed, size);
    this.sky = new Sky(seed);
    this.life = new Life(this);
    /** Those about to be met. */
    this.waiting = [];
    this.met = [];
    this.barred = 0;
    /** When whoever is played came to be. */
    this.born = 0;
    const home = land.places[this.holds.indexOf('others')], { strips } = land.roads.find((r) => r.a === home.n || r.b === home.n);
    const s = land.roads.find((r) => r.a === home.n) ? strips[0] : strips[2], from = { x: clamp(s.x + s.w / 2, home.x, home.x + home.w), y: clamp(s.y + s.h / 2, home.y, home.y + home.h) };
    const corner = (v, most) => clamp(Math.round((v - SPAN / 2) / TILE) * TILE, 0, most - SPAN);
    const w = (this.world = new World({ w: SPAN, h: SPAN, x: corner(from.x, land.w), y: corner(from.y, land.h), seed }));
    w.nextId = MADE;
    w.items.next = THINGS;
    w.peace = ['player', 'others'];
    this.coming = [];
    w.load(this.source());
    w.ready();
    this.enter();
    this.meet(Infinity);
    const at = w.nav.near(from.x, from.y, 12), me = w.add({ team: 'player', x: at[0], y: at[1], player: true });
    issue(w, me, 'survivor', { rng, band: 'armband.blue', marked: true });
    w.sky = this.sky.read(0);
    w.events = [];
  }

  get me() { return this.world.player; }
  get clock() { return this.world.time - this.born; }

  /** Where the window gets its ground, and gives it back. */
  source() {
    return { read: (r) => this.read(r), write: (r, tile, touched) => this.write(r, tile, touched), enter: (r) => this.coming.push(r), leave: (r) => this.leave(r) };
  }

  /** The tiles of the window. */
  tiles() {
    const w = this.world, out = [];
    for (let y = w.y; y < w.top; y += TILE) for (let x = w.x; x < w.right; x += TILE) out.push({ x, y, w: TILE, h: TILE });
    return out;
  }

  /** Brings a window on its way to rest, with everyone up who is in it. */
  rest() {
    if (this.world.sliding) this.world.finishSlide();
    if (this.coming.length > 0) this.enter();
    this.meet(Infinity);
    this.stir();
  }

  /** Another of those one belongs to, near by, or else one who has just come. */
  another() {
    const w = this.world, was = this.me;
    this.rest();
    const near = w.people.filter((p) => p !== was && p.team === 'others' && able(p) && !bleeding(p)).sort((a, b) => apart(a, was) - apart(b, was))[0];
    let p = near;
    if (p) {
      this.life.trips.delete(p.id);
      for (const q of w.squads) q.of = q.of.filter((id) => id !== p.id);
      p.grudges = p.mind.grudges;
      delete p.mind;
      p.intent = idle();
    } else {
      const [x, y] = w.nav.near(clamp(was.x + (was.x < w.x + SPAN / 2 ? 60 : -60), w.x + 5, w.right - 5), was.y, 20) ?? [was.x, was.y];
      p = w.add({ team: 'player', x, y });
      issue(w, p, 'survivor', { rng: new Rng(hash(this.land.seed, 'who', p.id)), band: 'armband.blue', marked: true });
    }
    w.player = p;
    this.over = null;
    this.born = w.time;
  }

  prompt() { return ''; }

  /** A tile's matter: as it was left if it was changed, or as it was laid. */
  read(r) {
    const k = key(r), was = this.changed.get(k);
    if (was && this.left.has(k)) return was;
    const tile = this.ahead.take(r);
    if (!this.left.has(k)) this.left.set(k, fresh(tile.extras));
    return was ?? tile;
  }

  /** The tiles all round the window that will have to be laid, those nearest the player first. */
  look() {
    const { me, land, world: w } = this, out = [], x0 = w.x - TILE, y0 = w.y - TILE;
    for (let y = y0; y <= y0 + SPAN + TILE; y += TILE) for (let x = x0; x <= x0 + SPAN + TILE; x += TILE) {
      if (x > x0 && y > y0 && x < x0 + SPAN + TILE && y < y0 + SPAN + TILE) continue;
      const r = { x, y, w: TILE, h: TILE };
      if (x >= 0 && y >= 0 && x < land.w && y < land.h && !(this.changed.has(key(r)) && this.left.has(key(r)))) out.push(r);
    }
    const far = (r) => Math.hypot(r.x + TILE / 2 - me.x, r.y + TILE / 2 - me.y);
    this.ahead.want(out.sort((a, b) => far(a) - far(b)));
  }

  end() {
    this.ahead.end();
  }

  /** Once changed, a tile is kept for good: `touched` tells only of this last visit. */
  write(r, tile, touched) {
    if (touched || this.changed.has(key(r))) this.changed.set(key(r), tile);
  }

  /** What lies in the tiles that have come in, and who stands there. */
  enter() {
    const w = this.world, woken = [];
    for (const r of this.coming.splice(0)) {
      const k = key(r), e = this.left.get(k);
      for (const list of [...LISTS, 'stores']) w[list].push(...(e[list] ?? []));
      for (const f of e.fuel) w.fuel.set(`${f.x.toFixed(2)},${f.y.toFixed(2)}`, f);
      for (const i of e.items) w.items.list.set(i.id, i);
      for (const q of e.posts.splice(0)) {
        const id = numberOf(q.n, q.k);
        if (this.life.gone.has(id)) continue;
        this.life.gone.add(id);
        this.waiting.push({ ref: { id, team: this.holds[q.n] }, x: q.x, y: q.y, n: q.n });
      }
      this.waiting.push(...(this.life.placed.get(k) ?? []));
      this.life.placed.delete(k);
      woken.push(...this.rouse(k));
      this.left.delete(k);
    }
    this.gather(woken);
  }

  /** All asleep in the window get up, where it stayed after all. */
  stir() {
    this.gather(this.tiles().flatMap((r) => this.rouse(key(r))));
  }

  /** Those asleep in a tile get up. */
  rouse(k) {
    const w = this.world, up = [];
    for (const { p, kit, at } of this.asleep.get(k) ?? []) {
      w.people.push(p);
      bring(w, p, kit);
      if (w.time - at > 20) calm(w, p);
      if (p.state !== 'dead') up.push(p);
    }
    this.asleep.delete(k);
    return up;
  }

  /** Those of a band and a place keep together. */
  gather(people, walks = false) {
    const groups = new Map();
    for (const p of people) {
      const g = `${p.team} ${p.home}`;
      if (!groups.has(g)) groups.set(g, []);
      groups.get(g).push(p);
    }
    for (const g of groups.values()) for (let k = 0; k < g.length; k += 4) muster(this.world, g.slice(k, k + 4), { walks, garrison: !walks });
  }

  /** Someone met for the first time. Neither their post nor their looks hang on who comes by. */
  settler({ id, team }, a, b, n) {
    const w = this.world, rng = new Rng(hash(this.land.seed, 'who', id));
    const p = addHostile(w, rng, { x: a, y: b, team, band: bands[team], room: n, kind: rng.weighted([['rifleman', 3], ['militia', 3], ['guard', 2], ['smg_rusher', 1], ['breacher', 0.7], ['marksman', 0.6]]), posture: rng.weighted([['guard', 3], ['free', 2]]) });
    p.id = id;
    p.home = n;
    return p;
  }

  /** Sets people down who were nowhere near: { ref, x, y, n, dead }. */
  raise(list) {
    const w = this.world, up = [];
    for (const { ref, x, y, n, dead } of list) {
      const [a, b] = w.nav.near(x, y, 12) ?? [x, y];
      let { p } = ref;
      if (p) {
        w.people.push(p);
        bring(w, p, ref.kit);
        Object.assign(p, { x: a, y: b, z: w.nav.levelAt(a, b) });
        if (p.mind) Object.assign(p.mind, { home: [a, b], beat: null });
        calm(w, p);
      } else p = this.settler(ref, a, b, n);
      if (dead) bury(w, p);
      else up.push(p);
    }
    return up;
  }

  /** Meets some of those waiting. They fall in together, once all are there. */
  meet(most) {
    if (this.waiting.length === 0) return;
    this.met.push(...this.raise(this.waiting.splice(0, most)));
    if (this.waiting.length === 0) this.gather(this.met.splice(0));
  }

  /** Someone on the road goes on out of sight. */
  lift(p, trip) {
    const w = this.world, kit = depart(w, p);
    for (const q of w.squads) q.of = q.of.filter((id) => id !== p.id);
    this.life.lift({ id: p.id, team: p.team, p, kit }, trip);
  }

  /** Those in a strip about to go lie down to sleep where they are. */
  retire(r) {
    const w = this.world;
    for (const p of w.people.filter((q) => q !== w.player && q.x >= r.x && q.x < r.x + r.w && q.y >= r.y && q.y < r.y + r.h)) {
      const trip = this.life.trips.get(p.id);
      if (trip && able(p) && !bleeding(p)) {
        this.lift(p, trip);
        continue;
      }
      const k = tileOf(p), kit = depart(w, p);
      for (const q of w.squads) q.of = q.of.filter((id) => id !== p.id);
      if (!this.asleep.has(k)) this.asleep.set(k, []);
      this.asleep.get(k).push({ p, kit, at: w.time });
    }
  }

  /** Takes up what lies in a tile that goes. */
  leave(r) {
    const w = this.world, here = (q) => q.x >= r.x && q.x < r.x + r.w && q.y >= r.y && q.y < r.y + r.h, e = { posts: [] };
    this.retire(r);
    const take = (list, test) => { const gone = w[list].filter(test); if (gone.length > 0) w[list] = w[list].filter((q) => !test(q)); return gone; };
    for (const list of LISTS) e[list] = take(list, list === 'things' ? (t) => here({ x: (t.x0 + t.x1) / 2 / RES, y: (t.y0 + t.y1) / 2 / RES }) : here);
    e.stores = take('stores', (s) => here(s.place));
    e.fuel = [...w.fuel].filter(([, f]) => here(f)).map(([k, f]) => { w.fuel.delete(k); return f; });
    e.items = [...w.items.where((p) => (p.at === 'floor' || p.at === 'fixture') && here(p)), ...e.doors.map((d) => d.grenade).filter(Boolean)].flatMap((i) => [i, ...w.items.ownedBy(i)]);
    for (const i of e.items) w.items.list.delete(i.id);
    this.left.set(key(r), e);
  }

  /** Has the window follow, a strip at a time. */
  follow() {
    const w = this.world, { me, land } = this;
    if (w.sliding) {
      w.advance();
      if (this.coming.length > 0) this.enter();
      return;
    }
    const x = me.x - (w.x + SPAN / 2), y = me.y - (w.y + SPAN / 2);
    const dx = Math.abs(x) > SLACK && w.x + Math.sign(x) * TILE >= 0 && w.x + SPAN + Math.sign(x) * TILE <= land.w ? Math.sign(x) * TILE : 0;
    const dy = Math.abs(y) > SLACK && w.y + Math.sign(y) * TILE >= 0 && w.y + SPAN + Math.sign(y) * TILE <= land.h ? Math.sign(y) * TILE : 0;
    if ((dx === 0 && dy === 0) || this.waiting.length > 0 || w.steps < this.barred) return;
    // The way one is further gone first.
    const across = dx !== 0 && (dy === 0 || Math.abs(x) >= Math.abs(y));
    this.retire(across ? { x: dx > 0 ? w.x : w.right - TILE, y: w.y, w: TILE, h: SPAN } : { x: w.x, y: dy > 0 ? w.y : w.top - TILE, w: SPAN, h: TILE });
    if (w.slide(across ? dx : 0, across ? 0 : dy)) return;
    // Something is still in flight there. All get up again, and it is tried a little later.
    this.barred = w.steps + LOOKS * 2;
    this.stir();
  }

  step() {
    const w = this.world;
    w.step();
    this.follow();
    this.meet(MET);
    if (w.steps % LOOKS === 1 && !w.sliding) {
      this.look();
      this.life.step(w.time - this.life.time);
    }
    if (w.steps % (SKY_STEP / DT) === 0) {
      w.sky = this.sky.read(w.time);
      const [near] = [...this.land.places].sort((a, b) => apart({ x: a.x + a.w / 2, y: a.y + a.h / 2 }, this.me) - apart({ x: b.x + b.w / 2, y: b.y + b.h / 2 }, this.me));
      w.holder = this.life.holder(near.n);
    }
    if (this.me.state === 'dead') this.over = 'dead';
  }
}

/** What was laid in a tile, as one list of each kind and in its place in the land. */
function fresh(extras) {
  const all = (k) => extras.flatMap((e) => e[k]);
  for (const { items, by } of extras) for (const i of items) if (i.place.at === 'floor' || i.place.at === 'fixture') i.place = { ...i.place, x: i.place.x + by.x, y: i.place.y + by.y };
  return { doors: all('doors'), lamps: all('lamps'), things: all('things'), stains: [], fuel: all('fuel'), items: all('items'), stores: all('stores'), posts: all('posts') };
}
