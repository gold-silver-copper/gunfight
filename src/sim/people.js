// People: fifteen capsules posed by what the person is doing, moved on their
// feet by the walking grid, hurt by zone. The player and the bots share all
// of it.

import { clamp, lerp, smooth, toward, turn } from '../core/math.js';
import { LOW, RADIUS, SHUT } from './nav.js';
import { slideDoors } from './doors.js';
import { STEP_DB } from './materials.js';

export const PARTS = [
  'head', 'torso', 'pelvis', 'upperArmL', 'forearmL', 'handL', 'upperArmR', 'forearmR', 'handR',
  'thighL', 'shinL', 'footL', 'thighR', 'shinR', 'footR',
];
/** A little generous about the trunk: what looks like a hit is one. */
const RADII = [0.13, 0.2, 0.175, 0.06, 0.05, 0.05, 0.06, 0.046, 0.046, 0.08, 0.06, 0.05, 0.08, 0.06, 0.05];

export const ZONES = {
  head: { damage: 2.5, bleed: 0.02 }, torso: { damage: 1, bleed: 0.015 }, pelvis: { damage: 0.9, bleed: 0.015 },
  arm: { damage: 0.5, bleed: 0.01 }, hand: { damage: 0.35, bleed: 0.008 },
  leg: { damage: 0.6, bleed: 0.012 }, foot: { damage: 0.35, bleed: 0.008 },
};
export const ZONE_OF = [
  'head', 'torso', 'pelvis', 'arm', 'arm', 'hand', 'arm', 'arm', 'hand', 'leg', 'leg', 'foot', 'leg', 'leg', 'foot',
];

export const PACE = { creep: 1.3, walk: 3, run: 6 };
const SPRINT_S = 12, WIND_S = 20;
export const DOWN_HP = 20;

export function makePerson(world, { team, x, y, face = 0, name = '', look = {} }) {
  const p = {
    id: world.nextId++, team, name, look, x, y, z: 0, vx: 0, vy: 0, face, aimX: x + Math.cos(face), aimY: y + Math.sin(face), aimZ: null,
    speed: 0, stride: 0, phase: 0, step: 0, crouch: 0, stance: 'stand', lean: 0, stamina: 1, state: 'up', hp: 100, blood: 1, shock: 0,
    wounds: [], limbs: { armL: 0, armR: 0, legL: 0, legR: 0, lung: 0 }, suppressed: 0, deaf: 0, flinch: 0, rock: { x: 0, y: 0, vx: 0, vy: 0 }, stoop: 0, settled: 0,
    shoveX: 0, shoveY: 0, stagger: 0, kick: 0, kickHit: false, melee: 0, vault: null, aimP: 0, recoil: { p: 0, y: 0, vp: 0, vy: 0, back: 0 },
    sway: [0, 0], swayT: 0, ready: 1, reachIn: 0, intent: idle(), hands: null, slots: [null, null, null], quick: [null, null, null, null, null, null, null],
    worn: {}, held: null, torch: false, load: 0, parts: PARTS.map(() => ({ a: [0, 0, 0], b: [0, 0, 0], r: 0 })), hold: null, task: null,
    ragdoll: null, killedBy: null, surrendered: false, seenAt: -99, vis: 0,
  };
  p.z = world.nav.levelAt(x, y);
  pose(world, p);
  return p;
}

export const idle = () => ({
  walkX: 0, walkY: 0, aimX: 0, aimY: 0, aimZ: null, pace: 'walk', stance: 'stand', trigger: false, lean: 0, vault: false,
  useHeld: false, act: null,
});

/** How much of a leg's, an arm's or the lungs' use is left, 0 to 1. */
export const use = (p, limb) => 1 - clamp(p.limbs[limb], 0, 1);

/** The fastest this person can go at a pace (m/s), wounds and load counted. */
export function topSpeed(p, pace) {
  if (p.state === 'down') return 0.45;
  let s = PACE[pace] ?? PACE.walk;
  const legs = Math.min(use(p, 'legL'), use(p, 'legR'));
  if (pace === 'run' && (p.stamina <= 0 || legs < 0.55)) s = PACE.walk;
  s *= lerp(0.45, 1, legs);
  s *= clamp(1.08 - p.load / 90, 0.45, 1);
  if (p.crouch > 0.3) s *= lerp(1, 0.5, p.crouch);
  if (p.flinch > 0) s *= 0.5;
  if (p.kick > 0) s *= 0.2;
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
  const down = p.state === 'down';
  if (p.vault) return vaulting(world, p, dt);

  p.stance = i.stance;
  p.crouch = toward(p.crouch, down ? 1.6 : i.stance === 'crouch' ? 1 : 0, dt * 4.5);
  const want = Math.atan2(p.aimY - p.y, p.aimX - p.x);
  // A heavy load and long guns turn slower.
  const rate = (down ? 2.2 : 11 - p.load * 0.07) * (p.stagger > 0 ? 0.35 : 1);
  p.face += clamp(turn(p.face, want), -rate * dt, rate * dt);

  const running = i.pace === 'run' && !down;
  let top = topSpeed(p, i.pace);
  const len = Math.min(1, Math.hypot(i.walkX, i.walkY));
  // A crawl goes in pulls: reach, drag, rest.
  if (down) top *= 0.35 + 0.95 * Math.max(0, Math.sin(p.stride * 2.4 + world.time * 3.2));
  const gx = len > 0 ? (i.walkX / Math.max(1e-6, Math.hypot(i.walkX, i.walkY))) * top * len : 0;
  const gy = len > 0 ? (i.walkY / Math.max(1e-6, Math.hypot(i.walkX, i.walkY))) * top * len : 0;
  const acc = PACE.run / 0.16;
  const dvx = gx - p.vx, dvy = gy - p.vy, dv = Math.hypot(dvx, dvy);
  const k = dv > 0 ? Math.min(1, (acc * dt) / dv) : 0;
  p.vx += dvx * k;
  p.vy += dvy * k;

  if (running && len > 0 && Math.hypot(p.vx, p.vy) > PACE.walk) p.stamina = Math.max(0, p.stamina - dt / (SPRINT_S * lerp(0.35, 1, use(p, 'lung'))));
  else p.stamina = Math.min(lerp(0.3, 1, use(p, 'lung')), p.stamina + dt / WIND_S);

  // A lean is held only as far as the shoulder has room.
  const leanTo = down || running ? 0 : clamp(i.lean, -1, 1);
  const s = Math.sin(p.face), c = Math.cos(p.face);
  const room = world.vox.see(p.x, p.y, p.z + eyeHeight(p), s * leanTo, -c * leanTo, 0, 0.6) / 0.6;
  p.lean = toward(p.lean, leanTo === 0 ? 0 : leanTo * clamp(room - 0.2, 0, 1), dt * 5);

  const ox = p.x, oy = p.y;
  if (i.vault && !down) startVault(world, p);
  if (p.vault) return;
  move(world, p, (p.vx + p.shoveX) * dt, (p.vy + p.shoveY) * dt);
  p.shoveX *= Math.exp(-6 * dt);
  p.shoveY *= Math.exp(-6 * dt);
  const went = Math.hypot(p.x - ox, p.y - oy);
  p.speed = went / dt;
  if (went < 1e-5) { p.vx *= 0.5; p.vy *= 0.5; }
  footfalls(world, p, went, down);
  p.z += (world.nav.levelAt(p.x, p.y) - p.z) * Math.min(1, dt * 12);
}

function move(world, p, dx, dy) {
  // In halves of a body's half width, so nothing thin is stepped through.
  const n = Math.max(1, Math.ceil(Math.hypot(dx, dy) / 0.06));
  for (let k = 0; k < n; k++) {
    let x = p.x + dx / n, y = p.y + dy / n;
    [x, y] = world.nav.slide(x, y, RADIUS * 0.92);
    [x, y] = slideDoors(world, x, y, RADIUS, p);
    for (const o of world.people) {
      if (o === p || o.state !== 'up') continue;
      const ex = x - o.x, ey = y - o.y, d = Math.hypot(ex, ey);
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
  world.emit({ kind: 'step', x: p.x, y: p.y, z: p.z, by: p.id, db, ground, glass: world.glassAt(p.x, p.y), side: p.step & 1, crawl: down });
}

function startVault(world, p) {
  const l = Math.hypot(p.vx, p.vy);
  const dx = l > 0.2 ? p.vx / l : Math.cos(p.face), dy = l > 0.2 ? p.vy / l : Math.sin(p.face);
  if (Math.min(use(p, 'legL'), use(p, 'legR')) < 0.35) return;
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

const set = (part, a, b, r) => {
  part.a[0] = a[0]; part.a[1] = a[1]; part.a[2] = a[2];
  part.b[0] = b[0]; part.b[1] = b[1]; part.b[2] = b[2];
  part.r = r;
};

/** Two bones from s to e of lengths l1 and l2: where the joint goes. */
function bend(s, e, l1, l2, hint) {
  const dx = e[0] - s[0], dy = e[1] - s[1], dz = e[2] - s[2];
  const d = Math.max(1e-4, Math.hypot(dx, dy, dz));
  const far = l1 + l2 - 1e-3;
  const k = d > far ? far / d : 1;
  const end = [s[0] + dx * k, s[1] + dy * k, s[2] + dz * k];
  const dd = Math.min(d, far);
  const a = (l1 * l1 - l2 * l2 + dd * dd) / (2 * dd);
  const h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
  const ux = dx / d, uy = dy / d, uz = dz / d;
  const dot = hint[0] * ux + hint[1] * uy + hint[2] * uz;
  let hx = hint[0] - ux * dot, hy = hint[1] - uy * dot, hz = hint[2] - uz * dot;
  const hl = Math.hypot(hx, hy, hz) || 1;
  hx /= hl; hy /= hl; hz /= hl;
  return { joint: [s[0] + ux * a + hx * h, s[1] + uy * a + hy * h, s[2] + uz * a + hz * h], end };
}

/**
 * Places the fifteen capsules and the held thing for how the person stands.
 * The fallen dead are placed by their ragdoll instead.
 */
export function pose(world, p) {
  if (p.ragdoll) return;
  const c = Math.cos(p.face), s = Math.sin(p.face);
  const prone = clamp((p.crouch - 1) / 0.6, 0, 1);
  const low = Math.min(1, p.crouch);
  const swing = Math.sin(p.phase);
  const bob = Math.abs(swing) * 0.03 * Math.min(1, p.speed / 3);
  const back = p.recoil.back;
  // The body's own frame: f ahead, l to the left, z up. A blow rocks it from
  // the feet, which stay where they are planted, so the head goes furthest.
  const at = (f, l, z) => [p.x + p.rock.x * clamp(z / 1.6, 0, 1) + c * f - s * l, p.y + p.rock.y * clamp(z / 1.6, 0, 1) + s * f + c * l, Math.max(p.z + 0.05, p.z + z)];
  const lean = p.lean * 0.36;
  const hipZ = lerp(lerp(0.92, 0.58, low), 0.17, prone) - bob;
  const waist = lerp(0, -0.75, prone);
  const shZ = lerp(hipZ + lerp(0.52, 0.47, low), 0.26, prone);
  const forward = lerp(0.05 + 0.11 * p.stoop, 0.12, low) - back * 0.4;
  const sh = (side) => at(lerp(forward, 0.05, prone), side * 0.19 - lean, shZ);
  const hipL = at(waist, 0.1 - lean * 0.2, hipZ), hipR = at(waist, -0.1 - lean * 0.2, hipZ);
  const neck = at(lerp(forward, 0.1, prone), -lean, shZ + 0.02);
  const head = at(lerp(forward + 0.05, 0.3, prone), -lean * 1.15, lerp(shZ + 0.2, 0.34, prone));
  const pelvis = at(waist, -lean * 0.2, hipZ + 0.04);
  const parts = p.parts;
  set(parts[0], [head[0], head[1], head[2] - 0.02], [head[0], head[1], head[2] + 0.03], RADII[0]);
  set(parts[1], [lerp(pelvis[0], neck[0], 0.45), lerp(pelvis[1], neck[1], 0.45), lerp(pelvis[2], neck[2], 0.45)], [lerp(pelvis[0], neck[0], 0.8), lerp(pelvis[1], neck[1], 0.8), lerp(pelvis[2], neck[2], 0.8)], RADII[1]);
  set(parts[2], pelvis, [pelvis[0], pelvis[1], pelvis[2] + 0.02], RADII[2]);

  // Legs: each foot swings ahead of its hip along the way walked.
  const go = Math.hypot(p.vx, p.vy);
  const wx = go > 0.2 ? p.vx / go : c, wy = go > 0.2 ? p.vy / go : s;
  const reach = Math.min(0.42, p.speed * 0.11) * (1 - prone);
  for (let k = 0; k < 2; k++) {
    const side = k === 0 ? 1 : -1;
    const hip = k === 0 ? hipL : hipR;
    const ph = swing * side;
    let foot;
    if (prone > 0.01) foot = at(waist - lerp(0.05, 0.78, prone) + ph * 0.12, side * 0.13, 0.07);
    else {
      const base = at(low * 0.12 * side + 0.02, side * (0.11 + low * 0.05), 0.07);
      const lift = Math.max(0, Math.cos(p.phase) * side) * 0.09 * Math.min(1, p.speed / 2);
      foot = [base[0] + wx * reach * ph, base[1] + wy * reach * ph, base[2] + lift];
    }
    if (p.kick > 0 && k === 1) {
      const t = 1 - p.kick / 0.8;
      const out = t < 0.45 ? smooth(t / 0.45) : smooth((1 - t) / 0.55);
      foot = at(lerp(0.1, 0.9, out), -0.06, lerp(0.35, 0.6, out));
    }
    const leg = bend(hip, foot, 0.44, 0.45, [c, s, 0.2]);
    const o = 9 + k * 3;
    set(parts[o], hip, leg.joint, RADII[o]);
    set(parts[o + 1], leg.joint, leg.end, RADII[o + 1]);
    set(parts[o + 2], leg.end, [leg.end[0] + c * 0.15, leg.end[1] + s * 0.15, Math.max(p.z + 0.05, leg.end[2] - 0.02)], RADII[o + 2]);
  }

  // Arms: to the held thing's grip and support, or down at the sides.
  const h = p.held;
  let right, left;
  if (h) {
    const aim = p.aimP + p.recoil.p;
    const off = p.recoil.y;
    const draw = 1 - p.ready;
    const ga = p.face + p.settled + off - draw * 0.5 + (p.melee > 0 ? Math.sin((p.melee / 0.45) * Math.PI) * -1.1 : 0);
    const gc = Math.cos(ga), gs = Math.sin(ga);
    const gz = gunHeight(p) - draw * 0.16;
    const two = h.long;
    const px = lerp(forward, 0.1, prone) + (two ? 0.2 : 0.42) - back - draw * 0.16;
    const grip = at(px, -0.03 - lean, gz);
    const cp = Math.cos(aim), sp = Math.sin(aim);
    const dir = [gc * cp, gs * cp, sp];
    const ahead = (d, z = 0) => [grip[0] + dir[0] * d, grip[1] + dir[1] * d, grip[2] + dir[2] * d + z];
    right = grip;
    left = ahead(two ? h.support : 0.02, -0.04);
    if (!two) left = [left[0] - gs * 0.05, left[1] + gc * 0.05, left[2]];
    // The support hand leaves the gun for the belt while it works.
    if (p.reachIn > 0) {
      const belt = at(0.12, 0.2 - lean, shZ - 0.38);
      left = left.map((v2, i2) => lerp(v2, belt[i2], p.reachIn));
    }
    if (use(p, 'armL') < 0.2) left = at(0.02, 0.24, shZ - 0.5);
    p.hold = { at: grip, dir, muzzle: ahead(h.barrel), yaw: ga, pitch: aim };
  } else {
    p.hold = null;
    const push2 = p.melee > 0 ? Math.sin((p.melee / 0.45) * Math.PI) * 0.4 : 0;
    const up = p.surrendered ? 1 : 0;
    right = at(0.06 - swing * 0.18 * Math.min(1, p.speed / 2) + push2, -0.25, lerp(shZ - 0.54 + push2, shZ + 0.35, up));
    left = at(0.06 + swing * 0.18 * Math.min(1, p.speed / 2) + push2, 0.25, lerp(shZ - 0.54 + push2, shZ + 0.35, up));
    if (prone > 0.5) {
      right = at(0.42 + swing * 0.15, -0.2, 0.07);
      left = at(0.42 - swing * 0.15, 0.2, 0.07);
    }
  }
  for (let k = 0; k < 2; k++) {
    const side = k === 0 ? 1 : -1;
    const from = sh(side);
    const arm = bend(from, k === 0 ? left : right, 0.3, 0.28, [-s * side * 0.6, c * side * 0.6, -1]);
    const o = 3 + k * 3;
    set(parts[o], from, arm.joint, RADII[o]);
    set(parts[o + 1], arm.joint, arm.end, RADII[o + 1]);
    set(parts[o + 2], arm.end, arm.end, RADII[o + 2]);
  }
}

/** Knocks a body off its balance the way a blow of `damage` was going. */
export function rock(p, dx, dy, damage) {
  const b = p.rock, v = 1.5 + damage / 12;
  b.vx += dx * v;
  b.vy += dy * v;
  // Nine pellets at once are one hard knock, not nine.
  const k = Math.min(1, 5.5 / Math.max(1e-6, Math.hypot(b.vx, b.vy)));
  b.vx *= k;
  b.vy *= k;
}

/** Settles what a hit, a shot or a blow set going. */
export function settleBody(world, p, dt) {
  p.flinch = Math.max(0, p.flinch - dt);
  p.stagger = Math.max(0, p.stagger - dt);
  p.melee = Math.max(0, p.melee - dt);
  p.suppressed = Math.max(0, p.suppressed - dt * 0.45);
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
  const weak = 1 - 0.5 * Math.max(p.limbs.armL, p.limbs.armR);
  const k = 720 * weak * weak, d = 2 * 0.8 * Math.sqrt(720) * weak;
  r.vp += (-k * r.p - d * r.vp) * dt;
  r.vy += (-k * r.y - d * r.vy) * dt;
  r.p += r.vp * dt;
  r.y += r.vy * dt;
  r.back *= Math.exp(-14 * dt);
  p.swayT += dt * 1.3 * (1 + p.speed * 0.5);
}
