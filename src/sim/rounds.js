// Rounds in flight. Each step a round is a ray: it meets matter, leaves and
// bodies in order and passes, stops or glances off by what they are made of.

import { G, rayCapsule } from '../core/math.js';
import { CARTRIDGES, LOADS } from '../data/guns.js';
import { ITEMS } from '../data/catalogue.js';
import { BREAK, MATERIALS } from './materials.js';
import { VOX } from './voxels.js';
import { NEAR, frighten } from './body.js';
import { PARTS } from './people.js';
import { strike } from './matter.js';
import { hitDoor, nearestDoor } from './doors.js';
import { armourMeets, hurt } from './health.js';

const AIR = 1.225, JACKET = 0.6, SPENT_J = 2, LIFE_S = 3;

/** Puts one projectile in the air. `d` is a unit vector. */
export function launch(world, by, gun, ammoId, at, d, mps) {
  const a = ITEMS.get(ammoId), c = CARTRIDGES[a.cartridge], l = LOADS[a.load];
  const mm = a.load === 'slug' ? 18 : c.mm;
  world.rounds.push({
    x: at[0], y: at[1], z: at[2], vx: d[0] * mps, vy: d[1] * mps, vz: d[2] * mps, by: by.id, team: by.team, gun, ammo: ammoId,
    mass: a.bullet, area: Math.PI * (mm / 2000) ** 2, spread: l.spread * (c.threat >= 2 ? 1.6 : 1.25),
    drag: a.load === 'buck' ? 0.47 : a.load === 'slug' ? 0.55 : c.threat >= 2 ? 0.25 : 0.4,
    turns: a.load === 'buck' ? 0.5 : c.threat >= 2 ? 1.3 : 0.75,
    e0: 0.5 * a.bullet * mps * mps, damage: c.damage * l.damage, threat: Math.max(0, c.threat + l.threat), keeps: Math.min(0.9, c.keeps * l.keeps),
    born: world.time, ox: at[0], oy: at[1], hit: null, passed: new Set(), tracer: c.threat >= 2 && world.shots % 4 === 0,
    bounces: 0, crossed: 0,
  });
}

/** The energy (J) a round keeps after `length` metres of a material. */
export function after(energy, mass, area, spread, turns, m, length) {
  const row = MATERIALS[m];
  const face = area * (1 + 1.1 * (spread - 0.55));
  const force = row.strength * face;
  const c = (row.density * turns * face) / mass;
  const l = length * row.fill;
  return Math.max(0, (energy + force / c) * Math.exp(-c * l) - force / c);
}

/** Moves every round on by dt. */
export function rounds(world, dt) {
  const kept = [];
  for (const r of world.rounds) {
    const x = r.x, y = r.y, z = r.z;
    if (fly(world, r, dt)) kept.push(r);
    if (Math.hypot(r.x - x, r.y - y) > 0.3) world.emit({ kind: 'flew', x, y, z, tx: r.x, ty: r.y, tz: r.z, tracer: r.tracer });
  }
  world.rounds = kept;
}

function fly(world, r, dt) {
  let left = dt;
  for (let n = 0; n < 24 && left > 1e-6; n++) {
    const v = Math.hypot(r.vx, r.vy, r.vz);
    if (0.5 * r.mass * v * v < SPENT_J || world.time - r.born > LIFE_S) return false;
    const dx = r.vx / v, dy = r.vy / v, dz = r.vz / v;
    let most = v * left;
    const edge = world.vox.partial && !world.vox.contains(r.x + dx * most, r.y + dy * most);
    if (edge) {
      const tx = dx === 0 ? Infinity : ((dx > 0 ? world.right : world.x) - r.x) / dx;
      const ty = dy === 0 ? Infinity : ((dy > 0 ? world.top : world.y) - r.y) / dy;
      most = Math.max(0, Math.min(tx, ty));
    }
    const still = world.vox.hit(r.x, r.y, r.z, dx, dy, dz, most);
    let t = still ? still.t : most;
    const leaf = nearestDoor(world, r.x, r.y, r.z, dx, dy, dz, t);
    if (leaf) t = leaf.t;
    const body = nearestBody(world, r, dx, dy, dz, t);
    if (body) t = body.t;
    const lamp = world.lampHit(r.x, r.y, r.z, dx, dy, dz, t);
    if (lamp) world.breakLamp(lamp, [dx * 3, dy * 3, 0]);
    passes(world, r, dx, dy, dz, t);
    r.x += dx * t; r.y += dy * t; r.z += dz * t;
    r.crossed += t;
    left -= t / v;
    // Air: drag over the way flown, and the drop.
    const k = Math.exp((-AIR * r.drag * r.area * t) / (2 * r.mass));
    r.vx *= k; r.vy *= k; r.vz = r.vz * k - (G * t) / v;
    if (body) {
      if (!intoBody(world, r, body, dx, dy, dz)) return false;
    } else if (leaf) {
      if (!intoLeaf(world, r, leaf, dx, dy, dz)) return false;
    } else if (still) {
      if (!intoMatter(world, r, still, dx, dy, dz)) return false;
    }
    if ((edge && t === most) || r.x < world.x || r.y < world.y || r.x > world.right || r.y > world.top || r.z > 40) return false;
  }
  return true;
}

function nearestBody(world, r, dx, dy, dz, most) {
  let best = null;
  for (const p of world.people) {
    // The dead stop rounds as well as anyone.
    if (p.id === r.by || r.passed.has(p.id)) continue;
    const ex = p.x - r.x, ey = p.y - r.y;
    const along = ex * dx + ey * dy;
    if (along < -1.5 || along > most + 1.5 || Math.abs(ex * dy - ey * dx) > 1.3) continue;
    for (let i = 0; i < p.parts.length; i++) {
      const c = p.parts[i];
      const t = rayCapsule(r.x, r.y, r.z, dx, dy, dz, c.a, c.b, c.r);
      if (t >= 0 && t < (best ? best.t : most)) best = { t, p, part: PARTS[i] };
    }
  }
  return best;
}

function intoBody(world, r, body, dx, dy, dz) {
  const { p, part } = body;
  const v = Math.hypot(r.vx, r.vy, r.vz);
  const e = 0.5 * r.mass * v * v;
  const share = Math.min(1, e / r.e0);
  const met = armourMeets(world, p, part, dx, dy, r.threat, r.damage * Math.sqrt(share) * Math.sqrt(share));
  hurt(world, p, { damage: met.damage, part, x: r.x, y: r.y, z: r.z, dx, dy, by: r.by, gun: r.gun, cause: ITEMS.get(r.ammo).name, stopped: met.stopped, far: Math.hypot(r.x - r.ox, r.y - r.oy) });
  world.emit({ kind: 'struckBody', x: r.x, y: r.y, z: r.z, dx, dy, person: p.id, by: r.by, stopped: met.stopped, damage: met.damage });
  if (!met.stopped) world.spray(r.x, r.y, r.z, dx, dy, met.damage);
  r.passed.add(p.id);
  if (met.stopped || r.keeps <= 0) return false;
  const k = Math.sqrt(r.keeps);
  r.vx *= k; r.vy *= k; r.vz *= k;
  return true;
}

function slow(r, left) {
  const v = Math.sqrt((2 * left) / r.mass), was = Math.hypot(r.vx, r.vy, r.vz);
  const k = v / was;
  r.vx *= k; r.vy *= k; r.vz *= k;
}

function intoLeaf(world, r, h, dx, dy, dz) {
  const e = 0.5 * r.mass * (r.vx ** 2 + r.vy ** 2 + r.vz ** 2);
  const thick = h.door.thick * h.slant;
  const left = after(e, r.mass, r.area, r.spread, r.turns, h.m, thick / Math.max(0.05, MATERIALS[h.m].fill));
  const ate = e - left;
  world.emit({ kind: 'struck', x: r.x, y: r.y, z: r.z, m: h.m, energy: ate, nx: h.nx, ny: h.ny, nz: 0, by: r.by });
  hitDoor(world, h.door, h.i, h.k, left > SPENT_J ? Math.max(ate * 0.5, MATERIALS[h.m].knock * 14) : ate * 0.5, r.by);
  if (left <= SPENT_J) return false;
  slow(r, left);
  r.x += dx * 0.01; r.y += dy * 0.01; r.z += dz * 0.01;
  return true;
}

function intoMatter(world, r, h, dx, dy, dz) {
  const row = MATERIALS[h.m];
  let e = 0.5 * r.mass * (r.vx ** 2 + r.vy ** 2 + r.vz ** 2);
  const facing = Math.abs(dx * h.nx + dy * h.ny + dz * h.nz);
  const hard = Math.sqrt(row.hardness * JACKET);
  // A shallow round glances off hard matter.
  if (Math.acos(Math.min(1, facing)) > (Math.PI / 2) * (1 - 0.45 * hard) && hard > 0.2 && r.bounces < 2) {
    const d = r.vx * h.nx + r.vy * h.ny + r.vz * h.nz;
    const back = 0.85 * hard, rub = 1 - 0.6 * (1 - row.hardness) * 0.5;
    r.vx = (r.vx - d * h.nx) * rub - d * h.nx * back;
    r.vy = (r.vy - d * h.ny) * rub - d * h.ny * back;
    r.vz = (r.vz - d * h.nz) * rub - d * h.nz * back;
    const now = 0.5 * r.mass * (r.vx ** 2 + r.vy ** 2 + r.vz ** 2);
    r.x += h.nx * 0.01; r.y += h.ny * 0.01; r.z += h.nz * 0.01;
    r.bounces++;
    strike(world, r.x - h.nx * 0.02, r.y - h.ny * 0.02, r.z - h.nz * 0.02, (e - now) * 0.2, [h.nx, h.ny, h.nz]);
    world.emit({ kind: 'ricochet', x: r.x, y: r.y, z: r.z, dx: r.vx, dy: r.vy, m: h.m, by: r.by });
    return true;
  }
  // The run of matter from here to the next gap, layer by layer.
  let gone = 0, stop = null, lastOut = -1;
  const from = e;
  world.vox.walk(r.x - dx * 1e-3, r.y - dy * 1e-3, r.z - dz * 1e-3, dx, dy, dz, 1.6, (m, a, b) => {
    if (lastOut >= 0 && a - lastOut > 2e-3) return true;
    const left = after(e, r.mass, r.area, r.spread, r.turns, m, b - a);
    lastOut = b;
    gone = b;
    e = left;
    if (left <= SPENT_J) stop = a;
    return stop !== null;
  });
  const ate = from - Math.max(0, e);
  world.emit({ kind: 'struck', x: r.x, y: r.y, z: r.z, m: h.m, energy: ate, nx: h.nx, ny: h.ny, nz: h.nz, by: r.by });
  const inx = r.x + dx * VOX * 0.4, iny = r.y + dy * VOX * 0.4, inz = r.z + dz * VOX * 0.4;
  if (stop !== null) {
    strike(world, inx, iny, inz, ate * (row.brittle ? 0.75 : 0.55), [h.nx * 2, h.ny * 2, h.nz * 2]);
    return false;
  }
  // Board and ply tear open round a round: a hole big enough to look through.
  const thin = gone < 0.16 && row.fill < 0.7 && (row.breaks === BREAK.plaster || row.breaks === BREAK.wood);
  strike(world, inx, iny, inz, thin ? Math.max(ate * 0.3, row.knock * (row.holds ? 130 : 22)) : ate * 0.3, [h.nx, h.ny, h.nz]);
  const ox = r.x + dx * (gone - VOX * 0.4), oy = r.y + dy * (gone - VOX * 0.4), oz = r.z + dz * (gone - VOX * 0.4);
  if (gone > VOX * 1.2) {
    strike(world, ox, oy, oz, ate * 0.5, [dx * 3, dy * 3, dz * 3]);
    world.emit({ kind: 'spall', x: ox, y: oy, z: oz, dx, dy, m: h.m });
  }
  slow(r, e);
  // It leaves a little off its line, the more the more it lost.
  const off = 0.35 * (1 - e / from) * 0.5;
  const turn = world.rng.normal() * off * 0.5, c = Math.cos(turn), s = Math.sin(turn);
  [r.vx, r.vy] = [r.vx * c - r.vy * s, r.vx * s + r.vy * c];
  r.x += dx * (gone + 2e-3); r.y += dy * (gone + 2e-3); r.z += dz * (gone + 2e-3);
  return true;
}

/** Tells whoever a round passes close to. */
function passes(world, r, dx, dy, dz, most) {
  if (r.crossed + most < 2) return;
  for (const p of world.people) {
    if (p.state === 'dead' || p.id === r.by || p.team === r.team || r.passed.has(p.id)) continue;
    const h = p.parts[0].b;
    const t = Math.max(0, Math.min(most, (h[0] - r.x) * dx + (h[1] - r.y) * dy + (h[2] - r.z) * dz));
    const d = Math.hypot(r.x + dx * t - h[0], r.y + dy * t - h[1], r.z + dz * t - h[2]);
    if (d > 2.7 || r.near === p.id) continue;
    r.near = p.id;
    if (!world.clearLine(r.x + dx * t, r.y + dy * t, r.z + dz * t, h[0], h[1], h[2])) continue;
    frighten(p, NEAR);
    world.emit({ kind: 'nearMiss', x: r.x + dx * t, y: r.y + dy * t, z: h[2], person: p.id, by: r.by, fast: Math.hypot(r.vx, r.vy) > 343, dx, dy, from: [r.ox, r.oy] });
  }
}
