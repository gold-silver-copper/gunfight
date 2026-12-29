// The hands: the trigger and what follows, reloads and other tasks that take
// time, kicks, swings, throws and dressings.

import { clamp, toward, turn } from '../core/math.js';
import { CARTRIDGES, LOADS } from '../data/guns.js';
import { ITEMS } from '../data/catalogue.js';
import { addRound, canReach, count, dropAt, figures, giveRounds, hold, lift, near, refresh, stow, takeRound, move } from './items.js';
import { apply, hurt, treats } from './health.js';
import { eyeHeight, gunHeight, use } from './people.js';
import { launch } from './rounds.js';
import { release } from './blasts.js';
import { strike } from './matter.js';
import { hitDoor, leafAngle, swing } from './doors.js';

const HANDGUN = (d) => d.cls === 'pistol' || d.cls === 'revolver';
/** Actions that fire straight from the feed, with no chambered round. */
const FEEDS = new Set(['open', 'belt', 'revolver', 'break']);
/** Actions worked again after each shot before the next. */
const WORKED = new Set(['pump', 'bolt']);

export const heldItem = (world, p) => (p.hands ? world.items.get(p.hands) : null);
export function heldGun(world, p) {
  const i = heldItem(world, p);
  return i && ITEMS.get(i.def).kind === 'gun' ? i : null;
}
export const feedOf = (world, gun) => (ITEMS.get(gun.def).family ? world.items.get(gun.mag) : gun);
/** Rounds ready in a gun: what is seated and what is chambered. */
export function loaded(world, gun) {
  const f = feedOf(world, gun);
  return (f ? count(f) : 0) + (gun.chamber ? 1 : 0);
}
export const fouling = (gun) => Math.min(1, (1 - gun.clean) * 1);
const arms = (p) => clamp(p.limbs.armL + p.limbs.armR, 0, 1);

/** How far the muzzle wanders (rad), the player's crosshair and all. */
export function wobble(world, p) {
  const gun = heldGun(world, p);
  const d = gun && ITEMS.get(gun.def), f = p.held?.f;
  const still = p.speed < 0.2 && p.crouch > 0.6;
  let a = 0.004 * (1 + 0.9 * p.speed) * (p.crouch > 0.6 ? 0.6 : 1) * (d && HANDGUN(d) ? 1.6 : 1) * (f ? clamp(f.sway, 0.55, 1) : 1);
  if (f && f.rest < 1 && still) a *= f.rest + 0.28;
  const bad = clamp(1.15 * (1 - p.hp / 100) + 0.16 * p.wounds.filter((w) => w.open && !w.tied).length, 0, 1);
  a *= 1 + 0.45 * bad + 0.25 * (1 - p.stamina);
  const heft = !d ? 0 : HANDGUN(d) || d.cls === 'smg' ? 0.15 : d.cls === 'carbine' || d.cls === 'rifle' ? 0.55 : 1;
  a += arms(p) * (0.018 + 0.025 * heft) + p.shock * 0.012;
  if (p.state === 'down') a += 0.035 + 0.06 * Math.min(1, p.speed);
  return a;
}

/** A gun's own spread now (rad, half angle), fouling counted. */
export function spreadOf(gun, f) {
  const g = fouling(gun);
  return ((f.moa * (1 + 2 * g * g)) / 60) * (Math.PI / 180) * 0.5;
}

/** One step of a person's hands. */
export function hands(world, p, dt) {
  if (p.state === 'dead') return;
  const i = p.intent;
  if (p.kick > 0) kicking(world, p, dt);
  if (p.melee > 0 && !p.meleeHit && p.melee < 0.27) swung(world, p);
  if (i.act) {
    const a = i.act;
    i.act = null;
    if (!p.surrendered) begin(world, p, a);
  }
  if (p.task) task(world, p, dt);
  p.reachIn = toward(p.reachIn, p.task ? 1 : 0, dt * 6);
  stand(world, p, dt);
  trigger(world, p, dt);
}

/** Draws the gun in where a wall or the pointer is close, and aims it. */
function stand(world, p, dt) {
  const h = p.held;
  const c = Math.cos(p.face), s = Math.sin(p.face);
  let ready = 1;
  if (h) {
    const long = h.barrel + 0.35;
    const z = p.z + gunHeight(p);
    const free = world.seeFar(p.x, p.y, z, c, s, 0, long);
    if (free < long - 0.02) ready = clamp((free - 0.2) / (long - 0.2), 0, 1);
    if (Math.hypot(p.aimX - p.x, p.aimY - p.y) < 0.55) ready = Math.min(ready, 0.35);
    if (i0(p) === 'treat' || i0(p) === 'load') ready = 0.2;
    else if (p.task && p.task.kind !== 'load') ready = Math.min(ready, 0.75);
    if (p.intent.pace === 'run' && p.speed > 4) ready = Math.min(ready, 0.45);
  }
  p.ready = toward(p.ready, ready, dt * 5 * (h?.f?.ready ?? 1));
  const flat = Math.max(0.6, Math.hypot(p.aimX - p.x, p.aimY - p.y));
  const want = p.aimZ === null || p.aimZ === undefined ? 0 : Math.atan2(p.aimZ - (p.z + gunHeight(p)), flat);
  p.aimP = toward(p.aimP, clamp(want, -0.9, 0.5), dt * 6);
}
const i0 = (p) => p.task?.kind;

/** Where a shot's line starts: the body's own middle, a lean counted. */
const shoulder = (p) => [p.x + Math.sin(p.face) * p.lean * 0.36, p.y - Math.cos(p.face) * p.lean * 0.36];

/**
 * Which way a shot leaves. The line runs from the body through the point aimed
 * at, so what lies on it is hit however near or far the pointer is.
 */
function line(world, p) {
  const h = p.hold;
  const [ox, oy] = shoulder(p);
  const want = Math.atan2(p.aimY - oy, p.aimX - ox);
  const facing = turn(p.face, Math.atan2(p.aimY - p.y, p.aimX - p.x));
  const far = Math.hypot(p.aimX - p.x, p.aimY - p.y);
  let yaw = h.yaw;
  if (Math.abs(facing) < 0.3 && far > 0.8) yaw = want + p.recoil.y;
  const w = wobble(world, p);
  const t = p.swayT + p.id * 7.3;
  yaw += (w * (Math.sin(t) + 0.5 * Math.sin(t * 2.3 + 1.7))) / 1.5;
  const pitch = p.aimP + p.recoil.p + (w * 0.5 * (Math.sin(t * 1.3 + 0.6) + 0.5 * Math.sin(t * 2.9))) / 1.5;
  return [yaw, pitch];
}

function trigger(world, p, dt) {
  const pull = p.intent.trigger && !p.surrendered;
  if (!pull) {
    p.pulled = false;
    p.burst = 0;
  }
  const item = heldItem(world, p);
  if (!item) {
    if (pull && !p.pulled && !p.task) {
      p.pulled = true;
      if (!p.hands) begin(world, p, { do: 'melee' });
    }
    return;
  }
  const d = ITEMS.get(item.def);
  if (d.kind === 'grenade') {
    if (pull && !p.pulled && !p.task) {
      p.pulled = true;
      const reach = Math.hypot(p.aimX - p.x, p.aimY - p.y);
      p.task = { kind: 'cook', item: item.id, t: 0, time: 0.3 + Math.min(0.2, reach / 90) };
      world.emit({ kind: 'handled', what: 'pin', x: p.x, y: p.y, z: 1.3, by: p.id });
    }
    return;
  }
  if (d.kind !== 'gun') {
    if (pull && !p.pulled) {
      p.pulled = true;
      begin(world, p, { do: 'melee' });
    }
    return;
  }
  if (WORKED.has(d.action) && !item.cocked && item.next <= world.time && loaded(world, item) > 0 && !p.task) {
    item.cocked = true;
    chamber(world, item);
    world.emit({ kind: 'handled', what: 'bolt', x: p.x, y: p.y, z: 1.3, by: p.id });
  }
  if (!pull) return;
  // A pull stops shells going in one by one.
  if (p.task?.kind === 'shells' && loaded(world, item) > 0 && !p.pulled) p.task = null;
  // A gun that has only just come to hand is not aimed until it is posed.
  if (!p.hold || p.task || p.kick > 0 || p.vault || world.time < (item.next ?? 0)) return;
  const mode = d.modes[item.mode] ?? 'semi';
  if (p.pulled && mode === 'semi') return;
  if (p.pulled && mode === 'burst' && p.burst >= 3) return;
  const direct = FEEDS.has(d.action);
  const feed = feedOf(world, item);
  const ammo = direct ? (feed && count(feed) > 0 ? takeRound(feed) : null) : item.chamber;
  if (!ammo || (WORKED.has(d.action) && !item.cocked)) {
    if (!p.pulled) world.emit({ kind: 'handled', what: 'dry', x: p.x, y: p.y, z: 1.3, by: p.id });
    p.pulled = true;
    return;
  }
  p.pulled = true;
  p.burst++;
  item.chamber = null;
  fire(world, p, item, d, ammo);
  if (WORKED.has(d.action)) item.cocked = false;
  else if (!direct) chamber(world, item);
}

/** Feeds the next round, if there is one. */
export function chamber(world, gun) {
  if (gun.chamber) return;
  const f = feedOf(world, gun);
  if (f) gun.chamber = takeRound(f);
}

function fire(world, p, gun, d, ammoId) {
  const f = p.held.f, a = ITEMS.get(ammoId);
  const g = fouling(gun);
  const every = (d.every * (1 + 0.6 * g * g)) / f.rate;
  gun.next = Math.max(world.time, (gun.next ?? 0) + (world.time - (gun.next ?? 0) < 0.05 ? every : 0));
  if (gun.next <= world.time) gun.next = world.time + every;
  gun.clean = Math.max(0, gun.clean - 1 / 60);
  world.shots++;
  const [yaw, pitch] = line(world, p);
  // With no room before the muzzle, the round starts at the body.
  const [sx, sy] = shoulder(p), out = Math.hypot(p.hold.muzzle[0] - sx, p.hold.muzzle[1] - sy);
  let at = [sx + Math.cos(yaw) * out, sy + Math.sin(yaw) * out, p.hold.muzzle[2]];
  const chest = [p.x, p.y, at[2]];
  if (!world.clearLine(...chest, ...at)) at = [p.x + Math.cos(yaw) * 0.22, p.y + Math.sin(yaw) * 0.22, at[2]];
  const spread = spreadOf(gun, f);
  const barrel = (d.cls && { pistol: 0.92, revolver: 0.95, smg: 1.06, carbine: 0.95 }[d.cls]) || 1;
  const mps = a.mps * barrel * f.mps;
  for (let k = 0; k < a.pellets; k++) {
    const r = spread * Math.sqrt(world.rng.next()) * (a.load === 'slug' ? 0.25 : 1), t = world.rng.next() * Math.PI * 2;
    const y = yaw + r * Math.cos(t), z = pitch + r * Math.sin(t);
    launch(world, p, gun.def, ammoId, at, [Math.cos(y) * Math.cos(z), Math.sin(y) * Math.cos(z), Math.sin(z)], mps);
  }
  const joules = 0.5 * a.bullet * a.pellets * mps * mps;
  let db = 164.4 + 10 * Math.log10((joules * 1.7) / 1000) + f.loud;
  if (f.quiet) db -= f.quiet;
  const slow = a.load === 'subsonic' || mps < 335;
  world.emit({ kind: 'shot', x: at[0], y: at[1], z: at[2], dx: Math.cos(yaw), dy: Math.sin(yaw), by: p.id, gun: gun.def, voice: CARTRIDGES[d.cartridge].voice, quiet: f.quiet > 0, crack: !slow, db, flash: f.flash * (joules > 1500 ? 1.3 : joules > 700 ? 1 : 0.7), kg: p.held.kg });
  if (d.action !== 'revolver' && d.action !== 'break') world.casing(p, d, a);
  if (!f.quiet && p.ears < 0.5 && world.roofed(p.x, p.y)) p.deaf = Math.min(1, p.deaf + 0.09 * (joules / 1700));
  // The kick: what left the muzzle against what holds the gun.
  const v = (a.bullet * a.pellets * mps * 1.45) / Math.max(0.5, p.held.kg);
  const crouched = p.crouch > 0.6;
  let c = (crouched ? 0.76 : 1) * (1 + 0.12 * Math.min(3.5, p.speed)) * f.recoil * (1 + 0.65 * arms(p));
  if (f.rest < 1 && crouched && p.speed < 0.2) c *= 0.6;
  if (p.crouch > 1.2) c *= 1.3;
  const climb = 1.9 * v * c * (HANDGUN(d) ? 0.55 : 1);
  p.recoil.vp += climb;
  p.recoil.vy += climb * 0.5 * world.rng.range(-1, 1);
  p.recoil.back = Math.min(0.16, p.recoil.back + 0.02 * v * c);
}

/** Starts one thing for the hands, if they can. */
export function begin(world, p, a) {
  const gun = heldGun(world, p), item = heldItem(world, p);
  if (p.vault) return;
  if (p.task && !['reload', 'slot', 'kick', 'melee'].includes(a.do)) return;
  switch (a.do) {
    case 'reload':
      if (!p.task && gun) reload(world, p, gun, !!a.emergency);
      break;
    case 'rack':
      if (gun) rack(world, p, gun);
      break;
    case 'mode':
      if (gun && ITEMS.get(gun.def).modes.length > 1) p.task = { kind: 'mode', item: gun.id, t: 0, time: 0.35 };
      break;
    case 'slot':
      slot(world, p, a.n);
      break;
    case 'putAway':
      if (item) p.task = { kind: 'putAway', item: item.id, t: 0, time: 0.6 };
      break;
    case 'interact':
      world.interact(p, a);
      break;
    case 'kick':
      if (p.kick > 0 || p.state !== 'up' || Math.min(use(p, 'legL'), use(p, 'legR')) < 0.3) return;
      p.task = null;
      p.kick = 0.8;
      p.kickHit = false;
      break;
    case 'melee':
      if (p.melee > 0 || p.state !== 'up' || p.stamina < 0.05) return;
      p.task = null;
      p.melee = 0.45;
      p.meleeHit = false;
      p.stamina = Math.max(0, p.stamina - 0.07);
      world.emit({ kind: 'whoosh', x: p.x, y: p.y, z: 1.2, by: p.id });
      break;
    case 'throw':
      if (item) p.task = { kind: 'toss', item: item.id, t: 0, time: 0.12 };
      break;
    case 'torch':
      p.torch = !p.torch;
      world.emit({ kind: 'handled', what: 'selector', x: p.x, y: p.y, z: 1.2, by: p.id });
      break;
    case 'move': {
      const it = world.items.get(a.item);
      if (it) p.task = { kind: 'carry', item: it.id, to: a.to, t: 0, time: a.quick ? 0.35 : 0.7, slow: 0.8 };
      break;
    }
    default:
  }
}

function slot(world, p, n) {
  if (n < 3) {
    const id = p.slots[n];
    if (!id && !p.hands) return;
    if (!id) return;
    p.task = { kind: 'draw', n, t: 0, time: n === 2 ? 0.5 : 0.85 };
    return;
  }
  const want = p.quick[n - 3];
  if (!want) return;
  const d = ITEMS.get(want);
  const it = world.items.ownedBy(p).filter((i) => i.def === want).sort((a, b) => (a.uses ?? 0) - (b.uses ?? 0))[0];
  if (!it) return;
  if (p.task?.kind === 'treat') return;
  if (d.kind === 'medical') {
    const wound = treats(p, d);
    if (!wound) return world.say(p, 'NOTHING TO TREAT WITH THAT');
    p.task = { kind: 'treat', item: it.id, key: n, t: 0, time: d.seconds * (1 + 0.5 * arms(p)), slow: 0.45, wound };
    world.emit({ kind: 'cloth', x: p.x, y: p.y, z: 1, by: p.id });
  } else if (d.kind === 'food') {
    p.task = { kind: 'eat', item: it.id, t: 0, time: 2.2, slow: 0.6 };
  } else if (it.id !== p.hands) p.task = { kind: 'take', item: it.id, t: 0, time: 0.6 };
}

/** The best full feed on a person for a gun, or null. */
export function spareFeed(world, p, gun) {
  const d = ITEMS.get(gun.def);
  let best = null, most = 0;
  for (const i of world.items.ownedBy(p)) {
    const m = ITEMS.get(i.def);
    if (m.kind !== 'magazine' || m.family !== d.family || m.cartridge !== d.cartridge || i.place.at === 'mag') continue;
    const n = count(i);
    if (n > most) { most = n; best = i; }
  }
  return best;
}

export function looseFor(world, p, cartridge) {
  return world.items.ownedBy(p).filter((i) => ITEMS.get(i.def).kind === 'ammo' && ITEMS.get(i.def).cartridge === cartridge).sort((a, b) => b.n - a.n)[0] ?? null;
}

/** Whether a person has anything more to put in a gun. */
export const canReload = (world, p, gun) => {
  const d = ITEMS.get(gun.def);
  return d.family ? !!spareFeed(world, p, gun) : !!looseFor(world, p, d.cartridge);
};

function reload(world, p, gun, emergency) {
  const d = ITEMS.get(gun.def);
  const slow = 1 + 0.75 * arms(p);
  if (d.family) {
    const next = spareFeed(world, p, gun);
    if (!next) {
      const loose = looseFor(world, p, d.cartridge);
      const mag = world.items.get(gun.mag);
      if (loose && mag && count(mag) < ITEMS.get(mag.def).rounds) {
        // No feed left: thumb loose rounds into the seated one.
        p.task = { kind: 'load', item: mag.id, from: loose.id, left: ITEMS.get(mag.def).rounds - count(mag), t: 0, time: 0.45 * slow, slow: 0.6 };
        return;
      }
      return world.say(p, 'NO MORE FEEDS FOR THIS GUN');
    }
    const seated = world.items.get(gun.mag);
    if (seated && count(seated) >= ITEMS.get(seated.def).rounds && count(next) <= count(seated)) return;
    const belt = d.action === 'belt', drum = ITEMS.get(next.def).cells[0] > 1 && !belt;
    p.task = { kind: 'reload', item: gun.id, next: next.id, emergency, out: false, t: 0, time: ((belt ? 6.5 : emergency ? 1.6 : 2.2) + (drum ? 1.2 : 0)) * slow, slow: belt ? 0.4 : 0.75 };
    return;
  }
  if (count(gun) >= d.holds) return;
  const loose = looseFor(world, p, d.cartridge);
  if (!loose) return world.say(p, 'NO ROUNDS FOR THIS GUN');
  if (d.action === 'break' || d.action === 'revolver') world.emit({ kind: 'handled', what: 'magOut', x: p.x, y: p.y, z: 1.2, by: p.id });
  p.task = { kind: 'shells', item: gun.id, t: 0, time: (d.cls === 'shotgun' ? 0.5 : 0.42) * slow, slow: 0.7 };
}

/** X: chambers a round; on a ready gun it cleans the action. */
function rack(world, p, gun) {
  const d = ITEMS.get(gun.def);
  const service = gun.cocked && (gun.chamber || FEEDS.has(d.action)) && gun.clean < 0.98;
  p.task = { kind: 'rack', item: gun.id, service, t: 0, time: 0.55 * (1 + 0.75 * arms(p)) + (service ? 2 * fouling(gun) : 0), slow: 0.8 };
}

function task(world, p, dt) {
  const t = p.task;
  const it = t.item !== undefined ? world.items.get(t.item) : null;
  if (t.item !== undefined && !it) return void (p.task = null);
  if (t.kind === 'treat' && !p.intent.useHeld) {
    // Letting go stops the work; nothing is used up.
    p.task = null;
    return;
  }
  t.t += dt;
  if (t.kind === 'reload' && !t.out && t.t > t.time * 0.4) magOut(world, p, it, t);
  if (t.t < t.time) return;
  p.task = null;
  switch (t.kind) {
    case 'reload':
      magIn(world, p, it, t);
      break;
    case 'shells':
      shellIn(world, p, it, t);
      break;
    case 'load': {
      const from = world.items.get(t.from);
      if (!from || !canReach(world, p, it)) break;
      addRound(it, from.def);
      if (--from.n <= 0) world.useUp(from);
      world.emit({ kind: 'handled', what: 'roundIn', x: p.x, y: p.y, z: 1, by: p.id });
      if (t.left > 1 && from.n > 0 && !p.intent.trigger) p.task = { ...t, t: 0, left: t.left - 1 };
      else {
        const gun = heldGun(world, p);
        if (gun && gun.mag === it.id && !FEEDS.has(ITEMS.get(gun.def).action)) chamber(world, gun);
      }
      refresh(world, p);
      break;
    }
    case 'rack': {
      const d = ITEMS.get(it.def);
      if (it.chamber && t.service) {
        giveRounds(world, p, it.chamber, 1);
        it.chamber = null;
      }
      if (t.service) it.clean = 1;
      it.cocked = true;
      if (!FEEDS.has(d.action)) chamber(world, it);
      world.emit({ kind: 'handled', what: 'bolt', x: p.x, y: p.y, z: 1.3, by: p.id });
      break;
    }
    case 'mode':
      it.mode = (it.mode + 1) % ITEMS.get(it.def).modes.length;
      world.emit({ kind: 'handled', what: 'selector', x: p.x, y: p.y, z: 1.3, by: p.id });
      break;
    case 'draw':
      draw(world, p, t.n);
      break;
    case 'putAway':
      putAway(world, p);
      break;
    case 'take': {
      if (p.hands && !putAway(world, p)) break;
      lift(world, it);
      hold(world, p, it);
      break;
    }
    case 'cook':
      release(world, p, it, { live: true, low: p.state === 'down' });
      rearm(world, p);
      break;
    case 'toss':
      release(world, p, it, { live: false });
      world.emit({ kind: 'whoosh', x: p.x, y: p.y, z: 1.2, by: p.id });
      break;
    case 'treat': {
      const d = ITEMS.get(it.def);
      const wound = treats(p, d);
      if (wound) apply(world, p, it, wound);
      const more = world.items.get(it.id) && treats(p, d);
      if (more && p.intent.useHeld) p.task = { ...t, t: 0, wound: more };
      break;
    }
    case 'eat':
      world.eat(p, it);
      break;
    case 'carry': {
      const r = move(world, p, it, t.to);
      if (!r.ok) world.say(p, r.why.toUpperCase());
      break;
    }
    default:
  }
  refresh(world, p);
}

function magOut(world, p, gun, t) {
  t.out = true;
  const old = world.items.get(gun.mag);
  world.emit({ kind: 'handled', what: 'magOut', x: p.x, y: p.y, z: 1.2, by: p.id });
  if (!old) return;
  // An emergency change lets the old one fall; so does an empty one with no room.
  if (t.emergency || !stow(world, p, old)) dropAt(world, old, p.x + Math.cos(p.face) * 0.3, p.y + Math.sin(p.face) * 0.3);
}

function magIn(world, p, gun, t) {
  const next = world.items.get(t.next);
  if (!next || world.items.owner(next) !== p.id) return;
  if (!t.out) magOut(world, p, gun, t);
  lift(world, next);
  gun.mag = next.id;
  next.place = { at: 'mag', in: gun.id };
  world.emit({ kind: 'handled', what: 'magIn', x: p.x, y: p.y, z: 1.2, by: p.id });
  if (!FEEDS.has(ITEMS.get(gun.def).action) && !gun.chamber) {
    chamber(world, gun);
    gun.cocked = true;
    world.emit({ kind: 'handled', what: 'bolt', x: p.x, y: p.y, z: 1.3, by: p.id });
  }
}

function shellIn(world, p, gun, t) {
  const d = ITEMS.get(gun.def);
  const loose = looseFor(world, p, d.cartridge);
  if (!loose || count(gun) >= d.holds) return;
  addRound(gun, loose.def);
  if (--loose.n <= 0) world.useUp(loose);
  world.emit({ kind: 'handled', what: 'roundIn', x: p.x, y: p.y, z: 1.2, by: p.id });
  if (!gun.chamber && !FEEDS.has(d.action)) {
    chamber(world, gun);
    gun.cocked = true;
    world.emit({ kind: 'handled', what: 'bolt', x: p.x, y: p.y, z: 1.3, by: p.id });
  }
  if (count(gun) < d.holds && looseFor(world, p, d.cartridge)) p.task = { ...t, t: 0 };
  else if (d.action === 'break' || d.action === 'revolver') world.emit({ kind: 'handled', what: 'magIn', x: p.x, y: p.y, z: 1.2, by: p.id });
}

/** Puts what is held back where it goes: a sling, a pocket, or the floor. */
export function putAway(world, p) {
  const item = heldItem(world, p);
  if (!item) return true;
  const d = ITEMS.get(item.def);
  if (d.kind === 'gun') {
    const n = d.long ? [0, 1].find((k) => !p.slots[k]) : p.slots[2] ? [0, 1].find((k) => !p.slots[k]) : 2;
    if (n !== undefined) {
      lift(world, item);
      p.slots[n] = item.id;
      item.place = { at: 'sling', by: p.id, n };
      refresh(world, p);
      return true;
    }
  }
  if (!stow(world, p, item)) dropAt(world, item, p.x + Math.cos(p.face) * 0.3, p.y + Math.sin(p.face) * 0.3);
  refresh(world, p);
  return true;
}

export function draw(world, p, n) {
  const next = world.items.get(p.slots[n]);
  if (!next) return;
  p.slots[n] = null;
  next.place = null;
  putAway(world, p);
  hold(world, p, next);
  p.lastGun = next.id;
  world.emit({ kind: 'cloth', x: p.x, y: p.y, z: 1, by: p.id });
}

/** After a throw, the gun last held comes back to hand. */
function rearm(world, p) {
  const n = p.slots.findIndex((id) => id !== null && id === p.lastGun);
  const k = n >= 0 ? n : p.slots.findIndex(Boolean);
  if (k >= 0) p.task = { kind: 'draw', n: k, t: 0, time: 0.5 };
}

function kicking(world, p, dt) {
  p.kick = Math.max(0, p.kick - dt);
  if (p.kickHit || p.kick > 0.8 * 0.55) return;
  p.kickHit = true;
  const c = Math.cos(p.face), s = Math.sin(p.face), z = p.z + 0.55;
  const reach = 0.95;
  for (const o of world.people) {
    if (o === p || o.state === 'dead') continue;
    const dx = o.x - p.x, dy = o.y - p.y, d = Math.hypot(dx, dy);
    if (d > reach + 0.25 || (dx * c + dy * s) / Math.max(0.01, d) < 0.6) continue;
    o.stagger = 0.6;
    o.shoveX += c * 4; o.shoveY += s * 4;
    o.recoil.vy += world.rng.range(-4, 4);
    hurt(world, o, { damage: 8, flat: true, part: 'pelvis', x: o.x, y: o.y, z: 0.7, dx: c, dy: s, by: p.id, cause: 'a kick', bleed: 0, stopped: true });
    world.emit({ kind: 'kick', x: o.x, y: o.y, z, by: p.id, on: o.id, db: 85 });
    return;
  }
  const leaf = world.doorHit(p.x, p.y, z, c, s, 0, reach);
  const still = world.vox.hit(p.x, p.y, z, c, s, 0, leaf ? leaf.t : reach) ?? world.vox.hit(p.x, p.y, p.z + 0.95, c, s, 0, leaf ? leaf.t : reach);
  if (still) {
    const h = still, x = p.x + c * (h.t + 0.02), y = p.y + s * (h.t + 0.02);
    world.emit({ kind: 'kick', x, y, z, by: p.id, m: h.m, db: 100 });
    strike(world, x, y, z, 294, [c * 3, s * 3, 0], 0.2);
  } else if (leaf) {
    const d = leaf.door, a = leafAngle(d);
    const side = (p.x - d.x) * -Math.sin(a) + (p.y - d.y) * Math.cos(a) >= 0 ? -1 : 1;
    swing(world, d, side * (d.kind === 'heavy' ? 3.4 : 6), p.id);
    if (d.kind !== 'heavy') hitDoor(world, d, leaf.i, leaf.k, 200, p.id);
    world.emit({ kind: 'kick', x: d.x, y: d.y, z, by: p.id, m: d.m, db: 105 });
    // Whoever stands behind the leaf is caught by it.
    for (const o of world.people) if (o !== p && o.state === 'up' && Math.hypot(o.x - p.x - c * 1.3, o.y - p.y - s * 1.3) < 0.8) o.stagger = 0.7;
  }
}

function swung(world, p) {
  p.meleeHit = true;
  const item = heldItem(world, p), d = item && ITEMS.get(item.def);
  const kg = d ? (p.held?.kg ?? d.kg) : 0.6;
  const heft = Math.min(1.4, Math.sqrt(kg));
  const reach = 1.05 + Math.min(0.45, d?.length ?? 0.1);
  const c = Math.cos(p.face), s = Math.sin(p.face);
  for (const o of world.people) {
    if (o === p || o.state === 'dead') continue;
    const dx = o.x - p.x, dy = o.y - p.y, l = Math.hypot(dx, dy);
    if (l > reach || (dx * c + dy * s) / Math.max(0.01, l) < 0.55 || !world.clearLine(p.x, p.y, 1.2, o.x, o.y, Math.min(1.2, o.z + eyeHeight(o)))) continue;
    const blow = d?.blow ?? (d ? 20 * (0.9 + 0.55 * heft) : 10);
    hurt(world, o, { damage: blow, flat: true, part: world.rng.chance(0.25) ? 'head' : 'torso', x: o.x, y: o.y, z: 1.3, dx: c, dy: s, by: p.id, cause: d ? d.name : 'fists', bleed: d?.blow ? 0.5 : 0.1 });
    o.stagger = Math.max(o.stagger, 0.5);
    o.shoveX += c * 2.6; o.shoveY += s * 2.6;
    world.emit({ kind: 'kick', x: o.x, y: o.y, z: 1.2, by: p.id, on: o.id, db: 82 });
    return;
  }
  const leaf = world.doorHit(p.x, p.y, 1.2, c, s, 0, reach);
  if (leaf) return hitDoor(world, leaf.door, leaf.i, leaf.k, 40 * heft, p.id);
  const h = world.vox.hit(p.x, p.y, p.z + 1.2, c, s, 0, reach);
  if (h) {
    strike(world, p.x + c * (h.t + 0.01), p.y + s * (h.t + 0.01), 1.2, 60 * heft, [-c, -s, 0], 0.15);
    world.emit({ kind: 'struck', x: p.x + c * h.t, y: p.y + s * h.t, z: 1.2, m: h.m, energy: 60, nx: h.nx, ny: h.ny, nz: h.nz, by: p.id });
  }
}

export { near, figures, LOADS };
