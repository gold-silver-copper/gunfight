// Quick play and the sandbox: one ground, no journey.

import { apart } from '../core/math.js';
import { Rng, hash } from '../core/rng.js';
import { THEMES } from '../data/themes.js';
import { spec } from '../data/catalogue.js';
import { comeIn, district } from '../map/district.js';
import { addHostile, makeGround, quickFight } from '../map/ground.js';
import { DT, fighting } from '../sim/world.js';
import { suspect } from '../sim/bots.js';
import { muster, patrolTo, rouse, silence } from '../sim/squads.js';
import { ache } from '../sim/body.js';
import { hurt } from '../sim/health.js';
import { issue } from '../sim/loadout.js';
import { refresh } from '../sim/items.js';

/** A fight this quiet (s) brings someone looking, and again this much later. */
const QUIET = 14, AGAIN = 9;
/** How long a hold is stood in to take it (s). */
const TAKING = 3;
/** The last of them must be kept this long (s), staying within so far of it (m). */
const STAND = 60, NEAR = 3;
/** What is left of them hears of it this long after (s): time to dress a wound or open a crate, and not counted. */
const CALM = 8;
/** What comes for it from outside: a squad of so many each so often (s), so many times, so much better armed than most. */
const COMING = { waves: 2, comes: 3, boost: 0.4, often: 14 };
/** What is left standing to the last has served them until then, and each in its own way. */
const LAST = {
  radio: { waves: 4, often: 7, told: 'THEY GOT A CALL OUT   TWICE AS MANY ARE COMING' },
  // The set was broken before, but not the people round it.
  runners: { waves: 3, told: 'THEIR RADIO WAS DEAD, SO THEY SENT RUNNERS   MORE ARE COMING' },
  arms: { boost: 1.5, told: 'THEY ARMED HERE FIRST   THOSE COMING HAVE THE BEST THERE IS' },
  aid: { comes: 5, told: 'THEIR WOUNDED ARE ON THEIR FEET AGAIN   THE SQUADS COMING ARE FULL' },
};
/** Nobody more comes while this many are left. */
const CROWD = 66;
/** What having each of the key buildings means. */
const TOLD = { radio: '', arms: 'THEIR BEST GUNS ARE IN THE CRATES', aid: 'THERE ARE KITS IN THE CHESTS' };
export const inside = (r, p, by = 0) => p.x > r.x0 - by && p.x < r.x1 + by && p.y > r.y0 - by && p.y < r.y1 + by;

/** What a fight without a journey keeps: its ground, its clock, its end. */
class Fight {
  constructor(kind, options, g) {
    Object.assign(this, { kind, options, g, clock: 0, over: null, begun: true });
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
    this.clock += DT;
    if (this.me.state === 'dead') this.over = 'dead';
    else this.goOn();
  }

  goOn() {}

  prompt() {
    return '';
  }
}

export class QuickFight extends Fight {
  constructor(options) {
    super('quick', options, options.theme ? quickFight(options) : district(options));
    this.shots = 0;
    this.stirAt = QUIET + 6;
    /** The last stand, once there is one: where, how long is left, and what is coming. */
    this.stand = null;
    if (!this.g.holds) return;
    this.world.say(this.me, 'TAKE THEIR RADIO POST, ARMOURY AND AID POST, IN ANY ORDER');
    if (this.g.others) this.world.say(this.me, `OTHERS ARE ON THEIR WAY, IN ${this.g.others.band.split('.')[1].toUpperCase()} ARMBANDS   THEIR WAR IS NOT WITH YOU`);
  }

  goOn() {
    const { others } = this.g;
    // Asked again each second while there is no way in unseen.
    if (others && !others.came && this.clock > others.at && !comeIn(this.g)) others.at = this.clock + 1;
    if (this.stand) return this.defend();
    if (this.g.holds) this.take();
    else if (this.g.rooms.every((r) => r.clear)) this.over = 'cleared';
    if (!this.over && !this.stand) this.stir();
  }

  /** A hold is taken by standing in it a while with nobody left there to fight. The last is then fought for. */
  take() {
    const me = this.me, { holds } = this.g;
    for (const r of holds) {
      if (r.hold.taken) continue;
      const free = me.state === 'up' && inside(r, me) && !this.world.people.some((p) => fighting(p) && inside(r, p));
      r.hold.held = free ? r.hold.held + DT : 0;
      if (r.hold.held < TAKING) continue;
      r.hold.taken = true;
      const w = this.world, called = !!w.radio?.on;
      w.say(me, `${r.title.toUpperCase()} TAKEN   ${TOLD[r.hold.role]}`.trim());
      if (r.hold.role === 'radio') silence(w);
      if (!holds.every((q) => q.hold.taken)) continue;
      const last = LAST[r.hold.role === 'radio' && !called ? 'runners' : r.hold.role];
      this.stand = { ...COMING, ...last, r, left: STAND, clock: 0, sent: 0, due: CALM, roused: CALM, from: [] };
      w.say(me, last.told);
    }
  }

  /** The last stand: kept for long enough, or until nobody is left to come, it wins the fight. */
  defend() {
    const s = this.stand, w = this.world, me = this.me;
    s.clock += DT;
    if (s.clock > CALM && me.state === 'up' && inside(s.r, me, NEAR)) s.left -= DT;
    if (s.sent < s.waves && s.clock > s.due) {
      const came = this.reinforce();
      if (came) s.sent++;
      // With no room for them, or no way in unseen, they wait outside.
      s.due = s.clock + (came ? s.often : 2);
    }
    if (s.clock >= s.roused) {
      s.roused += QUIET;
      rouse(w, s.r.hold);
    }
    if (s.left <= 0 || (s.sent >= s.waves && !w.people.some(fighting))) this.over = 'cleared';
  }

  /** Squads come in at the edge of the ground, a good way off and out of sight, each from another side than those before. Returns whether they could. */
  reinforce() {
    const w = this.world, me = this.me, { comes, boost, from } = this.stand, spots = [];
    const hidden = (q) => w.nav.reached(this.g.reach, q.x, q.y) && apart(q, me) > 30 && !w.clearLine(me.x, me.y, 1.6, q.x, q.y, 1.6);
    if (w.people.filter(fighting).length + comes > CROWD) return false;
    for (let d = 4; d < w.w + w.h; d += 4) {
      for (const [x, y] of d < w.w ? [[d, 2], [d, w.h - 2]] : [[2, d - w.w], [w.w - 2, d - w.w]]) {
        const near = w.nav.near(x, y, 3), at = near && { x: near[0], y: near[1] };
        if (at && hidden(at)) spots.push(at);
      }
    }
    if (spots.length === 0) return false;
    const far = (q) => Math.min(...from.map((o) => apart(o, q)));
    const at = from.length === 0 ? w.rng.pick(spots) : spots.reduce((a, b) => (far(b) > far(a) ? b : a));
    from.push(at);
    muster(w, Array.from({ length: comes }, () => {
      const near = w.nav.near(at.x + w.rng.range(-1.5, 1.5), at.y + w.rng.range(-1.5, 1.5), 3), { x, y } = near && hidden({ x: near[0], y: near[1] }) ? { x: near[0], y: near[1] } : at;
      return addHostile(w, w.rng, { x, y, kind: w.rng.weighted([['rifleman', 3], ['smg_rusher', 2], ['breacher', 1]]), boost, band: this.g.band, room: -1 });
    }), { reach: Infinity });
    rouse(w, this.stand.r.hold);
    return true;
  }

  /** Keeps a fight from going cold: a patrol comes the player's way, but is told of nobody. */
  stir() {
    const w = this.world, me = this.me;
    if (w.shots !== this.shots) {
      this.shots = w.shots;
      this.stirAt = Math.max(this.stirAt, this.clock + QUIET);
    }
    if (this.clock < this.stirAt) return;
    this.stirAt = this.clock + AGAIN;
    patrolTo(w, me);
  }

  lines() {
    const rooms = this.g.rooms, now = rooms.findIndex((r) => !r.clear);
    const left = this.world.people.filter(fighting).length;
    const down = this.world.people.filter((p) => p.team === 'hostile' && p.state === 'dead').length;
    const { holds } = this.g, sky = this.world.sky.name.toUpperCase();
    if (holds) {
      const s = this.stand, name = (r) => r.title.toUpperCase();
      const line = (r) => {
        if (r.hold.held > 0) return `TAKING THE ${name(r)}   ${(TAKING - r.hold.held).toFixed(1)}`;
        return `${name(r)}   ${inside(r, this.me) ? `${this.world.people.filter((p) => fighting(p) && inside(r, p)).length} LEFT IN IT` : bearing(this.me, r.hold)}`;
      };
      const left = !s ? holds.filter((r) => !r.hold.taken).map(line).join('\n') : `KEEP THE ${name(s.r)}   ${Math.max(0, Math.ceil(s.left))}${inside(s.r, this.me, NEAR) ? '' : `\nGET BACK TO IT   ${bearing(this.me, s.r.hold)}`}`;
      return { left, right: `${down} DOWN   ${sky}   ${clock(this.clock)}   SEED ${this.options.seed}` };
    }
    return { left: `ROOM ${now < 0 ? rooms.length : now + 1}/${rooms.length}   ${left} LEFT   ${down} DOWN`, right: `${(rooms[Math.max(0, now)] ?? rooms[0]).name.toUpperCase()}   ${sky}   ${clock(this.clock)}   SEED ${this.options.seed}` };
  }
}

const COMPASS = ['EAST', 'NORTH EAST', 'NORTH', 'NORTH WEST', 'WEST', 'SOUTH WEST', 'SOUTH', 'SOUTH EAST'];
/** Which way and how far a place is from someone. */
export const bearing = (me, q) => `${COMPASS[Math.round(Math.atan2(q.y - me.y, q.x - me.x) / (Math.PI / 4)) & 7]} ${Math.round(apart(me, q))} M`;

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

export class Sandbox extends Fight {
  constructor(options) {
    const o = { preset: 'practice', ...options }, rng = new Rng(hash(o.seed, 'sandbox'));
    super('sandbox', o, makeGround({ seed: hash(o.seed, o.building), names: [o.building] }));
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
    const far = rng.shuffle(this.g.rooms[0].open.filter((q) => apart(q, at) > 4 && !w.clearLine(at.x, at.y, 1.6, q.x, q.y, 1.5)));
    const put = [];
    while (put.length < o.enemies && far.length > 0) {
      const q = far.pop();
      if (put.some((p) => apart(p, q) < 1.2)) continue;
      put.push(q);
      const beat = o.preset === 'tracking' ? [[q.x, q.y], ...[far[0], far[1]].filter(Boolean).map((k) => [k.x, k.y])] : null;
      const p = addHostile(w, rng, { x: q.x, y: q.y, kind: o.role, boost: THEMES[o.building].tier, band: 'armband.red', posture: 'guard', beat });
      if (o.preset === 'tracking' && put.length === 1) hurt(w, p, { damage: 35, part: 'thighL', bleed: 1.4 });
      if (o.preset === 'treatment' && put.length === 1) p.mind.foe = { ...suspect(w, me.id, me.x, me.y), lostX: 0, lostY: 0 };
    }
    this.short = o.enemies - put.length;
    w.events = [];
  }

  arm(w, me, ammo) {
    if (ammo === 'full') return;
    for (const i of w.items.ownedBy(me)) {
      const d = spec(i);
      if (d.kind === 'ammo' || (d.kind === 'magazine' && i.place.at !== 'mag')) w.items.drop(i);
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
      ache(me, me.hp - 16);
      me.hp = 16;
      me.state = 'down';
    }
  }

  lines() {
    const left = this.world.people.filter(fighting).length;
    return { left: left > 0 ? `${left} LEFT` : 'NOBODY LEFT', right: `SANDBOX   ${this.options.building.toUpperCase()}   ${clock(this.clock)}   SEED ${this.options.seed}` };
  }
}
