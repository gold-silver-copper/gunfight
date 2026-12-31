// One full fight, and the roads and sleeping districts around it.

import { apart } from '../core/math.js';
import { hash, Rng } from '../core/rng.js';
import { clock } from '../modes/quick.js';
import { against } from '../sim/bots.js';
import { bleeding } from '../sim/health.js';
import { issue } from '../sim/loadout.js';
import { idle } from '../sim/people.js';
import { Region, rest } from './clock.js';
import { able, bury, elapse, holder, join, sleep, wake } from './district.js';
import { arrive, crossing, gate, leave } from './road.js';
import { settle } from './settle.js';

export class Roam {
  constructor({ seed }) {
    this.kind = 'region';
    this.options = { seed };
    this.region = new Region(seed);
    this.begun = true;
    this.enter(this.region.places.find((d) => holder(d) === 'others').n);
    this.traveller();
  }

  get world() { return this.g.world; }
  get me() { return this.world.player; }
  get clock() { return this.region.time - this.born; }

  enter(n) {
    const d = this.here = this.region.places[n];
    this.region.catchUp(d);
    const world = wake(d, this.region.time);
    world.sky = this.region.sky.read(this.region.time);
    this.attach(world, d.roads.map((r) => ({ ...r, ...gate(world, r) })));
  }

  attach(world, gates) {
    world.onInteract = (p) => { if (p === this.me) this.leaving = this.at(); };
    this.g = { world, gates };
  }

  traveller() {
    const id = this.region.next++, rng = new Rng(hash(this.options.seed, id));
    const road = this.here.roads[0], at = crossing(this.world, road);
    const p = this.world.add({ team: 'player', ...at, face: Math.atan2(-road.dy, -road.dx) });
    p.id = id;
    issue(this.world, p, 'survivor', { rng, band: 'armband.blue', marked: true });
    this.region.outsiders.push({ id, at: this.region.time, n: this.here.n });
    this.take(p);
  }

  take(p) {
    this.over = null;
    this.born = this.region.time;
    this.world.player = p;
    this.chart = { links: [], names: {} };
    this.learn();
    if (p.mind) {
      p.grudges = p.mind.grudges;
      delete p.mind;
      p.surrendered = false;
      p.intent = idle();
      for (const q of this.world.squads) q.of = q.of.filter((id) => id !== p.id);
    }
  }

  /** An ally here or elsewhere, including one still on a road. */
  another() {
    const r = this.region;
    const rank = (p) => !able(p) ? 2 : p.wounds && bleeding(p) ? 1 : 0;
    const friend = (p) => p.team === 'others' && p.state !== 'dead';
    const local = this.here.people.find((p) => friend(p) && !rank(p));
    if (local) return this.take(local);
    this.sleep();
    for (const d of r.places) r.catchUp(d);
    const [next] = r.everyone.filter(friend).sort((a, b) => rank(a) - rank(b));
    if (next) {
      const d = r.places.find((q) => q.people.includes(next));
      if (d) this.enter(d.n);
      else {
        // One place at the gate is reserved for the person being followed.
        const road = r.queue.find((e) => e.party.includes(next));
        road.party.splice(road.party.indexOf(next), 1);
        r.advance(road.at);
        this.enter(road.n);
        join(this.here, this.world, [next]);
      }
      return this.take(this.world.person(next.id));
    }
    this.enter(this.here.n);
    this.traveller();
  }

  sleep() {
    const w = this.world;
    settle(w);
    this.region.advance(w.time, this.here, w);
    sleep(this.here, w);
    this.region.due(this.here);
  }

  at() {
    return this.g.gates.find((q) => apart(this.me, q) < 4);
  }

  /** The local ways out are on the plan. A road sign gives the far end. */
  learn() {
    const { n, name } = this.here, { names, links } = this.chart;
    names[n] = name;
    this.chart.here = n;
    for (const q of this.g.gates) {
      if (apart(this.me, q) > 8) continue;
      names[q.to] = this.region.places[q.to].name;
      const a = Math.min(n, q.to), b = Math.max(n, q.to);
      if (!links.some((r) => r.a === a && r.b === b)) links.push({ a, b, minutes: q.seconds / 60 });
    }
  }

  prompt() {
    const q = this.at();
    if (!q) return '';
    const warning = bleeding(this.me) * q.seconds >= this.me.hp ? '   WILL BLEED OUT' : '';
    return `[use] WALK TO ${this.chart.names[q.to].toUpperCase()}   ${q.seconds / 60} MIN${warning}`;
  }

  get canRest() {
    const w = this.world, p = this.me;
    if (!able(p) || p.held || w.rounds.length || w.thrown.some((t) => t.live) || w.waves.length) return false;
    if (w.holder !== 'others' && w.people.some((o) => o !== p && able(o))) return false;
    return !w.people.some((o) => able(o) && against(w, o, p) && (o.mind?.foe?.id === p.id || w.squads.some((q) => q.news?.id === p.id && q.of.includes(o.id))));
  }

  get hour() {
    const minutes = Math.floor(this.region.time / 60) + this.region.sky.hour * 60;
    return [Math.floor(minutes / 60) % 24, minutes % 60].map((v) => String(v).padStart(2, '0')).join(':');
  }

  waitHere() {
    if (!this.canRest) return 'Not safe to rest';
    const w = this.world, r = this.region;
    settle(w);
    r.advance(w.time, this.here, w);
    const until = r.time + 4 * 3600;
    if (this.canRest) r.advance(until, this.here, w, true);
    elapse(w, r.time);
    if (this.me.state === 'dead') this.over = 'dead';
    return r.time < until ? 'Rest interrupted' : 'Rested four hours';
  }

  lines() {
    return { left: this.here.name.toUpperCase(), right: `${this.hour}   ${clock(this.clock)}   SEED ${this.options.seed}` };
  }

  walk(road) {
    const p = leave(this.here, this.me, this.world), until = this.region.time + road.seconds;
    this.sleep();
    this.region.advance(Math.max(until, this.region.time));
    rest(p, road.seconds);
    this.enter(road.to);
    const back = this.here.roads.find((q) => q.to === p.from);
    this.world.player = arrive(this.world, p, crossing(this.world, back));
    if (p.state === 'dead') bury(this.world, p);
    this.learn();
  }

  step() {
    const w = this.world, p = this.me;
    this.leaving = null;
    w.step();
    this.region.advance(w.time, this.here, w);
    this.learn();
    if (this.leaving && p.state === 'up') this.walk(this.leaving);
    if (p.state === 'dead') this.over = 'dead';
  }
}
