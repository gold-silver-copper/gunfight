// The hands: the trigger and what follows, reloads and other tasks that take
// time, kicks, swings, throws and dressings.

import { apart, clamp, toward, turn } from '../core/math.js';
import { CARTRIDGES, CLASSES } from '../data/guns.js';
import { ITEMS, spec } from '../data/catalogue.js';
import { addRound, canReach, chamberless, count, dropAt, giveRounds, has, hold, move, put, refresh, sling, stow, takeRound } from './items.js';
import { apply, hurt, inspectBody, treats } from './health.js';
import { arms, legs, slowness, tremble, unsteady } from './body.js';
import { eyeHeight, flat, gunHeight, outrun, topple } from './people.js';
import { letGo, take, within } from './grip.js';
import { eat } from './needs.js';
import { launch } from './rounds.js';
import { release } from './blasts.js';
import { strike } from './matter.js';
import { boot, thingAt, thingById } from './things.js';
import { doorTask, hitDoor, nearestDoor, sideOf, swing } from './doors.js';

/** How long a push, a blow of the dead, one with a gun's butt and one with the fist take (s). */
const PUSHES = 0.42, CLAWS = 0.7, BUTTS = 0.5, PUNCHES = 0.34;
const HANDGUN = (d) => d.cls === 'pistol' || d.cls === 'revolver';
/** Actions worked again after each shot before the next. */
const WORKED = new Set(['pump', 'bolt']);

/** Whether a gun's rounds can be seen and counted when opened. */
export const countable = (d) => d.action === 'revolver' || d.action === 'break';

/** What a hand tells of a feed by weight, in words. */
export function magFeel(n, max) {
  if (n <= 0) return 'empty';
  if (n >= max) return 'full';
  const f = n / max;
  if (f >= 0.75) return 'nearly full';
  if (f >= 0.38) return 'about half';
  if (f >= 0.15 && n > 1) return 'light';
  return 'nearly empty';
}

/** What checking a held gun tells: exact count when openable, else weight and chamber. */
export function gunCheck(gun) {
  const d = spec(gun);
  if (countable(d)) {
    const n = count(gun);
    return { countable: true, n, max: d.holds, hasFeed: true, feel: magFeel(n, d.holds), chamber: null, belt: false };
  }
  const feed = feedOf(gun), hasFeed = !!feed;
  const max = d.family ? (feed ? spec(feed).rounds : 0) : d.holds;
  return {
    countable: false, hasFeed, feel: hasFeed ? magFeel(count(feed), max) : null,
    chamber: chamberless(d.action) ? null : !!gun.chamber, belt: d.action === 'belt',
  };
}

export const heldGun = (p) => (p.hands && spec(p.hands).kind === 'gun' ? p.hands : null);
export const feedOf = (gun) => (spec(gun).family ? gun.mag : gun);
/** Rounds ready in a gun: what is seated and what is chambered. */
export function loaded(gun) {
  const f = feedOf(gun);
  return (f ? count(f) : 0) + (gun.chamber ? 1 : 0);
}
const fouling = (gun) => 1 - gun.clean;

/** Whether the gun is laid on the ground: flat, still, and of one's own will. */
const grounded = (p) => p.state === 'up' && flat(p) && p.speed < 0.2 && !(p.toppled > 0);

/** How far the muzzle wanders (rad), the player's crosshair and all. */
export function wobble(p) {
  const gun = heldGun(p);
  const d = gun && spec(gun), f = p.held?.f;
  const still = p.speed < 0.2 && p.crouch > 0.6;
  let a = 0.004 * (1 + 0.9 * p.speed) * (p.crouch > 0.6 ? 0.6 : 1) * (d && HANDGUN(d) ? 1.6 : 1) * (f ? clamp(f.sway, 0.55, 1) : 1);
  if (f && f.rest < 1 && still) a *= f.rest + 0.28;
  a *= unsteady(p);
  const heft = !d ? 0 : HANDGUN(d) || d.cls === 'smg' ? 0.15 : d.cls === 'carbine' || d.cls === 'rifle' ? 0.55 : 1;
  a += arms(p) * (0.018 + 0.025 * heft) + tremble(p);
  if (grounded(p)) a *= 0.4;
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
  if (p.melee > 0 && !p.meleeHit && p.melee < p.swings * 0.6) (p.pushes ? pushed : swung)(world, p);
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
    if (p.task?.kind === 'treat' || p.task?.kind === 'load' || p.task?.kind === 'inspect') ready = 0.2;
    else if (p.task) ready = Math.min(ready, 0.75);
    if (p.intent.pace === 'run' && p.speed > 4) ready = Math.min(ready, 0.45);
    if (p.toppled > 0) ready = 0.2;
  }
  p.ready = toward(p.ready, ready, dt * 5 * (h?.f?.ready ?? 1));
  const flat = Math.max(0.6, Math.hypot(p.aimX - p.x, p.aimY - p.y));
  const want = p.aimZ === null ? 0 : Math.atan2(p.aimZ - (p.z + gunHeight(p)), flat);
  p.aimP = toward(p.aimP, clamp(want, -0.9, 1.2), dt * 6);
}

/** Where a shot's line starts: the body's own middle, a lean counted. */
const shoulder = (p) => [p.x + Math.sin(p.face) * p.lean * 0.36, p.y - Math.cos(p.face) * p.lean * 0.36];

/**
 * Which way a shot leaves. The line runs from the body through the point aimed
 * at, so what lies on it is hit however near or far the pointer is.
 */
function line(p) {
  const h = p.hold;
  const [ox, oy] = shoulder(p);
  const want = Math.atan2(p.aimY - oy, p.aimX - ox);
  const facing = turn(p.face, Math.atan2(p.aimY - p.y, p.aimX - p.x));
  const far = Math.hypot(p.aimX - p.x, p.aimY - p.y);
  let yaw = h.yaw;
  if (Math.abs(facing) < 0.3 && far > 0.8) yaw = want + p.recoil.y;
  const w = wobble(p);
  const t = p.swayT + p.id * 7.3;
  yaw += (w * (Math.sin(t) + 0.5 * Math.sin(t * 2.3 + 1.7))) / 1.5;
  const pitch = p.aimP + p.recoil.p + (w * 0.5 * (Math.sin(t * 1.3 + 0.6) + 0.5 * Math.sin(t * 2.9))) / 1.5;
  return [yaw, pitch];
}

/** A pull made this long (s) before the gun is ready again is not lost. */
const EARLY = 0.15;
/** From this share of a reload on, a pull waits for the end of it. Where one starts with the old feed already out. */
const SEATING = 0.8, HALF_DONE = 0.3;

function trigger(world, p, dt) {
  const down = p.intent.trigger && !p.surrendered;
  if (down && !p.finger) p.asked = world.time;
  p.finger = down;
  const pull = down || (!p.surrendered && world.time - p.asked < EARLY);
  if (!pull) {
    p.pulled = false;
    p.burst = 0;
  } else if (p.task?.kind === 'check' || p.task?.kind === 'inspect') p.task = null;
  const item = p.hands;
  if (!item) {
    if (pull && !p.pulled && !p.task) {
      p.pulled = true;
      if (p.grip) letGo(world, p);
      else begin(world, p, { do: 'melee' });
    }
    return;
  }
  const d = spec(item);
  if (d.kind === 'grenade') {
    if (pull && !p.pulled && !p.task) {
      p.pulled = true;
      const reach = Math.hypot(p.aimX - p.x, p.aimY - p.y);
      p.task = { kind: 'cook', item, t: 0, time: 0.3 + Math.min(0.2, reach / 90) };
      world.sound(p, 'handled', 1.3, { what: 'pin' });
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
  if (WORKED.has(d.action) && !item.cocked && item.next <= world.time && loaded(item) > 0 && !p.task) {
    item.cocked = true;
    chamber(item);
    world.sound(p, 'handled', 1.3, { what: 'bolt' });
  }
  if (!pull) return;
  // A pull stops shells going in one by one.
  if (p.task?.kind === 'shells' && loaded(item) > 0 && !p.pulled) p.task = null;
  // So it does a change of feeds, for what is still in the gun, if only in its chamber.
  if (p.task?.kind === 'reload' && loaded(item) > 0 && !p.pulled && p.task.t < p.task.time * SEATING) p.task = null;
  // A gun that has only just come to hand is not aimed until it is posed.
  if (!p.hold || p.task || p.kick > 0 || p.vault || world.time < (item.next ?? 0)) return;
  const mode = d.modes[item.mode] ?? 'semi';
  if (p.pulled && mode === 'semi') return;
  if (p.pulled && mode === 'burst' && p.burst >= 3) return;
  const direct = chamberless(d.action);
  const feed = feedOf(item);
  const ammo = direct ? (feed && count(feed) > 0 ? takeRound(feed) : null) : item.chamber;
  if (!ammo || (WORKED.has(d.action) && !item.cocked)) {
    if (!p.pulled) world.sound(p, 'handled', 1.3, { what: 'dry' });
    p.pulled = true;
    return;
  }
  p.pulled = true;
  p.asked = -EARLY;
  p.burst++;
  item.chamber = null;
  fire(world, p, item, d, ammo);
  if (WORKED.has(d.action)) item.cocked = false;
  else if (!direct) chamber(item);
}

/** Feeds the next round, if there is one. */
export function chamber(gun) {
  if (gun.chamber) return;
  const f = feedOf(gun);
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
  const [yaw, pitch] = line(p);
  // With no room before the muzzle, the round starts at the body.
  const [sx, sy] = shoulder(p), out = Math.hypot(p.hold.muzzle[0] - sx, p.hold.muzzle[1] - sy);
  let at = [sx + Math.cos(yaw) * out, sy + Math.sin(yaw) * out, p.hold.muzzle[2]];
  const chest = [p.x, p.y, at[2]];
  if (!world.clearLine(...chest, ...at)) at = [p.x + Math.cos(yaw) * 0.22, p.y + Math.sin(yaw) * 0.22, at[2]];
  const spread = spreadOf(gun, f);
  const mps = a.mps * CLASSES[d.cls].barrel * f.mps;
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
  if (flat(p)) c *= grounded(p) ? 0.6 : 1.3;
  const climb = 1.9 * v * c * (HANDGUN(d) ? 0.55 : 1);
  p.recoil.vp += climb;
  // A long burst walks off to the right, for as long as it is held.
  p.recoil.vy += climb * 0.5 * (world.rng.range(-1, 1) - 1.2 * outrun(p));
  const back = Math.min(0.15, 0.06 * v * c * (HANDGUN(d) ? 0.55 : 1));
  p.recoil.back = Math.min(0.15, p.recoil.back + back);
  // It is taken by the shoulder, which turns with it.
  if (p.body) p.body.wrench.v[0] -= back * 60;
}

/** Starts one thing for the hands, if they can. */
export function begin(world, p, a) {
  const gun = heldGun(p), item = p.hands;
  if (p.vault) return;
  // Both hands are on what is held on to: anything else lets it go first.
  if (p.grip && a.do !== 'torch') {
    letGo(world, p);
    if (a.do !== 'slot') return;
  }
  if (p.task?.kind === 'check' || p.task?.kind === 'inspect') {
    if (a.do === p.task.kind) return;
    p.task = null;
  }
  if (p.task && !['reload', 'slot', 'kick', 'melee', 'push'].includes(a.do)) return;
  switch (a.do) {
    case 'reload':
      if (!p.task && gun) reload(world, p, gun, !!a.emergency);
      break;
    case 'rack':
      if (gun) rack(world, p, gun);
      break;
    case 'check':
      if (gun) {
        p.task = { kind: 'check', item: gun, t: 0, time: 0.8, slow: 0.8 };
        world.sound(p, 'handled', 1.3, { what: 'magOut', db: 46 });
      }
      break;
    case 'inspect':
      p.task = { kind: 'inspect', t: 0, time: 2, slow: 0.5 };
      world.sound(p, 'cloth', 1);
      break;
    case 'mode':
      if (gun && spec(gun).modes.length > 1) p.task = { kind: 'mode', item: gun, t: 0, time: 0.35 };
      break;
    case 'slot':
      slot(world, p, a.n);
      break;
    case 'putAway':
      if (item) p.task = { kind: 'putAway', item, t: 0, time: 0.6 };
      break;
    case 'interact':
      world.interact(p);
      break;
    case 'kick':
      if (p.kick > 0 || p.state !== 'up' || flat(p) || legs(p) < 0.3) return;
      p.task = null;
      p.kick = 0.8;
      p.kickHit = false;
      break;
    case 'melee':
      if (p.melee > 0 || p.state !== 'up' || flat(p) || p.stamina < 0.05) return;
      arc(world, p, item && spec(item), false);
      break;
    case 'push':
      if (p.melee > 0 || p.state !== 'up' || flat(p) || p.stamina < 0.05) return;
      arc(world, p, null, true);
      break;
    case 'grip':
      if (within(world, p)) p.task = { kind: 'grip', t: 0, time: 0.5, slow: 0.4 };
      break;
    case 'throw':
      if (item) p.task = { kind: 'toss', item, t: 0, time: 0.12 };
      break;
    case 'torch':
      p.torch = !p.torch;
      world.sound(p, 'handled', 1.2, { what: 'selector' });
      break;
    case 'move':
      p.task = { kind: 'carry', item: a.item, to: a.to, t: 0, time: a.quick ? 0.35 : 0.7, slow: 0.8 };
      break;
    default:
  }
}

function slot(world, p, n) {
  if (n < 3) {
    if (p.slots[n]) p.task = { kind: 'draw', n, t: 0, time: n === 2 ? 0.5 : 0.85 };
    return;
  }
  const want = p.quick[n - 3];
  if (!want) return;
  const d = ITEMS.get(want);
  const it = world.items.ownedBy(p).filter((i) => i.def === want).sort((a, b) => (a.uses ?? 0) - (b.uses ?? 0))[0];
  if (!it) return;
  if (p.task?.kind === 'treat') return;
  if (d.kind === 'food') {
    if (!p.needs) return;
    p.task = { kind: 'eat', item: it, key: n, t: 0, time: d.seconds ?? (d.eat > 0 ? 5 : 2.5), slow: 0.6 };
    world.sound(p, 'cloth', 1);
  } else if (d.kind === 'medical') {
    const wound = treats(p, d);
    // Feeling for a wound that is not there takes as long as a look, so a tap leaks nothing.
    p.task = { kind: 'treat', item: it, key: n, t: 0, time: wound ? d.seconds : 2, slow: 0.45, wound };
    world.sound(p, 'cloth', 1);
  } else if (it !== p.hands) p.task = { kind: 'take', item: it, t: 0, time: 0.6 };
}

/** The best full feed on a person for a gun, or null. */
export function spareFeed(world, p, gun) {
  const d = spec(gun);
  let best = null, most = 0;
  for (const i of world.items.ownedBy(p)) {
    const m = spec(i);
    if (m.kind !== 'magazine' || m.family !== d.family || m.cartridge !== d.cartridge || i.place.at === 'mag') continue;
    const n = count(i);
    if (n > most) { most = n; best = i; }
  }
  return best;
}

export function looseFor(world, p, cartridge) {
  return world.items.ownedBy(p).filter((i) => spec(i).kind === 'ammo' && spec(i).cartridge === cartridge).sort((a, b) => b.n - a.n)[0] ?? null;
}

/** Whether a person has anything more to put in a gun. */
export const canReload = (world, p, gun) => {
  const d = spec(gun);
  return d.family ? !!spareFeed(world, p, gun) : !!looseFor(world, p, d.cartridge);
};

function reload(world, p, gun, emergency) {
  const d = spec(gun);
  if (d.family) {
    const next = spareFeed(world, p, gun);
    if (!next) {
      const loose = looseFor(world, p, d.cartridge);
      const { mag } = gun;
      if (loose && mag && count(mag) < spec(mag).rounds) {
        // No feed left: thumb loose rounds into the seated one.
        p.task = { kind: 'load', item: mag, from: loose, left: spec(mag).rounds - count(mag), t: 0, time: 0.45, slow: 0.6 };
        return;
      }
      return world.say(p, 'NO MORE FEEDS FOR THIS GUN');
    }
    const seated = gun.mag;
    if (seated && count(seated) >= spec(seated).rounds && count(next) <= count(seated)) return;
    const belt = d.action === 'belt', drum = spec(next).cells[0] > 1 && !belt;
    const time = (belt ? 6.5 : emergency ? 1.6 : 2.2) + (drum ? 1.2 : 0), out = !seated;
    p.task = { kind: 'reload', item: gun, next, emergency, out, t: out ? time * HALF_DONE : 0, time, slow: belt ? 0.4 : 0.75 };
    return;
  }
  if (count(gun) >= d.holds) return;
  const loose = looseFor(world, p, d.cartridge);
  if (!loose) return world.say(p, 'NO ROUNDS FOR THIS GUN');
  if (d.action === 'break' || d.action === 'revolver') world.sound(p, 'handled', 1.2, { what: 'magOut' });
  p.task = { kind: 'shells', item: gun, t: 0, time: d.cls === 'shotgun' ? 0.5 : 0.42, slow: 0.7 };
}

/** X: chambers a round; on a ready gun it cleans the action. */
function rack(world, p, gun) {
  const d = spec(gun);
  const service = gun.cocked && (gun.chamber || chamberless(d.action)) && gun.clean < 0.98;
  p.task = { kind: 'rack', item: gun, service, t: 0, time: 0.55 + (service ? 2 * fouling(gun) : 0), slow: 0.8 };
}

function task(world, p, dt) {
  const t = p.task, it = t.item;
  const door = t.door && world.doors.find((d) => d.id === t.door);
  if (t.door && (doorTask(p, door) !== t.kind || apart(p, t.target) > 1.45 || (door.grenade ?? p.hands) !== it)) {
    p.task = null;
    return;
  }
  // The thing is gone, or a dressing was let go of, or a look was broken off.
  if ((it && !world.items.get(it.id)) || (t.kind === 'treat' && !p.intent.useHeld)
    || ((t.kind === 'check' || t.kind === 'inspect') && p.intent.trigger && !p.surrendered)
    || (t.kind === 'inspect' && p.intent.pace === 'run' && (p.intent.walkX || p.intent.walkY))) {
    p.task = null;
    return;
  }
  t.t += dt / slowness(p);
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
      const { from } = t;
      if (!world.items.get(from.id) || !canReach(world, p, it)) break;
      addRound(it, from.def);
      if (--from.n <= 0) world.items.drop(from);
      world.sound(p, 'handled', 1, { what: 'roundIn' });
      if (t.left > 1 && from.n > 0 && !p.intent.trigger) p.task = { ...t, t: 0, left: t.left - 1 };
      else {
        const gun = heldGun(p);
        if (gun && gun.mag === it && !chamberless(spec(gun).action)) chamber(gun);
      }
      refresh(world, p);
      break;
    }
    case 'rack': {
      const d = spec(it);
      if (it.chamber && t.service) {
        giveRounds(world, p, it.chamber, 1);
        it.chamber = null;
      }
      if (t.service) it.clean = 1;
      it.cocked = true;
      if (!chamberless(d.action)) chamber(it);
      world.sound(p, 'handled', 1.3, { what: 'bolt' });
      break;
    }
    case 'mode':
      it.mode = (it.mode + 1) % spec(it).modes.length;
      world.sound(p, 'handled', 1.3, { what: 'selector' });
      break;
    case 'draw':
      draw(world, p, t.n);
      break;
    case 'putAway':
      putAway(world, p);
      break;
    case 'take':
      putAway(world, p);
      hold(world, p, it);
      break;
    case 'grip':
      if (heldGun(p)) p.lastGun = p.hands;
      putAway(world, p);
      take(world, p);
      break;
    case 'rig':
      put(it, { at: 'door', in: door, side: sideOf(door, p), armed: world.time + 1.5, lost: door.lost, setter: p.id });
      rearm(world, p);
      break;
    case 'unrig':
      if (p.hands && stow(world, p, it)) break;
      putAway(world, p);
      hold(world, p, it);
      break;
    case 'cook':
      release(world, p, it, { live: true, low: flat(p) });
      rearm(world, p);
      break;
    case 'toss':
      release(world, p, it, { live: false });
      world.sound(p, 'whoosh', 1.2);
      break;
    case 'check':
      if (it === p.hands) world.emit({ kind: 'checked', person: p.id, gun: it.id, ...gunCheck(it) });
      break;
    case 'inspect':
      world.emit({ kind: 'inspected', person: p.id, wounds: inspectBody(p) });
      break;
    case 'eat':
      eat(p, spec(it));
      if (--it.uses <= 0) world.items.drop(it);
      break;
    case 'treat': {
      const d = spec(it);
      const wound = treats(p, d);
      if (wound) apply(world, p, it, wound);
      else world.say(p, 'NOTHING TO TREAT WITH THAT');
      const more = wound && it.place && treats(p, d);
      if (more && p.intent.useHeld) p.task = { ...t, t: 0, wound: more };
      break;
    }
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
  const old = gun.mag;
  t.old = old?.def ?? null;
  world.sound(p, 'handled', 1.2, { what: 'magOut' });
  if (!old) return;
  // An emergency change lets the old one fall; so does an empty one with no room.
  if (t.emergency || !stow(world, p, old)) dropAt(world, old, p.x + Math.cos(p.face) * 0.3, p.y + Math.sin(p.face) * 0.3);
}

function magIn(world, p, gun, t) {
  const { next } = t;
  if (!has(p, next)) return;
  if (!t.out) magOut(world, p, gun, t);
  const feel = magFeel(count(next), spec(next).rounds);
  put(next, { at: 'mag', in: gun });
  world.sound(p, 'handled', 1.2, { what: 'magIn' });
  close(world, p, gun);
  world.emit({ kind: 'checked', person: p.id, gun: gun.id, countable: false, hasFeed: true, feel, chamber: chamberless(spec(gun).action) ? null : !!gun.chamber, belt: spec(gun).action === 'belt', reload: true });
}

/** Brings the first round of a fresh feed up. */
function close(world, p, gun) {
  if (gun.chamber || chamberless(spec(gun).action)) return;
  chamber(gun);
  gun.cocked = true;
  world.sound(p, 'handled', 1.3, { what: 'bolt' });
}

function shellIn(world, p, gun, t) {
  const d = spec(gun);
  const loose = looseFor(world, p, d.cartridge);
  if (!loose || count(gun) >= d.holds) return;
  addRound(gun, loose.def);
  if (--loose.n <= 0) world.items.drop(loose);
  world.sound(p, 'handled', 1.2, { what: 'roundIn' });
  close(world, p, gun);
  if (count(gun) < d.holds && looseFor(world, p, d.cartridge)) p.task = { ...t, t: 0 };
  else if (d.action === 'break' || d.action === 'revolver') world.sound(p, 'handled', 1.2, { what: 'magIn' });
}

/** Puts what is held back where it goes: a sling, a pocket, or the floor. */
function putAway(world, p) {
  const item = p.hands;
  if (!item) return;
  const n = ['gun', 'melee'].includes(spec(item).kind) ? sling(p, spec(item)) : undefined;
  if (n !== undefined) put(item, { at: 'sling', in: p, n });
  else if (!stow(world, p, item)) dropAt(world, item, p.x + Math.cos(p.face) * 0.3, p.y + Math.sin(p.face) * 0.3);
}

function draw(world, p, n) {
  const next = p.slots[n];
  if (!next) return;
  // Out first: what is held may take the sling it leaves.
  put(next, null);
  putAway(world, p);
  hold(world, p, next);
  p.lastGun = next;
  world.sound(p, 'cloth', 1);
}

/** After a throw, or letting go of something, the gun last held comes back to hand. */
export function rearm(world, p) {
  const n = p.slots.findIndex((i) => i && i === p.lastGun);
  const k = n >= 0 ? n : p.slots.findIndex(Boolean);
  if (k >= 0) p.task = { kind: 'draw', n: k, t: 0, time: 0.5 };
}

/** The first person in front of another, within reach and `cos` of straight ahead. */
function before(world, p, reach, cos) {
  const c = Math.cos(p.face), s = Math.sin(p.face);
  return world.people.find((o) => {
    const d = apart(o, p);
    return o !== p && o.state !== 'dead' && d <= reach && ((o.x - p.x) * c + (o.y - p.y) * s) / Math.max(0.01, d) >= cos;
  });
}

/** Lands a blow of the body on someone: it hurts, shoves and staggers. */
function land(world, p, o, hit, { shove, stagger, z, db }) {
  const dx = Math.cos(p.face), dy = Math.sin(p.face);
  hurt(world, o, { flat: true, x: o.x, y: o.y, z, dx, dy, by: p.id, ...hit });
  o.stagger = Math.max(o.stagger, stagger);
  o.shoveX += dx * shove; o.shoveY += dy * shove;
  world.emit({ kind: 'kick', x: o.x, y: o.y, z, by: p.id, on: o.id, db });
}

/** Sets the arms going: a blow with what is held, or a push. What is heavy is slow and tires, and so is who is tired. */
function arc(world, p, d, pushes) {
  const kg = pushes ? 1 : d?.kg ?? 0;
  p.task = null;
  p.pushes = pushes;
  p.swings = p.melee = (pushes ? PUSHES : p.undead ? CLAWS : d?.seconds ?? (d ? BUTTS : PUNCHES)) * (1 + 0.45 * (1 - p.stamina)) * slowness(p);
  p.meleeHit = false;
  p.stamina = Math.max(0, p.stamina - Math.min(0.2, 0.022 + 0.034 * kg));
  world.sound(p, 'whoosh', 1.2);
}

/** Whoever is in front within reach, the nearest first. */
function ahead(world, p, reach, cos, most) {
  const c = Math.cos(p.face), s = Math.sin(p.face);
  return world.people.filter((o) => {
    const d = apart(o, p);
    return o !== p && o.state !== 'dead' && d <= reach && (!p.undead || o.team !== p.team) && ((o.x - p.x) * c + (o.y - p.y) * s) / Math.max(0.01, d) >= cos
      && world.clearLine(p.x, p.y, 1.2, o.x, o.y, Math.min(1.2, o.z + eyeHeight(o)));
  }).sort((a, b) => apart(a, p) - apart(b, p)).slice(0, most);
}

/** Both hands against a chest: it hurts nobody, and gives room. */
function pushed(world, p) {
  p.meleeHit = true;
  const dx = Math.cos(p.face), dy = Math.sin(p.face), strong = 1 - 0.6 * arms(p);
  for (const o of ahead(world, p, 1.05, 0.45, 2)) {
    o.shoveX += dx * 4.6 * strong; o.shoveY += dy * 4.6 * strong;
    o.stagger = Math.max(o.stagger, 0.85);
    // The dead have poor balance.
    if (world.rng.chance((o.undead ? 0.4 : 0.18) * strong)) topple(o, o.undead ? 2.2 : 1.1, 1.6);
    world.emit({ kind: 'kick', x: o.x, y: o.y, z: 1.2, by: p.id, on: o.id, db: 60 });
  }
}

/** How high a kick may land (m), as first tried: under a desk's top, or past a hole, there may be more to meet. */
const KICKS = [0.55, 0.95, 0.72, 0.4, 0.85, 0.25];

function kicking(world, p, dt) {
  p.kick = Math.max(0, p.kick - dt);
  if (p.kickHit || p.kick > 0.8 * 0.55) return;
  p.kickHit = true;
  const c = Math.cos(p.face), s = Math.sin(p.face);
  let z = p.z + KICKS[0], still = null;
  const reach = 0.95, o = before(world, p, reach + 0.25, 0.6);
  if (o) {
    o.recoil.vy += world.rng.range(-4, 4);
    // One who is on the ground gets the boot.
    if (o.state === 'down' || o.toppled > 0 || o.crouch > 1.2) return land(world, p, o, { damage: 34, part: 'head', cause: 'a boot', bleed: 0.2 }, { shove: 0.5, stagger: 0.7, z: 0.2, db: 70 });
    if (world.rng.chance(o.undead ? 0.45 : 0.25)) topple(o, o.undead ? 2.2 : 1, 1.6);
    return land(world, p, o, { damage: 8, part: 'pelvis', cause: 'a kick', bleed: 0, stopped: true }, { shove: 4, stagger: 0.6, z, db: 74 });
  }
  // A foot is wider than the hole it made last time.
  const leaf = nearestDoor(world, p.x, p.y, z, c, s, 0, reach, true);
  for (const high of leaf ? KICKS.slice(0, 2) : KICKS) {
    still = world.vox.hit(p.x, p.y, p.z + high, c, s, 0, leaf ? leaf.t : reach);
    if (!still) continue;
    z = p.z + high;
    break;
  }
  if (still) {
    const x = p.x + c * (still.t + 0.02), y = p.y + s * (still.t + 0.02);
    world.emit({ kind: 'kick', x, y, z, by: p.id, m: still.m, db: 100 });
    strike(world, x, y, z, 294, [c * 3, s * 3, 0], 0.2);
    boot(world, thingAt(world, x, y), c, s);
  } else if (leaf) {
    const d = leaf.door;
    swing(world, d, -sideOf(d, p) * (d.kind === 'heavy' ? 3.4 : 6), p.id);
    // A leaf that cannot swing takes all of the kick, and passes it on to what holds it.
    if (d.kind !== 'heavy') hitDoor(world, d, leaf.i, leaf.k, d.held ? 800 : 200, p.id);
    if (d.held && d.behind !== null) boot(world, thingById(world, d.behind), c, s);
    world.emit({ kind: 'kick', x: d.x, y: d.y, z, by: p.id, m: d.m, db: 105 });
    // Whoever stands behind the leaf is caught by it.
    for (const o of world.people) if (o !== p && o.state === 'up' && Math.hypot(o.x - p.x - c * 1.3, o.y - p.y - s * 1.3) < 0.8) o.stagger = 0.7;
  }
}

/** What the dead do with hands and teeth: it tears, and it holds one up. */
function claw(world, p, o) {
  // They are clumsy.
  if (world.rng.chance(0.35)) return;
  const bite = world.rng.chance(0.2), part = world.rng.weighted([['torso', 4], ['upperArmL', 2], ['upperArmR', 2], ['forearmL', 2], ['forearmR', 2], ['thighL', 1], ['head', 0.5]]);
  land(world, p, o, { damage: world.rng.range(4, 9) * (bite ? 1.5 : 1), part, cause: bite ? 'teeth' : 'claws', bleed: bite ? 1.2 : 0.5 }, { shove: 0.5, stagger: 0.3, z: 1.2, db: 70 });
}

/** How each edge does its work: how it bleeds, how long it checks them, how far it drives them, how far it is heard. */
const EDGES = {
  blunt: { bleed: 0.15, stagger: 0.5, shove: 2.4, db: 74 }, cut: { bleed: 1, stagger: 0.38, shove: 1.2, db: 66 }, stab: { bleed: 1.4, stagger: 0.24, shove: 0.5, db: 56 },
};
/** How often a blow finds the head, and how much worse one is from behind. */
const FINDS_HEAD = 0.38, BEHIND = 1.7;

/** A blow of a person's lands on someone, the `n`-th it goes through. */
function strikes(world, p, o, d, n) {
  const e = EDGES[d?.edge ?? 'blunt'], heft = Math.sqrt(d?.kg ?? 0.5), behind = Math.cos(o.face - p.face) > 0.35 && !(o.mind?.foe?.seen);
  // Fists, or a gun swung by its butt.
  const blow = (d?.blow ?? (d ? 18 + 8 * heft : 9)) * (behind ? BEHIND : 1) * 0.75 ** n * (1 - 0.5 * arms(p)) * world.rng.range(0.85, 1.15);
  const part = behind || world.rng.chance(FINDS_HEAD) ? 'head' : 'torso';
  if (e === EDGES.blunt && d && world.rng.chance(Math.min(0.5, 0.13 * d.kg))) topple(o, 1.2, 1.6);
  land(world, p, o, { damage: blow, part, cause: d ? d.name : 'fists', bleed: d ? e.bleed : 0.05 }, { shove: e.shove * Math.min(1.5, heft), stagger: e.stagger * Math.min(1.5, d ? heft + 0.3 : 0.6), z: 1.2, db: d ? e.db : 62 });
}

function swung(world, p) {
  p.meleeHit = true;
  const item = p.hands, d = item && spec(item);
  const kg = d ? (p.held?.kg ?? d.kg) : 0.6;
  const heft = Math.min(1.4, Math.sqrt(kg));
  const reach = 1.05 + Math.min(0.45, d?.length ?? 0.1);
  const c = Math.cos(p.face), s = Math.sin(p.face);
  const met = ahead(world, p, reach, 0.5, p.undead ? 1 : d?.sweeps ?? 1);
  if (met.length > 0) return met.forEach((o, n) => (p.undead ? claw(world, p, o) : strikes(world, p, o, d, n)));
  const leaf = nearestDoor(world, p.x, p.y, 1.2, c, s, 0, reach);
  if (leaf) return hitDoor(world, leaf.door, leaf.i, leaf.k, 40 * heft, p.id);
  const h = world.vox.hit(p.x, p.y, p.z + 1.2, c, s, 0, reach);
  if (h) {
    strike(world, p.x + c * (h.t + 0.01), p.y + s * (h.t + 0.01), 1.2, 60 * heft, [-c, -s, 0], 0.15);
    world.emit({ kind: 'struck', x: p.x + c * h.t, y: p.y + s * h.t, z: 1.2, m: h.m, energy: 60, nx: h.nx, ny: h.ny, nz: h.nz, by: p.id });
  }
}
