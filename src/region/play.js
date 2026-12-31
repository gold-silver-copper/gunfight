// One full fight, and the roads and sleeping districts around it.

import { apart } from '../core/math.js';
import { hash, Rng } from '../core/rng.js';
import { clock } from '../modes/quick.js';
import { issue } from '../sim/loadout.js';
import { idle } from '../sim/people.js';
import { Region, rest } from './clock.js';
import { bury, holder, join, sleep, wake } from './district.js';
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
    world.onInteract = (p) => { if (p === this.me) this.leaving = this.at(); };
    this.g = { world, gates: d.roads.map((r) => ({ ...r, ...gate(world, r) })) };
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
    const r = this.region, friend = (p) => p.team === 'others' && p.state !== 'dead';
    const local = this.here.people.find(friend);
    if (local) return this.take(local);
    this.sleep();
    for (const d of r.places) {
      if (!d.people.some(friend)) continue;
      r.catchUp(d);
      if (!d.people.some(friend)) continue;
      this.enter(d.n);
      return this.take(this.world.people.find(friend));
    }
    const road = r.queue.find((e) => e.party.some(friend));
    if (road) {
      // One place at the gate is reserved for the person being followed.
      const [p] = road.party.splice(road.party.findIndex(friend), 1);
      r.advance(road.at);
      this.enter(road.n);
      join(this.here, this.world, [p]);
      return this.take(this.world.person(p.id));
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
    return q ? `[use] WALK TO ${this.chart.names[q.to].toUpperCase()}   ${q.seconds / 60} MIN` : '';
  }

  lines() {
    return { left: this.here.name.toUpperCase(), right: `${clock(this.clock)}   SEED ${this.options.seed}` };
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
