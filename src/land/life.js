// Life where nobody looks. A few small parties are always on the roads, each at
// a place on one at every moment. Off the window they are reckoned, some numbers
// each; where a road comes into the window they walk in as people, and out again.

import { apart } from '../core/math.js';
import { Rng, hash } from '../core/rng.js';
import { able } from '../region/district.js';
import { key } from './ahead.js';
import { TILE } from './plan.js';

/** How fast a party goes (m/s), how far ahead it looks for its way, and how far one walks behind another (m). */
const PACE = 2.8, AHEAD = 15, FILE = 1.6;
/** How near two parties come before they fight (m). */
const MEET = 25;
/** How many parties there are on the roads, how many in one, whose, and how long until another comes for one that is no more (s). */
const ROAM = 9, PARTY = [1, 4], WHOSE = [['others', 0.5], ['hostile', 3], ['yellow', 3]], COMES = 1500;
/** How long they stay in a town they come to (s). */
const STAYS = [20, 180];
/** How long the dead lie where nobody has seen them (s). */
const LIE = 10800;
/** Numbers for those of the places, and for those who come from elsewhere. */
const PEOPLE = 1000, NEW = 100000;

/** The number of the k-th person of a place, and the tile a point is in. */
export const numberOf = (n, k) => PEOPLE + n * 100 + k;
export const tileOf = (q) => key({ x: Math.floor(q.x / TILE) * TILE, y: Math.floor(q.y / TILE) * TILE });

const middle = (r) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });
const lengthOf = (line) => line.slice(1).reduce((s, q, k) => s + apart(line[k], q), 0);

/** The point so far along a line. */
export function along(line, d) {
  for (let k = 1; k < line.length; k++) {
    const l = apart(line[k - 1], line[k]);
    if (d <= l && l > 0) { const t = Math.max(0, d) / l; return { x: line[k - 1].x + (line[k].x - line[k - 1].x) * t, y: line[k - 1].y + (line[k].y - line[k - 1].y) * t }; }
    d -= l;
  }
  return { ...line.at(-1) };
}

/** A road as a line, from the middle of town `n` to that of the other. */
export function lineOf({ a, strips }, n) {
  const [s, t, u] = strips.map(middle), half = 3, level = strips[0].w > strips[0].h;
  // The middle strip runs across the other two, and ends in the middle of each.
  const line = level ? [{ x: 0, y: s.y }, { x: t.x, y: s.y }, { x: t.x, y: u.y }, { x: 0, y: u.y }] : [{ x: s.x, y: 0 }, { x: s.x, y: t.y }, { x: u.x, y: t.y }, { x: u.x, y: 0 }];
  const k = level ? 'x' : 'y', size = level ? 'w' : 'h', end = (r) => (middle(r)[k] < t[k] ? r[k] + half : r[k] + r[size] - half);
  line[0][k] = end(strips[0]);
  line[3][k] = end(strips[2]);
  return a === n ? line : line.reverse();
}

export class Life {
  /** `walk` is the land as walked, which knows who lies asleep where. */
  constructor(walk) {
    this.walk = walk;
    this.rng = new Rng(hash(walk.land.seed, 'life'));
    this.time = 0;
    /** Parties off the window: { trip, of }. */
    this.away = [];
    /** The trip each one on foot in the window is on, by number. */
    this.trips = new Map();
    /** Those of a place who have been met or have left it, by number. */
    this.gone = new Set();
    /** Whoever has fallen in a tile off the window: { ref, x, y, dead, since }. */
    this.placed = new Map();
    this.next = NEW;
    this.names = 0;
    this.comes = COMES;
    this.towns = walk.land.places.filter((p) => p.kind === 'town').map((p) => ({ n: p.n, roads: walk.land.roads.filter((r) => r.a === p.n || r.b === p.n).map((r) => ({ to: r.a === p.n ? r.b : r.a, line: lineOf(r, p.n) })) }));
    for (let k = 0; k < ROAM; k++) this.party(this.rng.range(0, 1));
  }

  /** A party sets out from some town, `share` of the way along its first road. */
  party(share = 0) {
    const team = this.rng.weighted(WHOSE), from = this.towns.filter((t) => this.welcome(t.n, team) && t.roads.some((r) => this.welcome(r.to, team)) && !this.open(this.walk.land.places[t.n]));
    if (from.length === 0) return;
    const trip = this.onward(this.rng.pick(from).n, null, team, this.names++);
    trip.d = lengthOf(trip.line) * share;
    this.away.push({ trip, of: Array.from({ length: this.rng.int(...PARTY) }, () => ({ id: this.next++, team })) });
  }

  /** Whether a band can go into a town: not if others live there. */
  welcome(n, team) {
    const { who } = this.walk.land.places[n];
    return !who || who.team === team;
  }

  /** The next way to go from town `n`, not back to where they were unless there is no other. */
  onward(n, was, team, id) {
    const { roads } = this.towns[n], open = roads.filter((r) => this.welcome(r.to, team)), on = open.filter((r) => r.to !== was);
    const { to, line } = this.rng.pick(on.length > 0 ? on : open);
    return { id, n, to, d: 0, line, stays: this.rng.range(...STAYS) };
  }

  /** Whether a point is in the window. */
  near({ x, y }) {
    const w = this.walk.world;
    return x > w.x + 1 && y > w.y + 1 && x < w.right - 1 && y < w.top - 1;
  }

  /** Whether any of a place is. */
  open({ x, y, w, h }) {
    const v = this.walk.world;
    if (!v) return false;
    return x < v.right && x + w > v.x && y < v.top && y + h > v.y;
  }

  step(dt) {
    this.time += dt;
    this.march();
    this.reckon(dt);
    if (this.time < this.comes) return;
    this.comes = this.time + COMES;
    const out = new Set([...this.away.map((g) => g.trip.id), ...[...this.trips.values()].map((t) => t.id)]);
    if (out.size < ROAM) this.party();
    for (const [k, list] of this.placed) this.placed.set(k, list.filter((e) => this.time - e.since < LIE));
  }

  /** Those on foot in the window go on along their road when they have nothing better to do, and out where it leaves. */
  march() {
    const w = this.walk.world;
    for (const q of [...w.squads]) {
      const of = q.of.filter((id) => this.trips.has(id)).map((id) => w.person(id)).filter((p) => p?.mind && able(p));
      q.road = of.length > 0;
      if (!q.road || q.plan !== 'calm') continue;
      const [first] = of, trip = this.trips.get(first.id), end = lengthOf(trip.line);
      // Only ever forward, so one on the way back is not taken for one going out.
      let best = Infinity, at = trip.d;
      for (let d = trip.d; d <= Math.min(end, trip.d + AHEAD * 2); d += 1) {
        const l = apart(along(trip.line, d), first);
        if (l < best) { best = l; at = d; }
      }
      trip.d = at;
      if (at > end - 6) {
        // There for a while, and on.
        trip.until ??= this.time + trip.stays;
        if (this.time < trip.until) continue;
        const on = this.onward(trip.to, trip.n, first.team, trip.id);
        for (const p of of) this.trips.set(p.id, { ...on });
        continue;
      }
      const next = along(trip.line, at + AHEAD);
      if (!this.near(next)) {
        for (const p of of) this.walk.lift(p, trip);
        continue;
      }
      const m = first.mind, spot = w.nav.near(next.x, next.y, 12);
      if (!spot) continue;
      if (!m.goal || Math.hypot(m.goal[0] - first.x, m.goal[1] - first.y) < 6 || Math.hypot(m.goal[0] - spot[0], m.goal[1] - spot[1]) > AHEAD * 1.5) Object.assign(m, { goal: spot, home: spot, waitAt: 0, path: null, beat: null });
      for (const { mind } of of) Object.assign(mind, { posture: 'free', hurry: true });
    }
    for (const id of this.trips.keys()) { const p = w.person(id); if (!p || !able(p)) this.trips.delete(id); }
  }

  /** Someone on a trip goes off the window, along with whoever of theirs is near. */
  lift(ref, trip) {
    this.trips.delete(ref.id);
    const with_ = this.away.find((g) => g.trip.id === trip.id && g.trip.to === trip.to && Math.abs(g.trip.d - trip.d) < MEET);
    if (with_) with_.of.push(ref);
    else this.away.push({ trip: { ...trip }, of: [ref] });
  }

  /** Those off the window: they go on, meet, come in and arrive. */
  reckon(dt) {
    const done = new Set();
    for (const g of this.away) {
      const { trip } = g, at = along(trip.line, trip.d);
      if (this.near(at) && this.near(along(trip.line, trip.d + AHEAD))) {
        done.add(g);
        const up = this.walk.raise(g.of.map((ref, k) => ({ ref, ...along(trip.line, trip.d - k * FILE), n: -2 - trip.id })));
        this.walk.gather(up, true);
        for (const p of up) this.trips.set(p.id, { ...trip });
        continue;
      }
      trip.d += PACE * dt;
    }
    const off = this.away.filter((g) => !done.has(g)), at = new Map(off.map((g) => [g, along(g.trip.line, g.trip.d)]));
    for (const a of off) for (const b of off) {
      if (a === b || a.of.length === 0 || b.of.length === 0 || a.of[0].team >= b.of[0].team || apart(at.get(a), at.get(b)) > MEET || this.near(at.get(a)) || this.near(at.get(b))) continue;
      this.clash(a, b);
    }
    for (const g of off) if (g.trip.d >= lengthOf(g.trip.line)) {
      g.trip.d = lengthOf(g.trip.line);
      if ((g.trip.stays -= dt) <= 0) g.trip = this.onward(g.trip.to, g.trip.n, g.of[0]?.team, g.trip.id);
    }
    this.away = this.away.filter((g) => !done.has(g) && g.of.length > 0);
  }

  /** Two parties fight until one has lost half or more, and what is left of it turns back. */
  clash(a, b) {
    const began = new Map([a, b].map((s) => [s, s.of.length]));
    for (;;) {
      const side = this.rng.next() * (a.of.length + b.of.length) < b.of.length ? a : b, ref = this.rng.pick(side.of), { trip } = side;
      side.of.splice(side.of.indexOf(ref), 1);
      this.fall(ref, along(trip.line, trip.d));
      if (side.of.length * 2 > began.get(side)) continue;
      side.trip = { ...trip, n: trip.to, to: trip.n, line: [...trip.line].reverse(), d: Math.max(0, lengthOf(trip.line) - trip.d) };
      return;
    }
  }

  /** Someone lies dead by the road, with all they had, for whoever comes by. */
  fall(ref, at) {
    const x = at.x + this.rng.range(-6, 6), y = at.y + this.rng.range(-6, 6), k = tileOf({ x, y });
    if (!this.placed.has(k)) this.placed.set(k, []);
    this.placed.get(k).push({ ref, x, y, n: -1, dead: true, since: this.time });
  }
}
