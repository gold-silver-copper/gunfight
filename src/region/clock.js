// The clock jumps from one departure, arrival, fight or dressing to the next.
// Stores are person-seconds, reckoned only when the roster can change.

import { apart } from '../core/math.js';
import { Rng, hash } from '../core/rng.js';
import { ache, after, fresh } from '../sim/body.js';
import { against } from '../sim/bots.js';
import { bleeding } from '../sim/health.js';
import { muster } from '../sim/squads.js';
import { DOWN_HP } from '../sim/people.js';
import { able, bands, clearBodies, holder, join } from './district.js';
import { gate, leave } from './road.js';
import { SKY_STEP, Sky } from './sky.js';

const HOUR = 3600, DAY = 24 * HOUR;
const names = ['Ford', 'Mill', 'Heath', 'Quay', 'Vale', 'Ridge'];
const alive = (p) => p.state !== 'dead';
const wounded = (p) => alive(p) && ((p.state === 'down' && !p.surrendered) || (p.wounds && bleeding(p) > 0));

/** A body between two events, or on the road. */
export function rest(p, seconds) {
  if (!alive(p) || !p.wounds || seconds <= 0) return;
  Object.assign(p, after(p, seconds));
  const loss = bleeding(p);
  if (loss) {
    const points = Math.min(p.hp, seconds * (p.state === 'down' ? Math.max(loss, 0.6) : loss));
    p.hp -= points;
    ache(p, points);
    if (p.hp <= 0) p.state = 'dead';
    else if (p.hp <= DOWN_HP) p.state = 'down';
  } else if (p.state === 'down' && !p.surrendered) {
    p.hp = Math.min(DOWN_HP + 1, p.hp + seconds * 2);
    if (p.hp > DOWN_HP) p.state = 'up';
  }
}

/** Charge up to an event, never to the end of a caller's arbitrary slice. */
function account(d, at, awake) {
  const gap = at - d.at;
  if (gap <= 0) return;
  const mouths = d.people.filter(alive).length, hands = d.people.filter(able).length;
  // A small garrison can put something by. A large one eats through its stores.
  const yieldRate = Math.min(d.fields, 1.25 * hands);
  d.stores = Math.min(DAY * d.fields, Math.max(0, d.stores + gap * (yieldRate - mouths)));
  if (!awake) for (const p of d.people) rest(p, gap);
  d.at = at;
}

export class Region {
  constructor(seed) {
    this.rng = new Rng(hash(seed, 'roads'));
    this.time = 0;
    this.next = 10000;
    this.queue = [];
    this.sky = new Sky(seed);
    this.after(this.sky.rng.int(3, 7) * HOUR, 'weather');
    this.outsiders = [];
    this.burials = [];
    const strength = this.rng.shuffle([5, 22, 28, 34, 42, 50]);
    const teams = this.rng.shuffle([...Object.keys(bands), ...Object.keys(bands)]);
    this.places = names.map((name, n) => {
      const team = teams[n];
      const people = Array.from({ length: strength[n] }, () => ({ id: this.next++, team, state: 'up' }));
      this.after(this.rng.int(40, 160), 'march', n);
      return { name, n, fields: this.rng.int(18, 36), seed: hash(seed, name), at: 0, stores: this.rng.int(4, 18) * 3600 * people.length, people, roads: [] };
    });
    this.after(DAY, 'day');
    for (const [a, b] of [[0, 1], [1, 2], [3, 4], [4, 5], [0, 3], [1, 4], [2, 5], [0, 4], [1, 5]]) {
      const seconds = this.rng.int(2, 8) * 60;
      for (const [n, to] of [[a, b], [b, a]]) this.places[n].roads.push({ to, seconds, dx: to % 3 - n % 3, dy: Math.floor(to / 3) - Math.floor(n / 3) });
    }
  }

  after(delay, what, n, party = [], supplies = 0) {
    this.queue.push({ at: this.time + delay, what, n, party, supplies });
    this.queue.sort((a, b) => a.at - b.at);
  }

  /** Everyone accounted for, including those on the roads and those buried. */
  get everyone() {
    return [...this.burials, ...this.places.flatMap((d) => d.people), ...this.queue.flatMap((e) => e.party)];
  }

  advance(until, here = null, world = null, resting = false) {
    const was = this.time;
    while (this.queue[0]?.at <= until) {
      const { at, what, n, party, supplies } = this.queue.shift(), d = this.places[n], w = d === here ? world : null;
      this.time = at;
      if (what === 'weather') {
        this.sky.change(at);
        this.after(this.sky.rng.int(3, 7) * HOUR, 'weather');
        continue;
      }
      if (what === 'day') {
        this.day(here);
        continue;
      }
      account(d, at, w && !resting);
      if (what === 'gate') this.atGate(d, w, resting);
      if (what === 'march') this.march(d, w, resting);
      if (party.length && (what === 'come' || this.enters(d, party))) {
        if (d.people.filter(alive).length + party.length > 68) this.after(120, 'come', n, party, supplies);
        else {
          d.stores = Math.min(DAY * d.fields, d.stores + supplies);
          if (w) {
            join(d, w, party);
            if (resting && party.some((p) => against(w, p, w.player))) until = at;
          } else d.people.push(...party);
        }
      }
      if (w) {
        if (resting && !able(w.player)) until = at;
        continue;
      }
      if (what === 'fight') this.fight(d);
      if (what === 'care') {
        for (const p of d.people.filter(wounded)) {
          if (d.stores <= 0) p.state = 'dead';
          else {
            for (const wound of p.wounds) wound.open = false;
            if (!p.surrendered) p.state = 'up';
            p.hp = Math.max(DOWN_HP + 1, p.hp);
          }
        }
      }
      this.due(d);
    }
    this.time = until;
    if (here) {
      account(here, until, !resting);
      world.holder = holder(here);
      if (Math.floor(was / SKY_STEP) !== Math.floor(until / SKY_STEP)) world.sky = this.sky.read(until);
    }
  }

  /** Before waking, charge the last part of the gap. */
  catchUp(d) {
    account(d, this.time, false);
  }

  due(d) {
    for (const p of d.people) if (!alive(p)) p.diedAt ??= this.time;
    const once = (what, delay) => {
      if (!this.queue.some((e) => e.what === what && e.n === d.n)) this.after(delay, what, d.n);
    };
    if (d.people.some(wounded)) once('care', 30);
    if (new Set(d.people.filter(able).map((p) => p.team)).size > 1) once('fight', 90);
  }

  /** Once a day replacements come in by road, up to each band's losses. */
  day(here) {
    this.after(DAY, 'day');
    for (const d of this.places) {
      const by = holder(d);
      if (d === here || !by) continue;
      for (const { id, team, diedAt } of clearBodies(d, this.time - 3 * DAY)) {
        this.burials.push({ id, team, diedAt, state: 'dead', by, at: this.time, n: d.n });
      }
    }
    for (const team of Object.keys(bands)) {
      const lost = this.everyone.filter((p) => p.team === team && !alive(p)).length;
      const need = lost - this.outsiders.filter((o) => o.team === team).length;
      if (need <= 0) continue;
      const own = this.places.filter((d) => holder(d) === team);
      const d = this.rng.pick(own.length ? own : this.places), road = this.rng.pick(d.roads);
      const party = Array.from({ length: Math.min(need, 5) }, () => {
        const id = this.next++;
        this.outsiders.push({ id, team, at: this.time, n: d.n });
        return { id, team, state: 'up', from: road.to };
      });
      this.after(road.seconds, 'come', d.n, party);
    }
  }

  march(d, w, resting = false) {
    const hungry = !d.stores;
    this.after(this.rng.int(16, 36) * (hungry ? 30 : 60), 'march', d.n);
    const team = holder(d);
    if (!team || d.moving) return;
    const ready = d.people.filter((p) => p.team === team && able(p) && !wounded(p) && p !== w?.player);
    if (ready.length < 4) return;
    // Small parties trade and scout. A larger force gathers only on recent news.
    const fresh = (r) => r.report?.by === team && this.time - r.report.at < 4 * HOUR;
    const road = this.rng.weighted(d.roads.map((r) => [r, !fresh(r) ? 3 : r.report.team === team ? 7 : 1]));
    let size = Math.min(3, Math.floor(ready.length / 2));
    const strength = Math.min(24, Math.floor(ready.length * 0.6));
    if (fresh(road) && road.report.team !== team && road.report.up <= strength && this.time >= (d.gathered ?? HOUR)) {
      size = strength;
      d.gathered = this.time + this.rng.int(2, 4) * DAY;
    }
    const party = this.rng.shuffle(ready).slice(0, size);
    if (!w || resting) return this.send(d, road, party, w);
    const ids = party.map((p) => p.id);
    for (const q of w.squads) q.of = q.of.filter((id) => !ids.includes(id));
    muster(w, party);
    d.moving = { ids, road };
    this.atGate(d, w);
  }

  /** They can be stopped on their way out. Only those reaching the gate go. */
  atGate(d, w, resting = false) {
    const { ids, road } = d.moving, at = w && !resting && gate(w, road);
    const group = d.people.filter((p) => ids.includes(p.id) && able(p) && !wounded(p) && p !== w?.player);
    const off = group.filter((p) => !at || apart(p, at) < 3);
    if (off.length) this.send(d, road, off, w);
    const left = group.filter((p) => !off.includes(p));
    if (!left.length) {
      delete d.moving;
      return;
    }
    for (const { mind } of left) {
      Object.assign(mind, { posture: 'free', hurry: true, waitAt: 0, beat: null, goal: [at.x, at.y] });
    }
    d.moving.ids = left.map((p) => p.id);
    this.after(1, 'gate', d.n);
  }

  send(d, road, party, w = null, regroup = null) {
    const delay = regroup ?? 0;
    for (const p of party) {
      leave(d, p, w);
      rest(p, delay + road.seconds);
    }
    this.after(road.seconds + delay, regroup === null ? 'visit' : 'come', road.to, party);
  }

  /** Reports from the gate. Relieve a thin post, bring back surplus from a
   * friendly one, or turn back before a stronger band unless intercepted. */
  enters(d, party) {
    const { team, from } = party[0], home = this.places[from], road = home.roads.find((r) => r.to === d.n);
    const own = holder(d), up = d.people.filter(able).length;
    road.report = { by: team, at: this.time, team: own, up };
    let supplies = 0;
    if (own === team) {
      if (home.people.filter(able).length > up + party.length) return true;
      supplies = Math.min(HOUR * party.length, Math.max(0, (d.stores - home.stores) / 2));
      d.stores -= supplies;
    } else if (up <= party.length || this.rng.chance(0.05)) return true;
    for (const p of party) {
      p.from = d.n;
      rest(p, road.seconds);
    }
    this.after(road.seconds, 'come', from, party, supplies);
    return false;
  }

  /** A short clash. The side that breaks withdraws, regrouping if cut off. */
  fight(d) {
    const forces = Object.keys(bands).map((team) => d.people.filter((p) => p.team === team && able(p))).filter((a) => a.length);
    if (forces.length < 2) return;
    const broken = this.rng.weighted(forces.map((a) => [a, 1 / (a.length * a.length)]));
    const team = broken[0].team;
    if (this.rng.chance(0.65)) {
      const p = broken.pop();
      if (!d.stores || this.rng.chance(0.5)) p.state = 'dead';
      else {
        if (!p.limbs) Object.assign(p, fresh(), { limbs: { lung: 0 } });
        ache(p, (p.hp ?? 100) - DOWN_HP);
        p.state = 'down';
        p.hp = DOWN_HP;
        (p.wounds ??= []).push({ part: 'torso', rate: 0.2, damage: 20, tied: false, open: true, at: this.time });
      }
    }
    if (!broken.length) return;
    const friends = d.roads.filter((r) => holder(this.places[r.to]) === team);
    const road = this.rng.pick(friends.length ? friends : d.roads);
    this.send(d, road, broken, null, friends.length ? 0 : 2 * HOUR);
  }
}
