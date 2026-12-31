// The clock jumps from one departure, arrival, fight or dressing to the next.
// Stores are person-seconds, reckoned only when the roster can change.

import { apart } from '../core/math.js';
import { Rng, hash } from '../core/rng.js';
import { bleeding } from '../sim/health.js';
import { DOWN_HP } from '../sim/people.js';
import { able, bands, join } from './district.js';
import { gate, leave } from './road.js';

const names = ['Ford', 'Mill', 'Heath', 'Quay', 'Vale', 'Ridge'];
const alive = (p) => p.state !== 'dead';
const wounded = (p) => alive(p) && (p.state === 'down' || (p.wounds && bleeding(p) > 0));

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
  d.stores = Math.max(0, d.stores - gap * d.people.filter(alive).length);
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
      return { name, n, seed: hash(seed, name), at: 0, stores: this.rng.int(4, 18) * 3600 * people.length, people, roads: [] };
    });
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
      account(d, at, w);
      if (what === 'march') this.march(d, w);
      if (what === 'come') {
        if (d.people.length + party.length > 68) this.after(120, 'come', n, party);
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
    if (here) account(here, until, true);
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
    if (new Set(d.people.filter(able).map((p) => p.team)).size > 1) once('fight', 20);
  }

  march(d, w) {
    if (!d.stores) return;
    this.after(this.rng.int(180, 600), 'march', d.n);
    const road = this.rng.pick(d.roads), at = w && gate(w, road);
    const ready = d.people.filter((p) => able(p) && !wounded(p) && (!w || (p !== w.player && !p.task && apart(p, at) < 6)));
    if (!ready.length) return;
    const team = this.rng.pick(ready).team;
    const party = ready.filter((p) => p.team === team).slice(0, 5);
    for (const p of party) {
      leave(d, p, w);
      rest(p, road.seconds);
    }
    this.after(road.seconds, 'come', road.to, party);
  }

  /** Two different bands exchange fire. The larger has more chances to shoot. */
  fight(d) {
    const up = d.people.filter(able);
    if (!up.length) return;
    const shooter = this.rng.pick(up), foes = up.filter((p) => p.team !== shooter.team);
    if (!foes.length) return;
    const p = this.rng.pick(foes);
    if (!d.stores || this.rng.chance(0.6)) p.state = 'dead';
    else {
      p.state = 'down';
      p.hp = DOWN_HP;
      p.shock = 0.6;
      (p.wounds ??= []).push({ part: 'torso', rate: 0.2, damage: 20, tied: false, open: true, at: this.time });
    }
  }
}
