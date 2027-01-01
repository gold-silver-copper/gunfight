// People: moved on their feet by the walking grid, hurt by zone, and posed as
// fifteen capsules (`pose.js`). The player and the bots share all of it.

import { clamp, lerp, smooth, toward, turn } from '../core/math.js';
import { LOW, RADIUS, SHUT } from './nav.js';
import { slideDoors } from './doors.js';
import { STEP_DB } from './materials.js';
import { jolt, pose } from './pose.js';
import { heave, legs, live, strive, swiftness } from './body.js';
import { bring, haul } from './grip.js';

export const PARTS = [
  'head', 'torso', 'pelvis', 'upperArmL', 'forearmL', 'handL', 'upperArmR', 'forearmR', 'handR',
  'thighL', 'shinL', 'footL', 'thighR', 'shinR', 'footR',
];
/** A little generous about the trunk: what looks like a hit is one. */
export const RADII = [0.13, 0.2, 0.175, 0.06, 0.05, 0.05, 0.06, 0.046, 0.046, 0.08, 0.06, 0.05, 0.08, 0.06, 0.05];

export const ZONES = {
  head: { damage: 2.5, bleed: 0.02 }, torso: { damage: 1, bleed: 0.015 }, pelvis: { damage: 0.9, bleed: 0.015 },
  arm: { damage: 0.5, bleed: 0.01 }, hand: { damage: 0.35, bleed: 0.008 },
  leg: { damage: 0.6, bleed: 0.012 }, foot: { damage: 0.35, bleed: 0.008 },
};
export const ZONE_OF = [
  'head', 'torso', 'pelvis', 'arm', 'arm', 'hand', 'arm', 'arm', 'hand', 'leg', 'leg', 'foot', 'leg', 'leg', 'foot',
];

export const PACE = { creep: 1.3, walk: 3, run: 6 };
/** How fast the legs gather speed, with nothing carried, and shed it (m/s2). */
const GATHERS = 24, SHEDS = 34;
/** A vault asked for this long (s) before what is to be vaulted is reached still comes. */
const EAGER = 0.25;
export const DOWN_HP = 20;
/** How far down flat on the ground is, a knee being 1. */
const FLAT = 1.6;
/** Whether someone is as good as flat, by choice or not. */
export const flat = (p) => p.crouch > 1.3;

export function makePerson(world, { team, x, y, face = 0, name = '', look = {} }) {
  const p = {
    id: world.nextId++, team, name, look, x, y, z: 0, vx: 0, vy: 0, face, aimX: x + Math.cos(face), aimY: y + Math.sin(face), aimZ: null,
    speed: 0, stride: 0, phase: 0, step: 0, crouch: 0, stance: 'stand', lean: 0, state: 'up', hp: 100,
    // As `fresh` in body.js, by name: a spread here would make everyone slow to read.
    suppressed: 0, stamina: 1, shock: 0, tired: 0,
    wounds: [], limbs: { armL: 0, armR: 0, legL: 0, legR: 0, lung: 0 }, deaf: 0, flinch: 0, rock: { x: 0, y: 0, vx: 0, vy: 0 }, stoop: 0, settled: 0,
    shoveX: 0, shoveY: 0, stagger: 0, kick: 0, kickHit: false, melee: 0, swings: 0.45, pushes: false, vault: null, aimP: 0, recoil: { p: 0, y: 0, vp: 0, vy: 0, back: 0 },
    swayT: 0, ready: 1, reachIn: 0, intent: idle(), hands: null, slots: [null, null, null], quick: [null, null, null, null, null, null, null],
    worn: {}, held: null, torch: false, load: 0, parts: PARTS.map(() => ({ a: [0, 0, 0], b: [0, 0, 0], r: 0 })), hold: null, task: null,
    ragdoll: null, killedBy: null, grip: null, surrendered: false, firedAt: -99, vis: 0,
  };
  p.z = world.nav.levelAt(x, y);
  pose(world, p);
  return p;
}

export const idle = () => ({
  walkX: 0, walkY: 0, aimX: 0, aimY: 0, aimZ: null, pace: 'walk', stance: 'stand', trigger: false, lean: 0, vault: false,
  useHeld: false, act: null,
});

/** Takes someone's feet from under them for some seconds: 1 brings them to a knee, 1.6 to the ground. They get up by themselves. */
export function topple(p, seconds, low) {
  if (p.state !== 'up') return;
  p.sinks = Math.max(p.toppled > 0 ? p.sinks : 0, low);
  // Halfway over something they land first.
  p.toppled = Math.max(p.toppled ?? 0, seconds);
}

/** The fastest this person can go at a pace (m/s). */
export function topSpeed(p, pace) {
  if (p.state === 'down') return 0.45;
  let s = PACE[pace] ?? PACE.walk;
  if (pace === 'run' && (p.grip || p.stamina <= 0 || legs(p) < 0.55)) s = PACE.walk;
  s *= swiftness(p);
  if (p.grip) s *= heave(p, p.grip.kg);
  if (p.crouch > 0.3) s *= lerp(1, 0.5, p.crouch);
  if (p.flinch > 0) s *= 0.5;
  if (p.kick > 0) s *= 0.2;
  if (p.toppled > 0) s *= 0.15;
  if (p.stagger > 0) s *= 0.35;
  if (p.task && p.task.slow) s *= p.task.slow;
  return s;
}

/** One step of a person's legs. */
export function walk(world, p, dt) {
  if (p.state === 'dead') return;
  const i = p.intent;
  p.aimX = i.aimX;
  p.aimY = i.aimY;
  p.aimZ = i.aimZ;
  const down = p.state === 'down', lies = down || i.stance === 'prone', running = i.pace === 'run' && !lies && !p.grip;
  const goes = i.walkX !== 0 || i.walkY !== 0;
  live(p, dt, p.grip ? (goes ? strive(p.grip.kg) : 0) : running && goes && Math.hypot(p.vx, p.vy) > PACE.walk * swiftness(p) + 0.1 ? 1 : 0);
  if (p.vault) return vaulting(world, p, dt);

  p.stance = i.stance;
  // To the ground and up from it goes by way of the knees, and takes longer.
  const falls = p.toppled > 0;
  if (falls) p.toppled -= dt;
  p.crouch = toward(p.crouch, down ? FLAT : Math.max(falls ? p.sinks : 0, { crouch: 1, prone: FLAT }[i.stance] ?? 0), dt * (falls ? 6 : down ? 2.4 : p.crouch > 1 ? 1.2 : 4.5));
  // With hands on a thing they face it, wherever they look.
  const want = p.grip?.yaw ?? Math.atan2(p.aimY - p.y, p.aimX - p.x);
  // A heavy load and long guns turn slower.
  const rate = (lies ? 2.2 : 11 - p.load * 0.07) * (p.stagger > 0 ? 0.35 : 1);
  p.face += clamp(turn(p.face, want), -rate * dt, rate * dt);

  let top = topSpeed(p, i.pace);
  const len = Math.min(1, Math.hypot(i.walkX, i.walkY));
  // A crawl goes in pulls: reach, drag, rest.
  if (lies) top *= 0.35 + 0.95 * Math.max(0, Math.sin(p.stride * 2.4 + world.time * 3.2));
  const gx = len > 0 ? (i.walkX / Math.max(1e-6, Math.hypot(i.walkX, i.walkY))) * top * len : 0;
  const gy = len > 0 ? (i.walkY / Math.max(1e-6, Math.hypot(i.walkX, i.walkY))) * top * len : 0;
  // Weight is slow to get going; anyone can stop.
  const acc = Math.hypot(gx, gy) > Math.hypot(p.vx, p.vy) ? GATHERS / (1 + p.load / 50) : SHEDS;
  const dvx = gx - p.vx, dvy = gy - p.vy, dv = Math.hypot(dvx, dvy);
  const k = dv > 0 ? Math.min(1, (acc * dt) / dv) : 0;
  p.vx += dvx * k;
  p.vy += dvy * k;

  // A lean is held only as far as the shoulder has room.
  const leanTo = lies || running ? 0 : clamp(i.lean, -1, 1);
  const s = Math.sin(p.face), c = Math.cos(p.face);
  const room = world.vox.see(p.x, p.y, p.z + eyeHeight(p), s * leanTo, -c * leanTo, 0, 0.6) / 0.6;
  p.lean = toward(p.lean, leanTo === 0 ? 0 : leanTo * clamp(room - 0.2, 0, 1), dt * 5);

  const ox = p.x, oy = p.y;
  if (i.vault) p.leaps = world.time;
  if (world.time - p.leaps < EAGER && !lies && !falls && !p.grip) startVault(world, p);
  if (p.vault) return void (p.leaps = -EAGER);
  if (p.grip?.thing !== undefined) bring(world, p, dt);
  else move(world, p, (p.vx + p.shoveX) * dt, (p.vy + p.shoveY) * dt);
  p.shoveX *= Math.exp(-6 * dt);
  p.shoveY *= Math.exp(-6 * dt);
  const went = Math.hypot(p.x - ox, p.y - oy);
  p.speed = went / dt;
  if (went < 1e-5) { p.vx *= 0.5; p.vy *= 0.5; }
  footfalls(world, p, went, down);
  if (p.grip) haul(world, p);
  p.z += (world.nav.levelAt(p.x, p.y) - p.z) * Math.min(1, dt * 12);
}

/** Moves a body on its feet, or one that is towed, round what is in its way. */
export function move(world, p, dx, dy) {
  // In halves of a body's half width, so nothing thin is stepped through.
  const n = Math.max(1, Math.ceil(Math.hypot(dx, dy) / 0.06));
  for (let k = 0; k < n; k++) {
    let [x, y, fits] = world.nav.slide(p.x + dx / n, p.y + dy / n, RADIUS * 0.92);
    // Nobody goes in where they are too wide for. One who is in such a place already may move.
    if (!fits && world.nav.slide(p.x, p.y, RADIUS * 0.92)[2]) return;
    [x, y] = slideDoors(world, x, y, RADIUS, p);
    for (const o of world.people) {
      if (o === p || o.state !== 'up') continue;
      const ex = x - o.x, ey = y - o.y;
      if (ex > 0.42 || ex < -0.42 || ey > 0.42 || ey < -0.42) continue;
      const d = Math.hypot(ex, ey);
      if (d < 0.42 && d > 1e-4) {
        x += (ex / d) * (0.42 - d) * 0.5;
        y += (ey / d) * (0.42 - d) * 0.5;
      }
    }
    // Refuse a place that the pushes left inside matter.
    if (world.nav.fineAt(x, y) >= LOW && world.nav.fineAt(p.x, p.y) < LOW) return;
    p.x = x;
    p.y = y;
  }
}

function footfalls(world, p, went, down) {
  const long = down ? 0.55 : p.speed > 4 ? 1.25 : p.speed > 1.6 ? 0.8 : 0.55;
  p.stride += went;
  // The legs' own clock: its rate changes with the pace, its place never jumps.
  p.phase += (went / long) * Math.PI;
  if (Math.floor(p.stride / long) === p.step) return;
  p.step = Math.floor(p.stride / long);
  if (went < 1e-4) return;
  const ground = world.groundAt(p.x, p.y);
  const speed = Math.max(0.4, p.speed);
  let db = 45 + 20 * Math.log10(speed / 1.4) + STEP_DB[ground] - p.crouch * 5;
  if (world.glassAt(p.x, p.y)) db += 9;
  world.emit({ kind: 'step', x: p.x, y: p.y, z: p.z, by: p.id, db, ground, glass: world.glassAt(p.x, p.y), side: p.step & 1 });
}

function startVault(world, p) {
  const l = Math.hypot(p.vx, p.vy);
  const dx = l > 0.2 ? p.vx / l : Math.cos(p.face), dy = l > 0.2 ? p.vy / l : Math.sin(p.face);
  if (legs(p) < 0.35) return;
  let low = -1;
  for (let d = 0.15; d < 0.75; d += 0.05) {
    const f = world.nav.fineAt(p.x + dx * d, p.y + dy * d);
    if (f === SHUT) return;
    if (f === LOW) { low = d; break; }
  }
  if (low < 0) return;
  for (let d = low; d < low + 1.7; d += 0.06) {
    const x = p.x + dx * d, y = p.y + dy * d;
    if (world.nav.fineAt(x, y) === SHUT) return;
    if (world.nav.wayAt(x, y) === 0) {
      // Not through a shut door.
      if (world.doorBetween(p.x, p.y, x, y)) return;
      p.vault = { ax: p.x, ay: p.y, bx: x, by: y, t: 0, time: 0.45 + 0.25 * (d + p.load / 40) };
      world.emit({ kind: 'vault', x: p.x, y: p.y, z: 0.8, by: p.id, db: 58 });
      return;
    }
  }
}

function vaulting(world, p, dt) {
  const v = p.vault;
  v.t += dt / v.time;
  const t = smooth(v.t);
  p.x = lerp(v.ax, v.bx, t);
  p.y = lerp(v.ay, v.by, t);
  p.speed = Math.hypot(v.bx - v.ax, v.by - v.ay) / v.time;
  p.z = world.nav.levelAt(p.x, p.y) + Math.sin(Math.PI * clamp(v.t, 0, 1)) * 0.55;
  if (v.t >= 1) {
    p.vault = null;
    world.emit({ kind: 'step', x: p.x, y: p.y, z: 0, by: p.id, db: 60, ground: world.groundAt(p.x, p.y), side: 0 });
  }
}

export const eyeHeight = (p) => (p.state === 'dead' ? 0.15 : Math.max(0.32, lerp(1.63, 1.2, Math.min(1, p.crouch)) - Math.max(0, p.crouch - 1) * 1.35));
/** Where the muzzle's line starts, over the ground. */
export const gunHeight = (p) => Math.max(0.22, lerp(1.38, 1.0, Math.min(1, p.crouch)) - Math.max(0, p.crouch - 1) * 1.2);

/** The point the eyes look from, a lean counted. */
export function eye(p) {
  const off = p.lean * 0.42;
  return [p.x + Math.sin(p.face) * off, p.y - Math.cos(p.face) * off, p.z + eyeHeight(p)];
}

/** Knocks a body off its balance the way a blow of `damage` was going. */
export function rock(p, dx, dy, damage) {
  const b = p.rock, v = 1.5 + damage / 12;
  jolt(p, dx, dy, Math.min(6, v));
  b.vx += dx * v;
  b.vy += dy * v;
  // Nine pellets at once are one hard knock, not nine.
  const k = Math.min(1, 5.5 / Math.max(1e-6, Math.hypot(b.vx, b.vy)));
  b.vx *= k;
  b.vy *= k;
}

/** How far a long burst has got ahead of the hands, 0 to 1. Three rounds are kept in hand. */
export const outrun = (p) => clamp(((p.burst ?? 0) - 3) / 6, 0, 1);

/** Settles what a hit, a shot or a blow set going. */
export function settleBody(world, p, dt) {
  p.flinch = Math.max(0, p.flinch - dt);
  p.stagger = Math.max(0, p.stagger - dt);
  p.melee = Math.max(0, p.melee - dt);
  p.deaf = Math.max(0, p.deaf - dt / 6);
  // Knocked off its balance and back again, in about a third of a second.
  const b = p.rock;
  b.vx += (-256 * b.x - 17.6 * b.vx) * dt;
  b.vy += (-256 * b.y - 17.6 * b.vy) * dt;
  b.x += b.vx * dt;
  b.y += b.vy * dt;
  // Leaning into a run, and the gun coming onto the aim, are eased into.
  p.stoop = toward(p.stoop, clamp((p.speed - 3) / 2, 0, 1), dt * 5);
  const toAim = turn(p.face, Math.atan2(p.aimY - p.y, p.aimX - p.x));
  p.settled = toward(p.settled, Math.abs(toAim) < 0.3 && Math.hypot(p.aimX - p.x, p.aimY - p.y) > 0.8 ? toAim : 0, dt * 6);
  const r = p.recoil;
  const weak = (1 - 0.5 * Math.max(p.limbs.armL, p.limbs.armR)) * (1 - 0.4 * outrun(p));
  const k = 720 * weak * weak, d = 2 * 0.8 * Math.sqrt(720) * weak;
  r.vp += (-k * r.p - d * r.vp) * dt;
  r.vy += (-k * r.y - d * r.vy) * dt;
  r.p += r.vp * dt;
  r.y += r.vy * dt;
  r.back *= Math.exp(-10 * dt);
  p.swayT += dt * 1.3 * (1 + p.speed * 0.5);
}
