// A journey under way: one ground after another, and what each asks.

import { apart } from '../core/math.js';
import { Rng, hash } from '../core/rng.js';
import { Fight } from '../modes/quick.js';
import { issue } from '../sim/loadout.js';
import { has } from '../sim/items.js';
import { patrolTo } from '../sim/squads.js';
import { addUndead } from '../sim/undead.js';
import { DT, fighting } from '../sim/world.js';
import { TRADES, attended } from '../sim/trade.js';
import { heldGun } from '../sim/weapon.js';
import { groundOf, hiddenFrom } from './grounds.js';
import { pack, rested, unpack } from './kit.js';
import { DAYS, ORDERS, planRoad } from './road.js';

/** From how near (m) the way out is taken. */
const WAY_OUT = 3.5;
/** How long one holds out (s), and how often more of the dead come meanwhile. */
const HOLDS = 150, COMES = 5;
/** So quiet (s), and somebody comes to look. */
const QUIET = 25, AGAIN = 15;
const COMPASS = ['EAST', 'NORTH-EAST', 'NORTH', 'NORTH-WEST', 'WEST', 'SOUTH-WEST', 'SOUTH', 'SOUTH-EAST'];

/** Which way something is, and how far. */
const towards = (from, to) => `${COMPASS[((Math.round(Math.atan2(to.y - from.y, to.x - from.x) / (Math.PI / 4)) % 8) + 8) % 8]}, ${Math.round(apart(from, to))} M`;

export class Journey extends Fight {
  /** From its first day, or from the morning of stop `at` with what was kept. */
  constructor({ seed, at = 0, kept = null, tally = { killed: 0, time: 0 } }) {
    super('journey', { seed }, null);
    Object.assign(this, { road: planRoad(seed), at, kept, tally });
    this.arrive();
  }

  get stop() {
    return this.road[this.at];
  }

  /** Sets foot on the next ground. */
  arrive() {
    const { stop } = this, g = (this.g = groundOf(stop)), w = g.world, me = w.add({ team: 'player', x: g.start.x, y: g.start.y, face: Math.atan2(g.exit.y - g.start.y, g.exit.x - g.start.x), player: true });
    if (this.kept) unpack(w, me, structuredClone(this.kept));
    else issue(w, me, 'traveller', { rng: new Rng(hash(this.options.seed, 'kit')), band: 'armband.blue', marked: true });
    // Among friends one need not hide.
    me.torch = !!stop.camp;
    g.gates = [g.exit];
    w.events = [];
    w.onInteract = (p) => { if (p === me && this.atExit && this.met) this.leave(); };
    Object.assign(this, { over: null, clock: 0, came: 0, comesAt: COMES, quietAt: QUIET, shots: 0, met: stop.asks === 'reach' || stop.asks === 'rest' });
  }

  get atExit() {
    return this.me.state === 'up' && apart(this.g.exit, this.me) < WAY_OUT;
  }

  /** Where there is most to be got to now, if it is a place. */
  get goal() {
    const { stop, g } = this;
    return this.met ? g.exit : stop.asks === 'take' ? g.case.place.in ?? g.case.place : stop.asks === 'hold' ? this.me : null;
  }

  /** Who is still in the way. */
  get left() {
    return this.world.people.filter((p) => fighting(p) || (p.undead && p.state !== 'dead')).length;
  }

  goOn() {
    const { stop, me, world: w } = this;
    if (stop.asks === 'hold') this.hold();
    if (!this.met && (stop.asks === 'clear' ? this.left === 0 : stop.asks === 'take' ? has(me, this.g.case) : stop.asks === 'hold' && this.clock >= HOLDS)) {
      this.met = true;
      w.say(me, stop.asks === 'hold' ? 'IT IS LIGHT. THE WAY IS OPEN' : 'DONE. NOW GET OUT');
    }
    // A fight that has gone cold comes looking for you.
    if (w.shots !== this.shots) { this.shots = w.shots; this.quietAt = Math.max(this.quietAt, this.clock + QUIET); }
    if (stop.living > 0 && this.clock > this.quietAt) { this.quietAt = this.clock + AGAIN; patrolTo(w, me); }
  }

  /** More of the dead, from wherever they are not seen to come. */
  hold() {
    const { stop, me, world: w } = this;
    if (this.clock < this.comesAt || this.clock > HOLDS) return;
    this.comesAt += COMES;
    const many = Math.round((stop.dead * Math.min(1, this.clock / (HOLDS * 0.85))) - this.came);
    for (const q of hiddenFrom(this.g, w.rng, me, 18).slice(0, many)) {
      const z = addUndead(w, { ...q, id: w.nextId++, seed: stop.seed });
      z.mind.after = { id: me.id, x: me.x, y: me.y, until: w.time + 90 };
      this.came++;
    }
  }

  /** Out, alive, and on to whatever is next. */
  leave() {
    const { tally, stop } = this;
    this.tally = { killed: tally.killed + this.world.people.filter((p) => p !== this.me && p.killedBy?.by === this.me.id).length, time: tally.time + this.clock };
    const kept = pack(this.world, this.me);
    this.kept = structuredClone(stop.camp ? kept : rested(kept));
    this.over = stop.last ? 'won' : 'through';
  }

  onward() {
    this.at++;
    this.arrive();
  }

  /** What is kept of a journey: the morning of the day one is on, or of the next once that is done. Nothing of one that is over. */
  keep() {
    if (this.over === 'dead' || this.over === 'won') return null;
    const at = this.at + (this.over === 'through' ? 1 : 0);
    return { seed: this.options.seed, at, day: this.road[at].day, kept: this.kept, tally: this.tally };
  }

  /** The counter within reach, if somebody is at it. */
  get shop() {
    return this.world.stores.find((s) => s.trade && attended(this.world, this.me, s));
  }

  prompt() {
    const { shop, me } = this;
    if (shop && me.state === 'up') return heldGun(me) ? 'PUT YOUR GUN AWAY TO TRADE' : `[kit] TRADE WITH THE ${TRADES[shop.trade].title.toUpperCase()}`;
    if (!this.atExit) return '';
    return this.met ? '[use] MOVE ON' : `NOT YET: ${ORDERS[this.stop.asks].toUpperCase()}`;
  }

  /** The two lines over the fight: what is asked, and how far along one is. */
  lines() {
    const { stop, me, g, world: w } = this, out = `WAY OUT ${towards(me, g.exit)}`;
    const shops = stop.camp ? w.stores.filter((s) => s.trade).map((s) => `${TRADES[s.trade].title.toUpperCase()} ${towards(me, s.place)}`).join('   ') : '', now = shops || (this.met ? out : { clear: () => `${this.left} LEFT`, take: () => `THE CASE ${towards(me, this.goal)}`, hold: () => `${Math.ceil(HOLDS - this.clock)} S` }[stop.asks]());
    return { left: stop.camp ? now : `${this.met && stop.asks !== 'reach' ? 'DONE' : ORDERS[stop.asks].toUpperCase()}   ${now}`, right: stop.camp ? `NIGHT ${stop.day}` : `DAY ${stop.day} OF ${DAYS}   ${stop.title.toUpperCase()}` };
  }

  /** All that the pages between say of a stop, and of the road. */
  card() {
    const tell = (s) => s && { day: s.day, camp: !!s.camp, title: s.title, brief: s.brief, order: ORDERS[s.asks], asks: s.asks, sky: s.sky, living: s.living, dead: s.dead };
    return { ...tell(this.stop), of: DAYS, next: tell(this.road[this.at + 1]) ?? null, tally: this.tally, hp: Math.round(this.over === 'through' ? this.kept.body.hp : this.me.hp) };
  }

  step() {
    super.step();
    if (this.over === 'dead') this.tally = { ...this.tally, time: this.tally.time + DT };
  }
}
