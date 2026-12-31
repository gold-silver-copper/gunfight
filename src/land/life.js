// Life where nobody looks. Parties go out from the towns by road, each at a
// place on it at every moment. Off the window they are reckoned, a few numbers
// each; where a road comes into the window they walk in as people, and out again.

import { apart } from '../core/math.js';
import { Rng, hash } from '../core/rng.js';
import { able } from '../region/district.js';
import { bleeding } from '../sim/health.js';
import { key } from './ahead.js';
import { crowd } from './ground.js';
import { TILE } from './plan.js';

/** How fast a party goes (m/s), how far ahead it looks for its way, and how far one walks behind another (m). */
const PACE = 2.8, AHEAD = 15, FILE = 1.6;
/** How near two parties come before they fight (m). */
const MEET = 25;
/** How long a town waits between sending parties, and a band before others come for its dead (s). */
const SENDS = [60, 150], COMES = 240;
/** How long the dead lie where nobody has seen them (s). */
const LIE = 1800;
/** How long a town gathers itself after a raid of its own (s), and against how much of another's strength it will try. */
const GATHERS = [1800, 4800], DARES = 0.5;
/** What walls are worth to a garrison, how many go on a raid, and how many must stay behind. */
const WALLS = 1.75, RAID = [8, 32], STAY = 8;
/** A town of so many takes no more in. */
const FULL = 44;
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
    /** Whoever has been set down in a tile off the window: { ref, x, y, dead, since }. */
    this.placed = new Map();
    this.lost = {};
    /** Until when each town keeps its people at home after a raid. */
    this.gathered = {};
    this.next = NEW;
    this.names = 0;
    this.comes = COMES;
    this.towns = walk.land.places.filter((p) => p.kind === 'town').map((p) => ({ n: p.n, at: this.rng.range(5, SENDS[0]), roads: walk.land.roads.filter((r) => r.a === p.n || r.b === p.n).map((r) => ({ to: r.a === p.n ? r.b : r.a, line: lineOf(r, p.n) })) }));
  }

  /** Whether a point is in the window. */
  near({ x, y }) {
    const w = this.walk.world;
    return x > w.x + 1 && y > w.y + 1 && x < w.right - 1 && y < w.top - 1;
  }

  /** Whether any of a place is. */
  open({ x, y, w, h }) {
    const v = this.walk.world;
    return x < v.right && x + w > v.x && y < v.top && y + h > v.y;
  }

  /** Everyone fit to go who is at a place and not awake, each with a way to take them from there. */
  there(n) {
    const { land, holds, asleep } = this.walk, out = [];
    for (let k = 0; k < crowd(land.places[n]); k++) {
      const id = numberOf(n, k);
      if (!this.gone.has(id)) out.push({ ref: { id, team: holds[n] }, take: () => this.gone.add(id) });
    }
    const from = (list, e) => () => list.splice(list.indexOf(e), 1);
    for (const list of this.placed.values()) for (const e of list) if (!e.dead && e.n === n) out.push({ ref: e.ref, take: from(list, e) });
    for (const list of asleep.values()) for (const e of list) if (e.p.home === n && able(e.p) && !bleeding(e.p)) out.push({ ref: { id: e.p.id, team: e.p.team, p: e.p, kit: e.kit }, take: from(list, e) });
    return out;
  }

  /** Whose a place is: the most of those there, or nobody's. */
  holder(n) {
    const count = {};
    for (const p of this.walk.world.people) if (p.home === n && able(p)) count[p.team] = (count[p.team] ?? 0) + 1;
    for (const { ref } of this.there(n)) count[ref.team] = (count[ref.team] ?? 0) + 1;
    const [a, b] = Object.entries(count).sort((x, y) => y[1] - x[1]);
    return a && a[1] !== b?.[1] ? a[0] : null;
  }

  step(dt) {
    this.time += dt;
    for (const t of this.towns) if (this.time >= t.at) {
      t.at = this.time + this.rng.range(...SENDS);
      this.send(t);
    }
    this.march();
    this.reckon(dt);
    if (this.time < this.comes) return;
    this.comes = this.time + COMES;
    this.replace();
    for (const [k, list] of this.placed) this.placed.set(k, list.filter((e) => !e.dead || this.time - e.since < LIE));
  }

  /** A town sends some out: to look along a road and come back, to friends, or against others. */
  send(t) {
    const team = this.holder(t.n), { world, land } = this.walk;
    if (!team) return;
    const what = this.rng.weighted(t.roads.flatMap((r) => (this.holder(r.to) === team ? [[['visit', r], this.strength(r.to) < Math.min(FULL, this.strength(t.n)) ? 3 : 0], [['patrol', r], 1]] : [[['patrol', r], 3], [['raid', r], this.dares(t.n, r.to) ? 6 : 0]])));
    const [kind, { to, line }] = what, trip = { id: this.names++, kind, n: t.n, to, d: 0, line: kind === 'patrol' ? this.beat(line) : line };
    if (this.open(land.places[t.n])) {
      // Nobody leaves a town that is being fought for.
      if (this.pressed(t.n, team)) return;
      const fit = (p) => p && able(p) && p !== world.player && p.team === team && p.home === t.n && !bleeding(p) && !this.trips.has(p.id);
      const ready = world.squads.filter((q) => (q.plan === 'calm' || q.plan === 'hold') && q.of.length > 2 && q.of.every((id) => fit(world.person(id))));
      let left = this.strength(t.n) - STAY;
      for (const q of ready.slice(0, kind === 'raid' ? RAID[1] / 4 : 1)) {
        left -= q.of.length;
        if (left < 0) break;
        if (kind === 'raid') this.rested(t.n);
        q.walks = true;
        for (const id of q.of) this.trips.set(id, { ...trip });
      }
      return;
    }
    const ready = this.rng.shuffle(this.there(t.n).filter((e) => e.ref.team === team)), size = kind === 'raid' ? Math.min(RAID[1], ready.length - STAY) : this.rng.int(3, 4);
    // A post is not left empty.
    if (size < (kind === 'raid' ? RAID[0] : 3) || ready.length - size < STAY) return;
    const off = ready.slice(0, size);
    for (const e of off) e.take();
    if (kind === 'raid') this.rested(t.n);
    this.away.push({ trip, of: off.map((e) => e.ref) });
  }

  /** A town has sent a raid, and gathers itself. */
  rested(n) {
    this.gathered[n] = this.time + this.rng.range(...GATHERS);
  }

  /** Whether others stand in a place in the window, or by it. */
  pressed(n, team) {
    const { x, y, w, h } = this.walk.land.places[n];
    return this.walk.world.people.some((p) => able(p) && p.team !== team && p.team !== 'player' && p.x > x - MEET && p.x < x + w + MEET && p.y > y - MEET && p.y < y + h + MEET);
  }

  /** How many hold a place, seen or not. */
  strength(n) {
    return this.there(n).length + this.walk.world.people.filter((p) => p.home === n && able(p) && !this.trips.has(p.id)).length;
  }

  /** Whether a town goes against another. Many a raid fails, but it leaves less for the next to beat. */
  dares(from, to) {
    return this.time >= (this.gathered[from] ?? 0) && this.strength(from) - STAY > this.strength(to) * DARES;
  }

  /** Out along a road as far as its middle or so, and back. */
  beat(line) {
    const l = lengthOf(line) * this.rng.range(0.45, 0.75), out = [line[0]];
    let d = 0;
    for (let k = 1; k < line.length; k++) {
      d += apart(line[k - 1], line[k]);
      if (d >= l) break;
      out.push(line[k]);
    }
    out.push(along(line, l));
    return [...out, ...out.slice(0, -1).reverse()];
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
        for (const p of of) { this.trips.delete(p.id); p.home = trip.kind === 'patrol' || trip.kind === 'back' ? trip.n : trip.to; }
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
    const with_ = this.away.find((g) => g.trip.id === trip.id && g.trip.kind === trip.kind && Math.abs(g.trip.d - trip.d) < MEET);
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
        const up = this.walk.raise(g.of.map((ref, k) => ({ ref, ...along(trip.line, trip.d - k * FILE), n: ref.p?.home ?? trip.n })));
        this.walk.gather(up, true);
        for (const p of up) this.trips.set(p.id, { ...trip });
        continue;
      }
      trip.d += PACE * dt;
    }
    const off = this.away.filter((g) => !done.has(g)), at = new Map(off.map((g) => [g, along(g.trip.line, g.trip.d)]));
    for (const a of off) for (const b of off) {
      if (a === b || a.of.length === 0 || b.of.length === 0 || a.of[0].team >= b.of[0].team || apart(at.get(a), at.get(b)) > MEET || this.near(at.get(a)) || this.near(at.get(b))) continue;
      this.turnBack(this.clash(a, b));
    }
    for (const g of off) if (g.of.length > 0 && g.trip.d >= lengthOf(g.trip.line)) if (this.arrive(g)) done.add(g);
    this.away = this.away.filter((g) => !done.has(g) && g.of.length > 0);
  }

  /** Two sides, { of, at, worth }, fight until one has lost half, which is given. */
  clash(a, b) {
    const began = new Map([a, b].map((s) => [s, s.of.length])), weight = (s) => s.of.length * (s.worth ?? 1);
    for (;;) {
      const side = this.rng.next() * (weight(a) + weight(b)) < weight(b) ? a : b, ref = this.rng.pick(side.of);
      side.of.splice(side.of.indexOf(ref), 1);
      this.lost[ref.team] = (this.lost[ref.team] ?? 0) + 1;
      this.set(ref, side.at ?? along(side.trip.line, side.trip.d), -1, true);
      if (side.of.length * 2 <= began.get(side)) return side;
    }
  }

  /** What is left of a party goes home the way it came. */
  turnBack(g) {
    const { trip } = g, l = lengthOf(trip.line);
    if (trip.kind === 'back') return;
    if (trip.kind === 'patrol') trip.d = Math.max(trip.d, l - trip.d);
    else Object.assign(trip, { line: [...trip.line].reverse(), d: Math.max(0, l - trip.d) });
    trip.kind = 'back';
  }

  /** Comes to the end of its road. Gives whether the party is over: one beaten back is not. */
  arrive(g) {
    const { trip } = g, n = trip.kind === 'patrol' || trip.kind === 'back' ? trip.n : trip.to, place = this.walk.land.places[n], end = middle(place);
    const others = this.there(n).filter((e) => e.ref.team !== g.of[0].team);
    if (others.length > 0 && !this.open(place)) {
      const met = this.rng.shuffle(others), town = { of: met.map((e) => e.ref), at: end, worth: WALLS };
      for (const e of met) e.take();
      const lost = this.clash(g, town) === g;
      if (lost) {
        for (const ref of town.of) this.set(ref, end, n);
        if (g.of.length === 0) return true;
        if (trip.kind !== 'back') {
          this.turnBack(g);
          return false;
        }
        // Those who come home to find it taken go on to friends.
        this.flee(g.of, n);
        return true;
      }
      this.flee(town.of, n);
    }
    this.settle(g, n, end);
    return true;
  }

  /** Beaten out of a place: by road to friends, or anywhere if there are none. */
  flee(of, n) {
    if (of.length === 0) return;
    const { roads } = this.towns[n], own = roads.filter((r) => this.holder(r.to) === of[0].team).sort((a, b) => this.strength(a.to) - this.strength(b.to)), { to, line } = own[0] ?? this.rng.pick(roads);
    this.away.push({ trip: { id: this.names++, kind: 'visit', n, to, d: 0, line }, of: [...of] });
  }

  settle(g, n, at) {
    for (const ref of g.of) this.set(ref, at, n);
  }

  /** Sets someone down about a point off the window. */
  set(ref, at, n, dead = false) {
    const q = { x: at.x + this.rng.range(-12, 12), y: at.y + this.rng.range(-12, 12) }, { x, y } = this.open({ ...q, w: 0, h: 0 }) ? at : q, k = tileOf({ x, y });
    if (ref.p && n >= 0) ref.p.home = n;
    if (!this.placed.has(k)) this.placed.set(k, []);
    this.placed.get(k).push({ ref, x, y, n, dead, since: this.time });
  }

  /** Others come for those a band has lost, to a town of its own that is out of sight. */
  replace() {
    const { places } = this.walk.land;
    for (const team of Object.keys(this.lost)) {
      if (this.lost[team] <= 0) continue;
      const own = this.towns.filter((t) => !this.open(places[t.n])), t = own.filter((q) => this.holder(q.n) === team).sort((a, b) => this.strength(a.n) - this.strength(b.n))[0];
      if (!t) {
        // A band with no town left comes in strength for the weakest.
        const [weak] = own.sort((a, b) => this.strength(a.n) - this.strength(b.n));
        if (!weak || this.lost[team] < RAID[0] || this.towns.some((q) => this.holder(q.n) === team)) continue;
        const size = Math.min(RAID[1], this.lost[team]), { to, line } = this.rng.pick(weak.roads);
        this.lost[team] -= size;
        this.away.push({ trip: { id: this.names++, kind: 'raid', n: to, to: weak.n, d: lengthOf(line) / 2, line: [...line].reverse() }, of: Array.from({ length: size }, () => ({ id: this.next++, team })) });
        continue;
      }
      // More of them the more towns there are.
      const size = Math.min(Math.round((4 * this.towns.length) / 6), this.lost[team]);
      this.lost[team] -= size;
      for (let k = 0; k < size; k++) this.set({ id: this.next++, team }, middle(places[t.n]), t.n);
    }
  }
}
