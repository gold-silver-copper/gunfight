// The clock jumps from one departure, arrival, fight or dressing to the next.
// Stores are person-seconds, reckoned only when the roster can change.

import { apart } from '../core/math.js';
import { Rng, hash } from '../core/rng.js';
import { bleeding } from '../sim/health.js';
import { muster } from '../sim/squads.js';
import { DOWN_HP } from '../sim/people.js';
import { able, bands, holder, join } from './district.js';
import { gate, leave } from './road.js';

const HOUR = 3600, DAY = 24 * HOUR;
const names = ['Ford', 'Mill', 'Heath', 'Quay', 'Vale', 'Ridge'];
const alive = (p) => p.state !== 'dead';
const wounded = (p) => alive(p) && ((p.state === 'down' && !p.surrendered) || (p.wounds && bleeding(p) > 0));

/** A body between two events, or on the road. */
export function rest(p, seconds) {
  if (!alive(p) || !p.wounds || seconds <= 0) return;
  if (p.stamina !== undefined) p.stamina = Math.min(1, p.stamina + seconds / 20);
  const loss = bleeding(p);
  p.shock = Math.max(0, Math.min(1, p.shock + seconds * (loss ? loss * 0.012 : -0.03)));
  if (loss) {
    p.hp -= seconds * (p.state === 'down' ? Math.max(loss, 0.6) : loss);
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
    this.outsiders = [];
    const strength = this.rng.shuffle([5, 22, 28, 34, 42, 50]);
    const teams = this.rng.shuffle([...Object.keys(bands), ...Object.keys(bands)]);
    this.places = names.map((name, n) => {
      const team = teams[n];
      const people = Array.from({ length: strength[n] }, () => ({ id: this.next++, team, state: 'up' }));
      this.after(this.rng.int(40, 160), 'march', n);
      return { name, n, fields: this.rng.int(18, 36), seed: hash(seed, name), at: 0, stores: this.rng.int(4, 18) * 3600 * people.length, people, roads: [] };
    });
    this.after(DAY, 'relief');
    for (const [a, b] of [[0, 1], [1, 2], [3, 4], [4, 5], [0, 3], [1, 4], [2, 5], [0, 4], [1, 5]]) {
      const seconds = this.rng.int(2, 8) * 60;
      for (const [n, to] of [[a, b], [b, a]]) this.places[n].roads.push({ to, seconds, dx: to % 3 - n % 3, dy: Math.floor(to / 3) - Math.floor(n / 3) });
    }
  }

  after(delay, what, n, party = []) {
    this.queue.push({ at: this.time + delay, what, n, party });
    this.queue.sort((a, b) => a.at - b.at);
  }

  /** The only people not on a district roster are walking a road. */
  get everyone() {
    return [...this.places.flatMap((d) => d.people), ...this.queue.flatMap((e) => e.party)];
  }

  advance(until, here = null, world = null) {
    while (this.queue[0]?.at <= until) {
      const { at, what, n, party } = this.queue.shift(), d = this.places[n], w = d === here ? world : null;
      this.time = at;
      if (what === 'relief') {
        this.relief();
        continue;
      }
      account(d, at, w);
      if (what === 'gate') this.atGate(d, w);
      if (what === 'march') this.march(d, w);
      if (what === 'come') {
        if (d.people.filter(alive).length + party.length > 68) this.after(120, 'come', n, party);
        else if (w) join(d, w, party);
        else d.people.push(...party);
      }
      if (w) continue;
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
      account(here, until, true);
      world.holder = holder(here);
    }
  }

  /** Before waking, charge the last part of the gap. */
  catchUp(d) {
    account(d, this.time, false);
  }

  due(d) {
    const once = (what, delay) => {
      if (!this.queue.some((e) => e.what === what && e.n === d.n)) this.after(delay, what, d.n);
    };
    if (d.people.some(wounded)) once('care', 30);
    if (new Set(d.people.filter(able).map((p) => p.team)).size > 1) once('fight', 90);
  }

  /** Once a day replacements come in by road, up to each band's losses. */
  relief() {
    this.after(DAY, 'relief');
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

  march(d, w) {
    const hungry = !d.stores;
    this.after(this.rng.int(1, 3) * (hungry ? HOUR / 2 : HOUR * 2), 'march', d.n);
    const team = holder(d);
    if (!team || d.moving) return;
    const ready = d.people.filter((p) => p.team === team && able(p) && !wounded(p) && p !== w?.player);
    const size = Math.min(10, Math.ceil(ready.length / (hungry ? 2 : 3)));
    if (size < 2) return;
    // Scouts favour lightly held ground. Even a hungry party leaves a garrison.
    const road = this.rng.weighted(d.roads.map((r) => {
      const to = this.places[r.to], strength = to.people.filter(able).length;
      return [r, (hungry && to.stores ? 2 : 1) / (1 + strength / size)];
    }));
    const party = this.rng.shuffle(ready).slice(0, size);
    if (!w) return this.send(d, road, party);
    const ids = party.map((p) => p.id);
    for (const q of w.squads) q.of = q.of.filter((id) => !ids.includes(id));
    muster(w, party);
    d.moving = { ids, road };
    this.atGate(d, w);
  }

  /** They can be stopped on their way out. Only those reaching the gate go. */
  atGate(d, w) {
    const { ids, road } = d.moving, at = w && gate(w, road);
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

  send(d, road, party, w = null, delay = 0) {
    for (const p of party) {
      leave(d, p, w);
      rest(p, delay + road.seconds);
    }
    this.after(road.seconds + delay, 'come', road.to, party);
  }

  /** A short clash. The side that breaks withdraws, regrouping if cut off. */
  fight(d) {
    const forces = Object.keys(bands).map((team) => d.people.filter((p) => p.team === team && able(p))).filter((a) => a.length);
    if (forces.length < 2) return;
    const broken = this.rng.weighted(forces.map((a) => [a, 1 / (a.length * a.length)]));
    const team = broken[0].team;
    if (this.rng.chance(0.16)) {
      const p = broken.pop();
      if (!d.stores || this.rng.chance(0.5)) p.state = 'dead';
      else {
        p.state = 'down';
        p.hp = DOWN_HP;
        p.shock = 0.6;
        (p.wounds ??= []).push({ part: 'torso', rate: 0.2, damage: 20, tied: false, open: true, at: this.time });
      }
    }
    if (!broken.length) return;
    const friends = d.roads.filter((r) => holder(this.places[r.to]) === team);
    const road = this.rng.pick(friends.length ? friends : d.roads);
    this.send(d, road, broken, null, friends.length ? 0 : 2 * HOUR);
  }
}
