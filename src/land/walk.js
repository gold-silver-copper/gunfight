// The open land: one world, of which a window goes with the player. What the
// window leaves behind is kept as it was left, people and all.

import { apart, clamp } from '../core/math.js';
import { Rng, hash } from '../core/rng.js';
import { addHostile } from '../map/ground.js';
import { supply } from '../map/stock.js';
import { bring, depart } from '../sim/carry.js';
import { bleeding } from '../sim/health.js';
import { bindQuick, issue } from '../sim/loadout.js';
import { DAY, HOUR, needs, pass } from '../sim/needs.js';
import { sendAfter } from '../sim/bots.js';
import { spec } from '../data/catalogue.js';
import { near, put, sling, stow } from '../sim/items.js';
import { TRADES, dealer, minded } from '../sim/trade.js';
import { heldGun } from '../sim/weapon.js';
import { muster } from '../sim/squads.js';
import { UNDEAD, addUndead } from '../sim/undead.js';
import { able, bury, calm, elapse } from '../sim/rest.js';
import { middle } from '../sim/things.js';
import { DT, World } from '../sim/world.js';
import { Ahead, key } from './ahead.js';
import { FIRST_DEAD, numberOf } from './ground.js';
import { Life, tileOf } from './life.js';
import { TILE, planLand } from './plan.js';
import { SKY_STEP, Sky } from './sky.js';

/** How much of the land is there at once (m), and how far from its middle one may go before it follows. */
export const SPAN = 256;
const SLACK = TILE / 2;
/** Numbers for what comes to be in play, clear of all that was laid. */
const MADE = 5e5, THINGS = 5e9;
/** How often what lies ahead is seen to (steps). */
const LOOKS = 30;
/** How many people are met for the first time in one step: each takes a millisecond. */
const MET = 2;
/** How far from the last one's body the next comes (m). */
const COMES = 80;
/** How long a stretch of sleep is between one listen and the next (s), and from how far somebody may come on a sleeper (m). */
const NAP = 30, NEAR_BY = 90;
/** How long a weather lasts (s). */
const WEATHER = 900;

/** What each band wears. */
const BANDS = { hostile: 'armband.red', others: 'armband.white', yellow: 'armband.yellow' };
/** How far from its own people who live somewhere go to help each other (m). */
const OWN_GROUND = 90;
const LISTS = ['doors', 'lamps', 'things', 'stains'];

export class Walk {
  constructor({ seed }) {
    Object.assign(this, { kind: 'land', options: { seed }, over: null, g: {} });
    const land = (this.land = planLand(seed)), rng = new Rng(hash(seed, 'walk'));
    /** Tiles changed and left, what lay in every tile that was left, and those who stood in it. */
    this.changed = new Map();
    this.left = new Map();
    this.asleep = new Map();
    this.ahead = new Ahead(seed);
    this.sky = new Sky(seed);
    this.life = new Life(this);
    /** Those about to be met. */
    this.waiting = [];
    this.met = [];
    this.barred = 0;
    /** When whoever is played came to be. */
    this.born = 0;
    const home = land.places[land.start], from = { x: home.x + home.w / 2, y: home.y + home.h / 2 };
    const corner = (v, most) => clamp(Math.round((v - SPAN / 2) / TILE) * TILE, 0, most - SPAN);
    const w = (this.world = new World({ w: SPAN, h: SPAN, x: corner(from.x, land.w), y: corner(from.y, land.h), seed }));
    w.nextId = MADE;
    w.items.next = THINGS;
    this.coming = [];
    w.load(this.source());
    w.ready();
    this.enter();
    this.meet(Infinity);
    const at = w.nav.near(from.x, from.y, 12), me = w.add({ team: 'player', ...at, player: true });
    issue(w, me, 'castaway', { rng, band: 'armband.blue', marked: true });
    this.settle(me);
    this.sky.hour = rng.int(6, 9);
    w.sky = this.sky.read(0);
    w.events = [];
  }

  get me() { return this.world.player; }
  get clock() { return this.world.time - this.born; }

  /** What day it is for whoever is played, and what time. */
  get date() {
    const at = this.world.time / HOUR + this.sky.hour, h = at % 24;
    return `Day ${Math.floor(at / 24) - Math.floor((this.born / HOUR + this.sky.hour) / 24) + 1}, ${String(Math.floor(h)).padStart(2, '0')}:${String(Math.floor((h % 1) * 6) * 10).padStart(2, '0')}`;
  }

  /** Gives somebody a body that days wear on. */
  settle(p) {
    p.needs = needs();
    const tool = new Rng(hash(this.land.seed, 'tool', p.id)).pick(['kitchen_knife', 'hammer', 'pan', 'wrench']);
    for (const id of ['provision.water', 'provision.canned', `melee.${tool}`]) { const i = this.world.items.make(id), n = id.startsWith('melee') ? sling(p, spec(i)) : undefined; if (n !== undefined) put(i, { at: 'sling', in: p, n }); else if (!stow(this.world, p, i)) this.world.items.drop(i); }
    bindQuick(this.world, p);
  }

  /** What keeps one from sleeping here, or nothing. */
  awake() {
    const w = this.world, { me } = this;
    if (me.state !== 'up') return 'Not now';
    if (bleeding(me) > 0) return 'You are bleeding';
    if (w.people.some((p) => this.foe(p) && (p.mind?.after || p.mind?.foe || apart(p, me) < 9) && apart(p, me) < 70)) return 'Not safe to sleep';
    return me.needs.rest > 0.85 ? 'You are not tired' : '';
  }

  foe(p) {
    return p !== this.me && able(p) && p.team !== 'others';
  }

  /** Sleeps until rested, or until something comes. One who can go no further sleeps wherever they are. */
  sleep(drops = false) {
    const why = this.awake();
    if (why && !drops) return why;
    this.rest();
    const w = this.world, { me, life } = this, from = w.time, rng = new Rng(hash(this.land.seed, 'night', w.steps));
    let now = from, comes = null;
    while (!comes && me.needs.rest < 1 && me.hp > 0) {
      now += NAP;
      pass(me, NAP, w.rng, true);
      for (let k = 0; k < NAP; k += 7.5) life.step(7.5);
      // Whoever is about may come by: the nearer, the likelier.
      comes = w.people.find((p) => this.foe(p) && apart(p, me) < NEAR_BY && rng.chance((p.undead ? 0.003 : 0.005) * (1 - apart(p, me) / NEAR_BY))) ?? null;
    }
    elapse(w, now);
    life.time = w.time;
    w.sky = this.sky.read(w.time * (86400 / DAY));
    me.task = null;
    if (me.hp <= 0) { bury(w, me); this.over = 'dead'; return 'You did not wake up'; }
    const hours = Math.max(1, Math.round((now - from) / HOUR));
    if (!comes) return `Slept ${hours} hours`;
    const a = rng.range(0, Math.PI * 2), at = w.nav.near(me.x + Math.cos(a) * 9, me.y + Math.sin(a) * 9, 5);
    if (at) Object.assign(comes, at, { z: w.nav.levelAt(at.x, at.y) });
    if (comes.undead) comes.mind.after = { id: null, x: me.x, y: me.y, until: w.time + 30 };
    else sendAfter(w, comes, { id: me.id, x: me.x, y: me.y }, 3);
    return `Something wakes you after ${hours} hour${hours === 1 ? '' : 's'}`;
  }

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

  /** Another has come, not far from where the last one fell and lies with all they had. */
  another() {
    const w = this.world, was = this.me;
    this.rest();
    const turn = new Rng(hash(this.land.seed, 'comes', w.steps)).range(0, Math.PI * 2);
    let at = null;
    for (let k = 0; k < 12 && !at; k++) {
      const a = turn + k * 2.4, q = { x: was.x + Math.cos(a) * COMES, y: was.y + Math.sin(a) * COMES };
      if (w.people.every((p) => p.state === 'dead' || apart(p, q) > COMES / 2)) at = w.nav.near(q.x, q.y, 10);
    }
    const { x, y } = at ?? w.nav.near(was.x, was.y, 30) ?? was, p = w.add({ team: 'player', x, y });
    issue(w, p, 'castaway', { rng: new Rng(hash(this.land.seed, 'who', p.id)), band: 'armband.blue', marked: true });
    this.settle(p);
    w.player = p;
    this.over = null;
    this.born = w.time;
  }

  /** The counter within reach of whoever is played, and somebody at it who deals with them. */
  get shop() {
    const { world: w, me } = this;
    return w.stores.find((s) => s.trade && near(w, me, s.place.x, s.place.y) && minded(w, s) && dealer(w, me, s));
  }

  prompt() {
    const { shop, me } = this;
    if (!shop || me.state !== 'up') return '';
    return heldGun(me) ? 'PUT YOUR GUN AWAY TO TRADE' : `[kit] TRADE WITH THE ${TRADES[shop.trade].title.toUpperCase()}`;
  }

  /** A tile's matter: as it was left if it was changed, or as it was laid. */
  read(r) {
    const k = key(r), was = this.changed.get(k);
    if (was && this.left.has(k)) return was;
    const tile = this.ahead.take(r);
    if (!this.left.has(k)) this.left.set(k, tile.extras);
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

  /** Traders get new goods each day, and after days away no more than in one. */
  supply() {
    const w = this.world;
    for (const s of w.stores) if (s.trade && w.time >= s.due) {
      if (s.due > 0 && w.person(s.keeper)?.state === 'up') supply(w, new Rng(hash(this.land.seed, 'supply', s.id, s.due)), s);
      s.due = w.time + DAY;
    }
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
        this.waiting.push({ ref: { id, ...(q.k >= FIRST_DEAD ? { team: UNDEAD } : { team: this.land.places[q.n].who.team, trade: this.land.places[q.n].who.trades?.[q.k] }) }, x: q.x, y: q.y, n: q.n });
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
      // The dead are with nobody, and a trader minds the shop.
      if (p.undead || p.trade) continue;
      const g = `${p.team} ${p.home}`;
      if (!groups.has(g)) groups.set(g, []);
      groups.get(g).push(p);
    }
    for (const g of groups.values()) for (let k = 0; k < g.length; k += 4) muster(this.world, g.slice(k, k + 4), { walks, helps: walks ? 0 : OWN_GROUND });
  }

  /** Someone met for the first time. Neither their post nor their looks hang on who comes by. */
  settler({ id, team, trade }, at, n) {
    const w = this.world;
    if (team === UNDEAD) return Object.assign(addUndead(w, { ...at, id, seed: this.land.seed }), { home: n });
    const rng = new Rng(hash(this.land.seed, 'who', id));
    const p = addHostile(w, rng, { ...at, team, band: BANDS[team], kind: rng.weighted([['rifleman', 3], ['militia', 3], ['guard', 2], ['smg_rusher', 1], ['breacher', 0.7], ['marksman', 0.6]]), posture: trade ? 'guard' : rng.weighted([['guard', 3], ['free', 2]]) });
    p.id = id;
    Object.assign(p, { home: n, trade });
    return p;
  }

  /** Sets people down who were nowhere near: { ref, x, y, n, dead }. */
  raise(list) {
    const w = this.world, up = [];
    for (const { ref, x, y, n, dead } of list) {
      const at = w.nav.near(x, y, 12) ?? { x, y };
      let { p } = ref;
      if (p) {
        bring(w, p, ref.kit);
        Object.assign(p, at, { z: w.nav.levelAt(at.x, at.y) });
        if (p.mind) Object.assign(p.mind, { home: at, beat: null });
        calm(w, p);
      } else p = this.settler(ref, at, n);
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
    this.life.lift({ id: p.id, team: p.team, p, kit: depart(this.world, p) }, trip);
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
      if (!this.asleep.has(k)) this.asleep.set(k, []);
      this.asleep.get(k).push({ p, kit, at: w.time });
    }
  }

  /** Takes up what lies in a tile that goes. */
  leave(r) {
    const w = this.world, here = (q) => q.x >= r.x && q.x < r.x + r.w && q.y >= r.y && q.y < r.y + r.h, e = { posts: [] };
    this.retire(r);
    const take = (list, test) => { const gone = w[list].filter(test); if (gone.length > 0) w[list] = w[list].filter((q) => !test(q)); return gone; };
    for (const list of LISTS) e[list] = take(list, list === 'things' ? (t) => here(middle(t)) : here);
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
      this.supply();
      this.life.step(w.time - this.life.time);
    }
    if (w.steps % 30 === 0 && this.me.needs) {
      pass(this.me, 0.5, w.rng);
      if (this.me.needs.rest === 0 && this.me.state === 'up') w.say(this.me, this.sleep(true).toUpperCase());
    }
    if (w.steps % (SKY_STEP / DT) === 0) {
      const now = w.time * (86400 / DAY);
      if (now - this.sky.at > WEATHER * (86400 / DAY)) this.sky.change(now);
      w.sky = this.sky.read(now);
    }
    if (this.me.state === 'dead') this.over = 'dead';
  }
}
