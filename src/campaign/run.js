// A journey being walked: the ground of the day, what is asked there, what is
// carried on, who comes after, and how it ends. No screen is needed here.

import { Rng, hash } from '../core/rng.js';
import { def, ofKind } from '../data/catalogue.js';
import { GUN_ITEMS } from '../data/guns.js';
import { addHostile, garrison, makeGround, share } from '../map/ground.js';
import { fighting } from '../sim/world.js';
import { Items, dropAt, move, refresh, room, stow } from '../sim/items.js';
import { openWounds } from '../sim/health.js';
import { giveMind } from '../sim/bots.js';
import { bindQuick, byTier, issue, makeGun, fullFeed } from '../sim/loadout.js';
import { BUILDINGS, THINGS } from './scenarios.js';
import { DAYS, cap, journey, order, skyOf, thin } from './journey.js';
import { storey } from './block.js';

const PURSUIT_AFTER = 40, PURSUIT_FAR = 30, POST_HOLD = 5, WAKE_AFTER = 6;
const NIGHT_COST = 4, REST_HP = 30, REST_USES = 40;

/** How many of those left standing come after the survivor. */
export const pursuit = (column, left) => thin(column, Math.min(3, Math.ceil(left / 3)));
/** How many wait at a building's street door on the way out. */
export const answer = (column, standing, coming) => Math.min(3, thin(column, Math.ceil(standing / 2)) + coming);
/** What a night costs a body with this many open wounds. */
export const nightCost = (hp, open) => (hp <= 21 ? 0 : Math.min(hp - 21, NIGHT_COST * open));

export class Journey {
  /** A new journey, or one day of it alone as practice. */
  constructor(seed, { column = false, practice = null } = {}) {
    this.road = journey(seed);
    this.seed = seed;
    this.column = column;
    this.practice = practice;
    this.day = practice ?? 1;
    this.floor = 0;
    this.storeys = new Map();
    this.coming = 0;
    this.answered = false;
    this.hasPass = false;
    this.posts = { saved: 0, lost: 0 };
    this.post = 'none';
    this.log = [];
    this.clock = 0;
    this.dayClock = 0;
    this.over = null;
    this.met = false;
    this.lines = [];
    this.begun = false;
    this.enter(null);
  }

  get today() {
    return this.road.days[this.day - 1];
  }

  get world() {
    return this.g.world;
  }

  get me() {
    return this.world.player;
  }

  /** Lays the day's ground (or a storey not yet seen) and sets people on it. */
  build(floor, body) {
    const d = this.today;
    const g = makeGround({
      seed: hash(d.seed, floor), names: d.sites ?? [], shape: d.shape, quarter: d.heading, mirrored: d.mirrored,
      build: d.building ? storey(d, floor) : null,
    });
    const w = g.world, rng = new Rng(hash(d.seed, floor, 'people'));
    w.sky = skyOf(d, floor);
    g.last = !d.building || floor === d.floors - 1;
    const most = cap(d, { column: this.column, pass: this.hasPass, floor });
    let start = g.start;
    if (d.wakes) {
      const inside = g.rooms[0].open.filter((q) => q.inside);
      if (inside.length > 0) start = inside.sort((a, b) => Math.hypot(a.x - g.start.x, a.y - g.start.y) - Math.hypot(b.x - g.start.x, b.y - g.start.y))[Math.min(6, inside.length - 1)];
    }
    if (body) this.carry(body, w, start);
    else {
      const me = w.add({ team: 'player', x: start.x, y: start.y, face: 0, player: true });
      issue(w, me, 'survivor', { rng: new Rng(hash(this.seed, 'survivor')), band: 'armband.blue' });
    }
    w.player.face = Math.atan2(g.exit.y - start.y, g.exit.x - start.x);
    g.arrived = start;
    const counts = d.number === DAYS ? g.rooms.map((_, i) => (i === g.rooms.length - 1 ? 1 : 0)) : share(most, g.rooms.length);
    garrison(g, { rng, counts, boost: d.gear, start });
    this.aims(g, rng);
    this.loot(g, rng, floor);
    w.onInteract = (p) => this.use(p);
    return g;
  }

  /** The named person, the wanted thing, or neither. */
  aims(g, rng) {
    const d = this.today, w = g.world;
    const last = g.rooms[g.rooms.length - 1];
    if (d.goal === 'eliminate' && g.last) {
      const there = w.people.filter((p) => p.team === 'hostile' && p.room === last.n);
      const all = there.length > 0 ? there : w.people.filter((p) => p.team === 'hostile');
      const who = all.sort((a, b) => Math.hypot(b.x - g.start.x, b.y - g.start.y) - Math.hypot(a.x - g.start.x, a.y - g.start.y))[0];
      if (who) {
        who.name = d.what;
        who.quarry = true;
        g.quarry = who.id;
      }
    }
    if (d.goal === 'recover' && g.last) {
      const far = [...last.open].sort((a, b) => Math.hypot(b.x - g.start.x, b.y - g.start.y) - Math.hypot(a.x - g.start.x, a.y - g.start.y));
      const at = far[rng.int(0, Math.min(3, far.length - 1))];
      const item = w.items.make(THINGS[d.thing].item);
      dropAt(w, item, at.x, at.y);
      item.place.x = at.x; item.place.y = at.y;
      g.wanted = item.id;
      g.search = { x0: last.x0, y0: last.y0, x1: last.x1, y1: last.y1 };
    }
  }

  /** Loose kit, more of it and better as the days go, and what stores hold. */
  loot(g, rng, floor) {
    const d = this.today, w = g.world, n = d.number;
    const used = w.people.map((p) => [p.x, p.y]);
    const far = (q, m) => used.every(([x, y]) => Math.hypot(x - q.x, y - q.y) > m);
    const spots = rng.shuffle(g.rooms.flatMap((r) => r.open).filter((q) => Math.hypot(q.x - g.start.x, q.y - g.start.y) > 6));
    const next = (near = null) => {
      const list = near ? spots.filter((q) => { const m = Math.hypot(q.x - g.arrived.x, q.y - g.arrived.y); return m > 1.4 && m < 7 && far(q, 1); }) : spots.filter((q) => far(q, 1.6));
      const q = list[0];
      if (q) {
        used.push([q.x, q.y]);
        spots.splice(spots.indexOf(q), 1);
      }
      return q ?? null;
    };
    const put = (item, q) => {
      if (!q) return w.items.drop(item);
      dropAt(w, item, q.x, q.y);
      item.loose = true;
      return item;
    };
    const guns = (cls, tags, tier, q, spare = 2) => {
      if (!q) return;
      const list = GUN_ITEMS.filter((x) => x.cls === cls && x.tags.some((t) => tags.includes(t)));
      const gd = byTier(rng, list, tier), { gun, ammo, feed } = makeGun(w, rng, gd, tier);
      put(gun, q);
      for (let k = 0; k < spare; k++) {
        const more = feed ? fullFeed(w, feed, ammo) : w.items.make(ammo.id, { n: Math.min(ammo.heap, gd.holds * 2) });
        put(more, { x: q.x + (k + 1) * 0.22, y: q.y + 0.18 });
      }
    };
    if (n === 1 && !this.column) {
      const classes = ['carbine', 'rifle', 'battle', 'smg', 'shotgun', 'dmr', 'lmg', 'pistol'];
      for (let k = 0; k < 14; k++) guns(classes[k % 8], ['mil', 'police'], 2.4, next(k < 4) ?? next(), k < 4 ? 3 : 1);
      for (const id of ['carrier.heavy', 'helmet.heavy', 'pack.large', 'rig.heavy', 'med.trauma_kit', 'med.tourniquet', 'grenade.frag', 'grenade.smoke', 'utility.ear_pro', 'part.red_dot', 'part.suppressor_556', 'part.vertical_grip']) put(w.items.make(id), next());
    } else {
      if (n < DAYS && !this.column) {
        guns('carbine', ['mil', 'police', 'old'], 1 + d.gear * 3, next());
        put(w.items.make('med.trauma_kit'), next());
      }
      const wornList = n < 5 ? ['helmet.light', 'soft.vest', 'pack.small', 'rig.light', 'carrier.light'] : ['helmet.heavy', 'carrier.heavy', 'pack.large', 'rig.heavy', 'carrier.light'];
      put(w.items.make(rng.pick(wornList)), next());
      put(w.items.make(rng.pick(['med.medkit', 'med.bandage', 'med.tourniquet', 'med.trauma_kit'])), next());
      if (n % 3 === 0) put(w.items.make('med.medkit'), next());
      if (n % 2 === 1) put(w.items.make(rng.pick(['grenade.smoke', 'utility.ear_pro', 'part.suppressor_9', 'part.suppressor_45', 'part.red_dot', 'part.holo', 'part.vertical_grip', 'part.compensator_556'])), next());
    }
    this.stock(w, rng);
    if (n > 1 && n < DAYS && floor === 0) {
      const at = [...g.rooms[0].open].filter((q) => far(q, 1.5)).sort((a, b) => Math.abs(Math.hypot(a.x - g.start.x, a.y - g.start.y) - 16) - Math.abs(Math.hypot(b.x - g.start.x, b.y - g.start.y) - 16))[0];
      if (at) g.post = { x: at.x, y: at.y };
    }
  }

  /** What lockers, crates, wardrobes and cabinets hold. */
  stock(w, rng) {
    const pickOf = (list) => rng.pick(list);
    const clothing = ofKind('clothing').filter((c) => c.slot !== 'band'), packs = ofKind('carry');
    const parts = ofKind('part').filter((p) => p.tier <= 2), ammo = ofKind('ammo').filter((a) => a.tier <= 2);
    const inside = {
      'container.cabinet': () => pickOf(ofKind('medical').filter((m) => m.treats !== 'kit')), 'container.wardrobe': () => (rng.chance(0.3) ? pickOf(packs) : pickOf(clothing)),
      'container.locker': () => (rng.chance(0.4) ? pickOf(parts) : rng.chance(0.4) ? pickOf(ammo) : pickOf(clothing.filter((c) => c.tags.includes('work')))),
      'container.crate': () => (rng.chance(0.5) ? pickOf(ammo) : rng.chance(0.4) ? pickOf(parts) : pickOf(packs)),
      'container.weapons_crate': () => (rng.chance(0.6) ? pickOf(ammo) : pickOf(ofKind('grenade'))),
    };
    for (const s of w.stores) {
      const make = inside[s.def];
      for (let k = rng.int(1, 2); make && k > 0; k--) {
        const what = make();
        const item = w.items.make(what.id, what.heap ? { n: rng.int(8, Math.min(30, what.heap)) } : {});
        const place = room(w.items, item, s);
        if (place) item.place = place;
        else w.items.drop(item);
      }
    }
  }

  /** Moves the survivor and all they have onto another ground. */
  carry(from, to, at) {
    const old = from.player;
    const items = from.items.ownedBy(old);
    const map = new Map(items.map((i) => [i.id, to.items.next++]));
    for (const i of items) {
      from.items.list.delete(i.id);
      i.id = map.get(i.id);
      const p = i.place;
      if (p.in !== undefined) p.in = map.get(p.in);
      if (i.mag) i.mag = map.get(i.mag) ?? null;
      if (i.parts) for (const k of Object.keys(i.parts)) i.parts[k] = map.get(i.parts[k]);
      if (i.next) i.next = 0;
      to.items.list.set(i.id, i);
    }
    const id = to.nextId++;
    for (const i of items) if (i.place.by !== undefined) i.place.by = id;
    from.people = from.people.filter((p) => p !== old);
    const me = to.add({ team: 'player', x: at.x, y: at.y, player: true, look: old.look });
    for (const k of ['hp', 'blood', 'shock', 'wounds', 'limbs', 'stamina', 'state', 'quick', 'stance', 'torch']) me[k] = old[k];
    me.id = id;
    for (const [slot, i] of Object.entries(old.worn)) me.worn[slot] = map.get(i);
    me.slots = old.slots.map((i) => (i ? map.get(i) : null));
    me.hands = old.hands ? map.get(old.hands) : null;
    me.lastGun = old.lastGun ? map.get(old.lastGun) ?? null : null;
    for (const w of me.wounds) w.at = 0;
    me.crouch = old.crouch;
    refresh(to, me);
    return me;
  }

  enter(body) {
    this.g = this.build(this.floor, body);
    if (this.today.building) this.storeys.set(this.floor, this.g);
  }

  /** Begins the day: the card is put away and the clock runs. */
  begin() {
    this.begun = true;
    this.lines = [];
  }

  /** Changes the road before the first step is taken. */
  otherRoad() {
    if (this.day !== 1 || this.begun || this.practice) return false;
    this.column = !this.column;
    this.enter(null);
    return true;
  }

  get standing() {
    let n = 0;
    for (const g of this.today.building ? this.storeys.values() : [this.g]) n += g.world.people.filter(fighting).length;
    return n;
  }

  /** One step of the day after the world's own. */
  step() {
    if (!this.begun || this.over) return;
    const w = this.world, me = this.me, d = this.today;
    w.step();
    this.clock += 1 / 60;
    this.dayClock += 1 / 60;
    if (me.state === 'dead') {
      this.over = 'dead';
      return;
    }
    this.met = this.isMet();
    if (d.wakes && !this.woke && this.dayClock > WAKE_AFTER) {
      this.woke = true;
      for (const p of w.people) if (p.mind) this.send(p, this.g.arrived);
    }
    if (w.steps % 20 === 0) this.pursue();
    this.calling();
  }

  isMet() {
    const d = this.today, w = this.world, me = this.me;
    if (d.goal === 'clear') return this.standing === 0;
    if (d.goal === 'reach') return true;
    if (d.goal === 'eliminate') {
      for (const g of this.today.building ? this.storeys.values() : [this.g]) {
        const who = g.quarry !== undefined && g.world.person(g.quarry);
        if (who) return !fighting(who);
      }
      return false;
    }
    return w.items.ownedBy(me).some((i) => i.def === THINGS[d.thing].item);
  }

  send(p, at) {
    p.mind.foe = { id: this.me.id, x: at.x, y: at.y, z: 0, vx: 0, vy: 0, at: this.world.time, seen: false };
    p.mind.posture = 'free';
    p.mind.alertUntil = this.world.time + 35;
  }

  /** Those left standing yesterday catch up. */
  pursue() {
    const me = this.me;
    if (this.coming <= 0 || this.today.building || this.dayClock < PURSUIT_AFTER) return;
    if (Math.hypot(me.x - this.g.arrived.x, me.y - this.g.arrived.y) < PURSUIT_FAR) return;
    const n = this.arrive(this.coming);
    this.coming = 0;
    if (n > 0) this.world.say(me, `${n === 1 ? 'ONE HAS' : `${n} HAVE`} CAUGHT UP WITH YOU`);
  }

  /** Brings people onto the ground out of sight of the survivor. */
  arrive(n) {
    const w = this.world, me = this.me;
    const rng = new Rng(hash(this.today.seed, 'arrive', w.steps));
    let put = 0;
    for (let k = 0; k < 400 && put < n; k++) {
      const a = rng.next() * Math.PI * 2, r = rng.range(14, 26);
      const at = w.nav.near(me.x + Math.cos(a) * r, me.y + Math.sin(a) * r, 1);
      if (!at || !w.nav.reached(this.g.reach, at[0], at[1])) continue;
      if (w.people.some((p) => p.state !== 'dead' && Math.hypot(p.x - at[0], p.y - at[1]) < 1.5)) continue;
      if (w.clearLine(me.x, me.y, 1.6, at[0], at[1], 1.5)) continue;
      const p = addHostile(w, rng, { x: at[0], y: at[1], kind: 'militia', boost: this.today.gear, band: this.g.band, room: this.g.rooms.length - 1 });
      this.send(p, me);
      put++;
    }
    return put;
  }

  /** The field post: a call that must be held, or is lost. */
  call() {
    const w = this.world, me = this.me, post = this.g.post;
    if (!post || this.post !== 'none' || Math.hypot(me.x - post.x, me.y - post.y) > 2) return false;
    if (this.today.building !== null && this.floor !== 0) return false;
    const clinic = this.today.region === 'block' || (this.today.sites ?? []).includes('ward');
    if (clinic) {
      const kit = this.kitWith(REST_USES);
      if (!kit) {
        w.say(me, 'THE CLINIC WANTS A MEDKIT FOR IT');
        return false;
      }
      this.spend(kit, REST_USES);
    }
    this.post = 'calling';
    this.postAt = this.dayClock;
    for (const p of w.people) if (p.mind && fighting(p)) this.send(p, post);
    w.emit({ kind: 'radio', x: post.x, y: post.y, z: 1, db: 74 });
    return true;
  }

  calling() {
    if (this.post !== 'calling') return;
    const me = this.me, post = this.g.post;
    if (!post || Math.hypot(me.x - post.x, me.y - post.y) > 2 || me.state !== 'up') {
      this.post = 'lost';
      this.posts.lost++;
      this.world.say(me, 'THE SIGNAL IS LOST');
    } else if (this.dayClock - this.postAt >= POST_HOLD) {
      this.post = 'saved';
      this.posts.saved++;
      this.world.say(me, 'THEY HEARD YOU');
    }
  }

  kitWith(uses) {
    return this.world.items.ownedBy(this.me).filter((i) => def(i.def).treats === 'kit' && i.uses >= uses).sort((a, b) => a.uses - b.uses)[0] ?? null;
  }

  spend(kit, uses) {
    kit.uses -= uses;
    if (kit.uses <= 0) this.world.useUp(kit);
  }

  get canRest() {
    const me = this.me;
    const hurt = me.hp < 100 || me.shock > 0.02 || Object.values(me.limbs).some((v) => v > 0.02);
    return !this.begun && hurt && this.kitWith(REST_USES) !== null;
  }

  rest() {
    if (!this.canRest) return false;
    const me = this.me;
    this.spend(this.kitWith(REST_USES), REST_USES);
    me.hp = Math.min(100, me.hp + REST_HP);
    me.shock = Math.max(0, me.shock - 0.3);
    const worst = Object.keys(me.limbs).sort((a, b) => me.limbs[b] - me.limbs[a])[0];
    me.limbs[worst] *= 0.5;
    if (me.state === 'down' && me.hp > 20) me.state = 'up';
    refresh(this.world, me);
    return true;
  }

  /** What F answers here: stairs, or the way out. */
  at() {
    const me = this.me, g = this.g;
    const by = (q) => q && Math.hypot(me.x - q.x, me.y - q.y) < 1.7;
    if (this.today.building) {
      if (by(g.on)) return this.today.building && BUILDINGS[this.today.building].down ? 'down' : 'up';
      if (by(g.back)) return this.floor === 0 ? 'out' : BUILDINGS[this.today.building].down ? 'up back' : 'down back';
      return null;
    }
    return by(g.exit) ? 'out' : null;
  }

  use() {
    const at = this.at();
    if (!at) return;
    if (at === 'out') return void this.leave();
    this.climb(this.floor + (at.endsWith('back') ? -1 : 1));
  }

  climb(to) {
    const back = to < this.floor, from = this.world;
    const old = this.storeys.get(to);
    this.floor = to;
    if (!old) this.enter(from);
    else {
      this.g = old;
      this.carry(from, old.world, back ? old.on : old.back);
      old.world.player.face = Math.atan2(old.world.h / 2 - old.world.player.y, old.world.w / 2 - old.world.player.x);
    }
    this.met = this.isMet();
    // The building answers once, when what was wanted reaches the street.
    if (to === 0 && this.met && this.today.goal !== 'reach' && !this.answered) {
      this.answered = true;
      const n = this.arrive(answer(this.column, this.standing, this.coming));
      this.coming = 0;
      if (n > 0) this.world.say(this.me, `${n} AT THE STREET DOOR`);
    }
  }

  /** How many would be waiting at the street door now. */
  get waiting() {
    return this.today.building && !this.answered ? answer(this.column, this.standing, this.coming) : 0;
  }

  leave() {
    if (!this.isMet()) {
      this.world.say(this.me, `NOT YET: ${order(this.today).toUpperCase()}`);
      return false;
    }
    if (this.me.state !== 'up') {
      this.world.say(this.me, 'GET UP FIRST');
      return false;
    }
    const me = this.me, d = this.today, left = this.standing;
    let down = 0;
    for (const g of d.building ? this.storeys.values() : [this.g]) down += g.world.people.filter((p) => p.team === 'hostile' && p.state === 'dead').length;
    this.log.push({ day: d.number, title: d.title, said: d.said, goal: d.goal, left, down, seconds: Math.round(this.dayClock) });
    if (d.thing === 'pass' && this.world.items.ownedBy(me).some((i) => def(i.def).paper)) this.hasPass = true;
    if (this.practice || d.number === DAYS) {
      this.ending = this.endingOf(me);
      this.over = 'out';
      return true;
    }
    const open = openWounds(me);
    const cost = nightCost(me.hp, open);
    const body = this.world;
    const saved = this.post === 'saved';
    this.day++;
    this.floor = 0;
    this.storeys = new Map();
    this.answered = false;
    this.begun = false;
    this.woke = false;
    this.dayClock = 0;
    this.post = 'none';
    this.enter(body);
    const now = this.me;
    now.hp -= cost;
    for (const w of now.wounds) w.open = false;
    now.wounds = [];
    now.shock = Math.max(0, now.shock - 0.2);
    now.blood = Math.min(1, now.blood + 0.25);
    now.stamina = 1;
    for (const k of Object.keys(now.limbs)) now.limbs[k] = Math.max(0, now.limbs[k] - 0.12);
    this.coming = saved || this.day === DAYS ? 0 : pursuit(this.column, left);
    this.met = this.isMet();
    this.lines = this.morning({ left, cost, open, saved, down, thing: d.thing });
    return true;
  }

  /** What yesterday changed, said on the next card. */
  morning({ left, cost, open, saved, down, thing }) {
    const out = [];
    if (saved) out.push('Your call was answered. Nobody follows you today.');
    else if (this.coming > 0) out.push(`You left ${left} standing. ${this.coming === 1 ? 'One is' : `${this.coming} are`} coming after you.`);
    else if (left === 0) out.push('Nobody was left to follow you.');
    if (cost > 0) out.push(`${open === 1 ? 'A wound' : `${open} wounds`} closed in the night. It took ${cost} hit points.`);
    if (thing === 'pass') out.push('The pass is inside your jacket. The pickets ahead will be thinner.');
    else if (thing) out.push(`${THINGS[thing].name[0].toUpperCase()}${THINGS[thing].name.slice(1)} is in your kit.`);
    if (down === 0) out.push('You crossed yesterday without putting anyone down.');
    if (this.day === 6) out.push(`Half way. ${this.log.reduce((n, l) => n + l.down, 0)} down, ${this.log.reduce((n, l) => n + l.left, 0)} left standing.`);
    if (this.day === DAYS) out.push('One person stands between you and the way out.');
    if (this.me.hp < 40) out.push(`You woke on ${Math.round(this.me.hp)} hit points.`);
    return out;
  }

  endingOf(me) {
    if (this.practice) return 'practice';
    if (this.posts.saved >= 3) return 'convoy';
    if (this.posts.lost > 0) return 'cut off';
    return me.hp < 50 ? 'evacuated' : 'alone';
  }
}

export { bindQuick, giveMind, Items, move, stow, order };
