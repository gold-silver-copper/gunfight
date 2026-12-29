// Quick play and the sandbox: one ground, no journey.

import { Rng, hash } from '../core/rng.js';
import { THEMES } from '../data/themes.js';
import { ITEMS } from '../data/catalogue.js';
import { addHostile, makeGround, quickFight } from '../map/ground.js';
import { fighting } from '../sim/world.js';
import { sendAfter } from '../sim/bots.js';
import { hurt } from '../sim/health.js';
import { issue } from '../sim/loadout.js';
import { refresh } from '../sim/items.js';

/** A fight this quiet (s) brings someone looking, and again this much later. */
const QUIET = 14, AGAIN = 9;

export class QuickFight {
  constructor(options) {
    this.kind = 'quick';
    this.options = options;
    this.g = quickFight(options);
    this.clock = 0;
    this.over = null;
    this.begun = true;
    this.shots = 0;
    this.stirAt = QUIET + 6;
  }

  get world() {
    return this.g.world;
  }

  get me() {
    return this.world.player;
  }

  step() {
    this.world.step();
    if (this.over) return;
    this.clock += 1 / 60;
    if (this.me.state === 'dead') this.over = 'dead';
    else if (this.g.rooms.every((r) => r.clear)) this.over = 'cleared';
    else this.stir();
  }

  /** Keeps a fight from going cold: the nearest two of the room come looking. */
  stir() {
    const w = this.world, me = this.me;
    if (w.shots !== this.shots) {
      this.shots = w.shots;
      this.stirAt = Math.max(this.stirAt, this.clock + QUIET);
    }
    if (this.clock < this.stirAt) return;
    this.stirAt = this.clock + AGAIN;
    const room = this.g.rooms.find((r) => !r.clear);
    const near = w.people.filter((p) => p.room === room?.n && p.mind && p.state === 'up' && fighting(p) && !p.mind.foe?.seen)
      .sort((a, b) => Math.hypot(a.x - me.x, a.y - me.y) - Math.hypot(b.x - me.x, b.y - me.y));
    for (const p of near.slice(0, 2)) sendAfter(w, p, me);
  }

  lines() {
    const rooms = this.g.rooms, now = rooms.findIndex((r) => !r.clear);
    const left = this.world.people.filter(fighting).length;
    const down = this.world.people.filter((p) => p.team === 'hostile' && p.state === 'dead').length;
    return { left: `ROOM ${now < 0 ? rooms.length : now + 1}/${rooms.length}   ${left} LEFT   ${down} DOWN`, right: `${(rooms[Math.max(0, now)] ?? rooms[0]).name.toUpperCase()}   ${this.world.sky.name.toUpperCase()}   ${clock(this.clock)}   SEED ${this.options.seed}` };
  }

  prompt() {
    return '';
  }
}

export const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

export const SANDBOX = {
  preset: ['practice', 'defender', 'treatment', 'tracking'], building: ['home', 'office', 'cqb', 'warehouse'], weather: ['clear', 'rain', 'fog', 'snow'], light: ['noon', 'dusk', 'night'],
  loadout: ['operator', 'defender', 'survivor'], ammo: ['full', 'loaded', 'empty'], injury: ['healthy', 'arm', 'leg', 'torso', 'critical'], enemies: [0, 1, 2, 3, 4], role: ['guard', 'rifleman', 'heavy', 'militia', 'breacher', 'marksman'],
};
export const PRESETS = {
  practice: { building: 'home', weather: 'clear', light: 'noon', loadout: 'operator', ammo: 'full', injury: 'healthy', enemies: 1, role: 'guard' },
  defender: { building: 'home', weather: 'rain', light: 'noon', loadout: 'defender', ammo: 'full', injury: 'arm', enemies: 1, role: 'guard' },
  treatment: { building: 'cqb', weather: 'clear', light: 'noon', loadout: 'operator', ammo: 'full', injury: 'leg', enemies: 1, role: 'heavy' },
  tracking: { building: 'office', weather: 'clear', light: 'night', loadout: 'operator', ammo: 'full', injury: 'healthy', enemies: 1, role: 'militia' },
};

export class Sandbox {
  constructor(options) {
    this.kind = 'sandbox';
    this.options = { preset: 'practice', seed: 1, ...options };
    const o = this.options, rng = new Rng(hash(o.seed, 'sandbox'));
    this.g = makeGround({ seed: hash(o.seed, o.building), names: [o.building] });
    const w = this.g.world, inside = this.g.rooms[0].open.filter((q) => q.inside);
    const at = o.preset === 'defender' || o.preset === 'treatment' ? rng.pick(inside.length > 0 ? inside : this.g.rooms[0].open) : this.g.start;
    const me = w.add({ team: 'player', x: at.x, y: at.y, player: true });
    issue(w, me, o.loadout, { rng, band: 'armband.blue' });
    this.arm(w, me, o.ammo);
    this.injure(w, me, o.injury);
    w.sky = {
      ...w.sky, name: o.light, daylight: { noon: 1, dusk: 0.35, night: 0 }[o.light], cloud: o.weather === 'clear' ? 0 : 0.8,
      rain: o.weather === 'rain' ? 0.9 : 0, fog: o.weather === 'fog' ? 0.95 : 0, snow: o.weather === 'snow' ? 0.8 : 0,
    };
    if (o.light === 'night') for (const l of w.lamps) l.on = false;
    const far = rng.shuffle(this.g.rooms[0].open.filter((q) => Math.hypot(q.x - at.x, q.y - at.y) > 4 && !w.clearLine(at.x, at.y, 1.6, q.x, q.y, 1.5)));
    const put = [];
    while (put.length < o.enemies && far.length > 0) {
      const q = far.pop();
      if (put.some((p) => Math.hypot(p.x - q.x, p.y - q.y) < 1.2)) continue;
      put.push(q);
      const beat = o.preset === 'tracking' ? [[q.x, q.y], ...[far[0], far[1]].filter(Boolean).map((k) => [k.x, k.y])] : null;
      const p = addHostile(w, rng, { x: q.x, y: q.y, kind: o.role, boost: THEMES[o.building].tier, band: 'armband.red', posture: 'guard', beat });
      if (o.preset === 'tracking' && put.length === 1) hurt(w, p, { damage: 35, part: 'thighL', bleed: 1.4 });
      if (o.preset === 'treatment' && put.length === 1) p.mind.foe = { id: me.id, x: me.x, y: me.y, z: 0, vx: 0, vy: 0, lostX: 0, lostY: 0, at: 0, seen: false };
    }
    this.short = o.enemies - put.length;
    this.clock = 0;
    this.over = null;
    this.begun = true;
    w.events = [];
  }

  arm(w, me, ammo) {
    if (ammo === 'full') return;
    for (const i of w.items.ownedBy(me)) {
      const d = ITEMS.get(i.def);
      if (d.kind === 'ammo' || (d.kind === 'magazine' && i.place.at !== 'mag')) w.useUp(i);
      else if (ammo === 'empty' && i.rounds) {
        i.rounds = [];
        i.chamber = null;
      }
    }
    refresh(w, me);
  }

  injure(w, me, injury) {
    const part = { arm: 'forearmR', leg: 'thighL', torso: 'torso', critical: 'thighL' }[injury];
    if (!part) return;
    hurt(w, me, { damage: 35, part, cause: 'an old wound' });
    if (injury === 'critical') {
      me.shock = Math.min(1, me.shock + (me.hp - 16) / 120);
      me.hp = 16;
      me.state = 'down';
    }
  }

  get world() {
    return this.g.world;
  }

  get me() {
    return this.world.player;
  }

  step() {
    this.world.step();
    if (this.over) return;
    this.clock += 1 / 60;
    if (this.me.state === 'dead') this.over = 'dead';
  }

  lines() {
    const left = this.world.people.filter(fighting).length;
    return { left: left > 0 ? `${left} LEFT` : 'NOBODY LEFT', right: `SANDBOX   ${this.options.building.toUpperCase()}   ${clock(this.clock)}   SEED ${this.options.seed}` };
  }

  prompt() {
    return '';
  }
}
