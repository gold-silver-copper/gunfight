// Thrown things in the air, what goes off, and smoke.

import { G, apart, clamp } from '../core/math.js';
import { spec } from '../data/catalogue.js';
import { dropAt, put } from './items.js';
import { blow } from './bodies.js';
import { burst, inReach, strike } from './matter.js';
import { MAT } from './materials.js';
import { along, nearestDoor, sideOf, swing, tear } from './doors.js';
import { armourMeets, hurt } from './health.js';
import { TERROR, frighten } from './body.js';
import { eyeHeight, topple } from './people.js';

const FASTEST = 17;
/** Bricks all blasts together strike in one step: what is further off goes a step or two later. */
const A_STEP = 75;

/** The launch that carries a throw from the hand to a point: { v, up }. */
export function lob(reach, low = false) {
  const up = low ? 0.35 : 0.61;
  return { v: Math.min(FASTEST, Math.sqrt((G * Math.max(1, reach)) / Math.sin(2 * up))), up };
}

/** Lets a grenade, live, or any other thing fly from a person's hand. */
export function release(world, p, item, { live, low = false }) {
  const d = spec(item);
  const reach = Math.hypot(p.aimX - p.x, p.aimY - p.y);
  const { v, up } = live ? lob(reach, low) : { v: clamp(reach / 0.55, 4, 12), up: 0.3 };
  const a = Math.atan2(p.aimY - p.y, p.aimX - p.x) + world.rng.normal() * 0.02;
  const z = p.z + (p.state === 'down' ? 0.4 : 1.55 - p.crouch * 0.4);
  put(item, null);
  world.thrown.push({
    id: world.nextId++, item, x: p.x + Math.cos(a) * 0.35, y: p.y + Math.sin(a) * 0.35, z,
    vx: Math.cos(a) * v * Math.cos(up) + p.vx * 0.4, vy: Math.sin(a) * v * Math.cos(up) + p.vy * 0.4, vz: v * Math.sin(up),
    fuse: live ? d.fuse : Infinity, by: p.id, live, spin: 0, struck: live, kg: d.kg,
  });
}

export function thrown(world, dt) {
  const kept = [];
  for (const t of world.thrown) {
    t.fuse -= dt;
    t.vz -= G * dt;
    const v = Math.hypot(t.vx, t.vy, t.vz);
    let hit = null;
    if (v > 0.02) {
      hit = world.vox.hit(t.x, t.y, t.z, t.vx / v, t.vy / v, t.vz / v, v * dt + 0.03);
      const leaf = !hit && nearestDoor(world, t.x, t.y, t.z, t.vx / v, t.vy / v, t.vz / v, v * dt + 0.03);
      if (leaf) hit = { t: leaf.t, nx: leaf.nx, ny: leaf.ny, nz: 0, m: leaf.m };
    }
    if (!t.struck) bump(world, t, v);
    if (hit) {
      const k = Math.max(0, hit.t - 0.03);
      t.x += (t.vx / v) * k; t.y += (t.vy / v) * k; t.z += (t.vz / v) * k;
      const n = t.vx * hit.nx + t.vy * hit.ny + t.vz * hit.nz;
      if (n < -1.2) world.emit({ kind: 'clink', x: t.x, y: t.y, z: t.z, m: hit.m, db: 62, by: t.by });
      const back = 1.32;
      t.vx = (t.vx - n * hit.nx * back) * 0.78;
      t.vy = (t.vy - n * hit.ny * back) * 0.78;
      t.vz = (t.vz - n * hit.nz * back) * 0.85;
    } else {
      t.x += t.vx * dt; t.y += t.vy * dt; t.z += t.vz * dt;
    }
    t.spin += v * dt * 4;
    if (t.fuse <= 0) {
      goOff(world, t);
      continue;
    }
    const still = Math.hypot(t.vx, t.vy, t.vz) < 0.35 && hit;
    if (!t.live && still) {
      dropAt(world, t.item, t.x, t.y);
      continue;
    }
    kept.push(t);
  }
  world.thrown = kept;
}

/** A tossed thing hitting someone. */
function bump(world, t, v) {
  if (v < 2.5) return;
  for (const p of world.people) {
    if (p.id === t.by || p.state === 'dead' || apart(p, t) > 0.42 || t.z > p.z + 1.9) continue;
    t.struck = true;
    const heft = Math.min(1.4, Math.sqrt(t.kg));
    hurt(world, p, { damage: 20 * (1 + 0.45 * heft) * 0.6, flat: true, part: 'torso', x: t.x, y: t.y, z: t.z, dx: t.vx / v, dy: t.vy / v, by: t.by, cause: spec(t.item).name, bleed: 0, stopped: true });
    p.stagger = Math.max(p.stagger, 0.45);
    t.vx *= -0.2; t.vy *= -0.2;
    return;
  }
}

function goOff(world, t) {
  const d = spec(t.item);
  world.items.drop(t.item);
  if (d.smoke) {
    world.smokes.push({ x: t.x, y: t.y, r: 3.6, born: world.time, life: d.smoke, seed: world.rng.next() });
    // Nobody's: it says that there is smoke, not where whoever threw it is.
    world.emit({ kind: 'smokePop', x: t.x, y: t.y, z: 0.2, db: 76 });
    return;
  }
  explode(world, { x: t.x, y: t.y, z: Math.max(0.08, t.z), charge: d.blast, fragments: d.fragments * 8, reach: d.reach, by: t.by, name: d.name });
}

/** One blast: fragments, shove, breached matter, torn leaves, dead lamps. */
export function explode(world, { x, y, z, charge, fragments = 0, reach = 12, by = null, name = 'a blast', heat = 0 }) {
  const size = Math.cbrt(charge / 0.25);
  world.emit({ kind: 'blast', x, y, z, by, size, db: 164.4 + 10 * Math.log10(charge * 900), fuel: heat > 0 });
  world.stain(x, y, 1.65 * size, 'soot');
  world.gust = { x, y, size, until: world.time + 0.3 };
  for (const p of world.pieces) blow(world, p);
  // Guns and kit on the floor are thrown about as well.
  for (const i of [...world.items.list.values()]) {
    if (i.place?.at !== 'floor') continue;
    const dx = i.place.x - x, dy = i.place.y - y, d = Math.max(0.3, Math.hypot(dx, dy)), v = 7 * size * (1 - d / (4 * size));
    if (v < 1) continue;
    const kg = spec(i).kg, k = v / (1 + kg / 6);
    world.thrown.push({ id: world.nextId++, item: i, x: i.place.x, y: i.place.y, z: 0.08, vx: (dx / d) * k, vy: (dy / d) * k, vz: k * 0.6, fuse: Infinity, by, live: false, spin: 0, struck: true, kg });
    put(i, null);
  }
  const side = world.person(by)?.team;
  for (const p of [...world.people]) {
    const dx = p.x - x, dy = p.y - y, d = Math.max(0.3, Math.hypot(dx, dy));
    const far = Math.max(reach, 6 * size);
    if (d > far) continue;
    // How much of the body the blast can see.
    let bare = 0;
    const tops = [0.25, 0.8, eyeHeight(p)];
    for (const h of tops) if (world.clearLine(x, y, z + 0.12, p.x, p.y, p.z + h)) bare++;
    bare /= tops.length;
    if (bare === 0) continue;
    const ux = dx / d, uy = dy / d;
    const shove = Math.max(0, 4.5 * size * (1 - d / (4.5 * size))) * bare;
    p.shoveX += ux * shove; p.shoveY += uy * shove;
    if (shove > 1) p.stagger = Math.max(p.stagger, 0.7);
    // Near enough, it knocks them flat.
    if (shove > 1.8) topple(p, 0.4 + shove * 0.12, 1.6);
    p.deaf = Math.max(p.deaf, (1 - d / 14) * (1 - (p.ears ?? 0)));
    if (p.state === 'dead') continue;
    // Their own side's, like its rounds, does not frighten.
    if (side !== p.team) frighten(p, TERROR * (1 - d / far) * bare);
    const face = p.state === 'down' ? 0.25 : p.crouch > 0.5 ? 0.42 : 0.65;
    const want = (fragments * face * bare) / (4 * Math.PI * d * d) * Math.exp(-d / reach);
    let hits = Math.floor(want);
    if (world.rng.chance(want - hits)) hits++;
    for (let k = 0; k < Math.min(hits, 14) && p.state !== 'dead'; k++) {
      const part = world.rng.weighted([['torso', 5], ['pelvis', 2], ['head', 0.6], ['thighL', 2], ['thighR', 2], ['shinL', 1.5], ['shinR', 1.5], ['upperArmL', 1], ['upperArmR', 1]]);
      const met = armourMeets(world, p, part, ux, uy, 0, -Math.log(1 - world.rng.next() * 0.98) * 8.8 * Math.max(1, hits / 14));
      hurt(world, p, { damage: met.damage, part, x: p.x, y: p.y, z: p.z + 1, dx: ux, dy: uy, by, cause: name, stopped: met.stopped, far: d });
    }
    if (heat > 0 && p.state !== 'dead') {
      const burn = heat * Math.max(0, 1 - d / 3.6) ** 2 * bare;
      if (burn >= 4) hurt(world, p, { damage: burn, flat: true, part: 'torso', dx: ux, dy: uy, by, cause: 'burning fuel', bleed: 0.2, far: d });
    }
  }
  for (const d of world.doors) {
    if (d.gone) continue;
    const { x: mx, y: my } = along(d, 0.5);
    const far = Math.hypot(mx - x, my - y);
    if (far > 5.5 * size || !world.vox.clear(x, y, 1, mx - (mx - x) * 0.1, my - (my - y) * 0.1, 1)) continue;
    if (far < 3.2 * size && d.kind !== 'heavy') tear(world, d);
    else swing(world, d, -7 * sideOf(d, { x, y }));
  }
  for (const l of world.lamps) if (l.on && Math.hypot(l.x - x, l.y - y) < 4.5 * size && world.vox.clear(x, y, 0.5, l.x, l.y, l.z - 0.1)) world.breakLamp(l, [0, 0, 2]);
  world.waves.push({ x, y, z, charge, size, scars: fragments > 0, age: 0 });
}

/**
 * Blasts on their way out: walls from the step after next, the nearest first
 * and so many a step, then glass and scars. Returns whether walls were struck.
 */
export function waves(world) {
  let left = A_STEP, struck = false;
  for (const w of world.waves) {
    if (w.age < 2) w.age++;
    if (w.age < 2) continue;
    // Enough that a frag a metre from plywood clears it to over a man's height.
    const from = { x: w.x, y: w.y, z: Math.max(w.z, 0.7) };
    w.todo ??= inReach(world, from, 1.95 * w.size);
    if (w.todo.length === 0) {
      shatter(world, w);
      w.done = true;
    } else if (left > 0) {
      const had = w.todo.length;
      burst(world, { ...from, todo: w.todo }, 2.5e6 * w.charge, left);
      left -= had - w.todo.length;
      struck = true;
    }
  }
  world.waves = world.waves.filter((w) => !w.done);
  return struck;
}

/** Glass goes much further off than walls do, and fragments pit the rest. */
function shatter(world, { x, y, z, size, scars }) {
  for (let i = 0; i < 48; i++) {
    const a = (i / 48) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
    for (const h of [0.4, 0.9, 1.5]) {
      const hit = world.vox.hit(x, y, z + h, c, s, 0, 5.2 * size);
      if (!hit) continue;
      const at = hit.t + 0.01;
      if (hit.m === MAT.glass) strike(world, x + c * at, y + s * at, z + h, 260, [c * 5, s * 5, 1]);
      else if (i % 3 === 0 && scars) strike(world, x + c * at, y + s * at, z + h, 150, [-c, -s, 0]);
    }
  }
}

/** How wide smoke has spread by now (m). */
export const spread = (s, age) => s.r * (0.28 + 0.72 * Math.sqrt(Math.min(1, age / (s.dust ? 1.6 : 2.4))));

/** Dust goes up all at once, then drifts east and settles. */
export const drift = (s, age) => s.dust ? age * 0.16 : 0;
export const thickness = (s, age) => s.dust ? Math.max(0, 1 - age / s.life) ** 1.5 : Math.min(age / 1.4, 1) * Math.min(1, (s.life - age) / 5);

/** Whether smoke hides one point from another. */
export function smoky(world, ax, ay, bx, by) {
  if (world.smokes.length === 0) return false;
  const dx = bx - ax, dy = by - ay, length2 = dx * dx + dy * dy;
  for (const s of world.smokes) {
    const age = world.time - s.born;
    if (thickness(s, age) <= 0.32) continue;
    const x = s.x + drift(s, age) - ax, y = s.y - ay;
    // Only the nearest sample on the line can matter, however long the look.
    let t = length2 === 0 ? 0 : clamp((x * dx + y * dy) / length2, 0, 1);
    if (!s.dust) {
      const n = Math.max(1, Math.ceil(Math.hypot(dx, dy) / 0.6));
      t = Math.round(t * n) / n;
    }
    if ((x - dx * t) ** 2 + (y - dy * t) ** 2 <= (spread(s, age) * 0.85) ** 2) return true;
  }
  return false;
}
