// Doors: a leaf on a hinge, itself a sheet of voxels. It is pushed by whoever
// walks into it, kicked, slammed by a blast, seen and shot through where holed.

import { spec } from '../data/catalogue.js';
import { dropAt, put } from './items.js';
import { clamp } from '../core/math.js';
import { KNOCK, MAT } from './materials.js';
import { RES, VOX } from './voxels.js';
import { LEANS, shove, thingAt, weigh } from './things.js';

const HIGH = 2.05, OPENS = 1.52;
/** Not open as far as this, a leaf that is stopped lets nobody by. */
const GAP = 1;
/** Where along a leaf, and how high (m), it is felt to meet matter: over rubble, under a desk's top, and at its edge as ever. */
const FEELS = [[0.92, 1], [0.35, 0.4], [0.65, 0.4], [0.92, 0.4], [0.35, 0.7], [0.65, 0.7], [0.92, 0.7]];
/** How fast whoever leans on a leaf moves what stands behind it (m/s). */
const CREEPS = 0.35;

/** Hangs a leaf at a hinge, lying along angle `a` when shut. */
export function hang(world, { x, y, a, length, kind = 'hinged' }) {
  const m = kind === 'heavy' ? MAT.steel : kind === 'glass' ? MAT.glass : MAT.wood;
  const w = Math.round(length * RES), h = Math.round(HIGH * RES);
  const cells = new Uint8Array(w * h).fill(m);
  const door = {
    id: world.nextId++, x, y, a, length, kind, m, w, h, cells, lost: 0, swing: 0, speed: 0, gone: false, thick: kind === 'heavy' ? 0.05 : 0.04,
    strain: new Map(), version: 0, noise: 0,
  };
  world.doors.push(door);
  return door;
}

export const leafAngle = (d) => d.a + d.swing;

/** The place a share of the way along a leaf, 0 its hinge and 1 its edge. */
export function along(d, share) {
  const a = leafAngle(d);
  return { x: d.x + Math.cos(a) * d.length * share, y: d.y + Math.sin(a) * d.length * share };
}

/** Which side of a leaf at angle `a` a place is on, 1 or -1. */
export const sideOf = (d, { x, y }, a = leafAngle(d)) => ((x - d.x) * -Math.sin(a) + (y - d.y) * Math.cos(a) >= 0 ? 1 : -1);

/** Where a level or sloping ray meets a leaf: { t, u, k, z } or null. A hole in it lets the ray by, unless it is taken as `whole`. */
export function rayDoor(d, ox, oy, oz, dx, dy, dz, most, whole = false) {
  if (d.gone) return null;
  const a = leafAngle(d);
  const ux = Math.cos(a), uy = Math.sin(a);
  const nx = -uy, ny = ux;
  const dn = dx * nx + dy * ny;
  if (Math.abs(dn) < 1e-5) return null;
  const t = ((d.x - ox) * nx + (d.y - oy) * ny) / dn;
  if (t < 0 || t > most) return null;
  const u = (ox + dx * t - d.x) * ux + (oy + dy * t - d.y) * uy;
  const z = oz + dz * t;
  if (u < 0 || u >= d.length || z < 0 || z >= HIGH) return null;
  const i = Math.min(d.w - 1, Math.floor(u * RES)), k = Math.min(d.h - 1, Math.floor(z * RES));
  const m = d.cells[i + d.w * k];
  return m === 0 && !whole ? null : { t, i, k, m, slant: 1 / Math.max(0.12, Math.abs(dn)), nx: -Math.sign(dn) * nx, ny: -Math.sign(dn) * ny, door: d };
}

/** The nearest leaf along a ray, or null. */
export function nearestDoor(world, ox, oy, oz, dx, dy, dz, most, whole = false) {
  let best = null;
  const level = Math.hypot(dx, dy);
  for (const d of world.doors) {
    // Hinged further off the ray than it is long, or behind it, or past its end, it cannot be met.
    const hx = d.x - ox, hy = d.y - oy, long = (d.length + 0.01) * level, along = hx * dx + hy * dy;
    if (d.gone || Math.abs(hx * dy - hy * dx) > long || along < -long || along > (best ? best.t : most) * level * level + long) continue;
    const h = rayDoor(d, ox, oy, oz, dx, dy, dz, best ? best.t : most, whole);
    if (h) best = h;
  }
  return best;
}

/** Leaves energy in a leaf round a cell; it falls once too much is gone. */
export function hitDoor(world, d, i, k, energy, by = null) {
  if (d.gone) return;
  let left = energy;
  let broke = 0;
  for (let r = 0; r < 14 && left > 1; r++) {
    for (let dk = -r; dk <= r && left > 1; dk++) {
      for (let di = -r; di <= r && left > 1; di++) {
        // Ring by ring, so that nothing within reach is passed over.
        if (Math.round(Math.hypot(di, dk)) !== r) continue;
        const a = i + di, b = k + dk;
        if (a < 0 || b < 0 || a >= d.w || b >= d.h) continue;
        const c = a + d.w * b;
        if (d.cells[c] === 0) continue;
        const had = d.strain.get(c) ?? 0;
        const price = KNOCK[d.m] - had;
        if (left < price) {
          d.strain.set(c, had + left);
          left = 0;
        } else {
          left -= price;
          d.cells[c] = 0;
          broke++;
        }
      }
    }
  }
  if (broke === 0) return;
  d.lost += broke;
  d.version++;
  // Light and looks go through the hole.
  world.sightVersion++;
  const a = leafAngle(d);
  const x = d.x + (Math.cos(a) * i) / RES, y = d.y + (Math.sin(a) * i) / RES;
  world.emit({ kind: 'broke', x, y, z: k / RES, m: d.m, count: broke, push: [0, 0, 0], by });
  if (d.lost > d.w * d.h * 0.14) tear(world, d);
  else if (d.grenade && d.lost - d.grenade.place.lost >= d.cells.length * 0.04) trip(world, d);
}

export function tear(world, d) {
  if (d.gone) return;
  d.gone = true;
  if (d.grenade) trip(world, d);
  d.version++;
  world.sightVersion++;
  for (let k = 0; k < 5; k++) world.emit({ kind: 'broke', ...along(d, k / 5), z: 0.3 + k * 0.3, m: d.m, count: 26, push: [0, 0, 1] });
  const { x, y } = along(d, 0.5);
  world.rubble(x, y, d.m);
}

/** Moves the leaves, and works out which way a person pushes one. */
export function doors(world, dt) {
  for (const d of world.doors) {
    if (d.gone) continue;
    d.noise = Math.max(0, d.noise - dt);
    if (Math.abs(d.speed) < 0.01) continue;
    const was = d.swing;
    d.swing = clamp(d.swing + d.speed * dt, -OPENS, OPENS);
    // A leaf stops against matter and against bodies standing in its way.
    const met = Math.abs(d.swing) > Math.abs(was) && meets(world, d);
    if (met) {
      stopped(world, d, met, dt);
      d.stop = Math.abs(was);
      d.swing = was;
      d.speed *= -0.2;
    // Falling back from what stopped it, or past shut, changes nothing: only opening further that way does.
    } else if (d.held && d.swing * d.held > d.stop + 0.02) d.held = 0;
    if (d.grenade && Math.abs(was) <= 0.35 && Math.abs(d.swing) > 0.35) trip(world, d, -Math.sign(d.swing));
    if (Math.abs(d.swing) >= OPENS) {
      if (Math.abs(d.speed) > 3.5) world.emit({ kind: 'door', x: d.x, y: d.y, z: 1, slam: true, db: 84 });
      d.speed *= -0.15;
    }
    d.speed *= Math.exp(-(Math.abs(d.speed) > 3 ? 1.8 : 3.2) * dt);
    world.sightVersion++;
  }
}

/** The first place where a leaf is in matter, or null. */
function meets(world, d) {
  for (const [share, z] of FEELS) {
    const at = along(d, share);
    if (world.vox.at(at.x, at.y, z) !== 0) return at;
  }
  return null;
}

/** A leaf is kept from opening: by what, and which way, is remembered. What is light gives way. */
function stopped(world, d, { x, y }, dt) {
  const t = thingAt(world, x, y), way = Math.sign(d.speed), a = leafAngle(d), nx = -Math.sin(a) * way, ny = Math.cos(a) * way;
  d.held = Math.abs(d.swing) < GAP ? way : 0;
  d.behind = t?.id ?? null;
  if (!t || Math.abs(d.speed) < 0.5 || (t.kg ?? weigh(world, t)) > LEANS) return;
  d.leans = (d.leans ?? 0) + CREEPS * dt;
  if (d.leans < VOX) return;
  d.leans = 0;
  if (Math.abs(nx) > Math.abs(ny)) shove(world, t, Math.sign(nx), 0);
  else shove(world, t, 0, Math.sign(ny));
}

/** Sets a leaf swinging, sounded by how hard. */
export function swing(world, d, speed, by = null) {
  if (d.gone) return;
  if (Math.abs(speed) > Math.abs(d.speed)) d.speed = speed;
  const hard = Math.abs(speed);
  if (d.noise > 0 || hard < 0.5) return;
  d.noise = 0.7;
  // Creeping through is quiet, walking creaks, running bangs it open.
  const slam = hard > 4;
  world.emit({ kind: 'door', x: d.x, y: d.y, z: 1, by, slam, db: slam ? 84 : hard > 1.6 ? 64 : 42 });
}

/** One who creeps eases a leaf open no faster than this, wherever on it they push (rad/s). */
const QUIET = 1.5;

/** Keeps a body off the leaves, pushing them open as it goes. */
export function slideDoors(world, x, y, r, p) {
  for (const d of world.doors) {
    if (d.gone || Math.abs(d.x - x) > 2 || Math.abs(d.y - y) > 2) continue;
    const a = leafAngle(d);
    const ux = Math.cos(a), uy = Math.sin(a);
    const rx = x - d.x, ry = y - d.y;
    const u = clamp(rx * ux + ry * uy, 0, d.length);
    const n = rx * -uy + ry * ux;
    const ex = rx - ux * u, ey = ry - uy * u;
    const away = Math.hypot(ex, ey);
    if (away >= r + d.thick / 2) continue;
    const side = n >= 0 ? -1 : 1;
    const into = Math.max(0.4, Math.hypot(p.vx, p.vy));
    if (d.kind !== 'heavy' || into > 0.3) swing(world, d, side * Math.min(p.intent?.pace === 'creep' ? QUIET : 5, (into * 1.3) / Math.max(0.3, u)) * (d.kind === 'heavy' ? 0.6 : 1), p.id);
    // The leaf gives way ahead of the body; only its share is held back.
    const stuck = d.held === side || (Math.abs(d.swing) >= OPENS - 0.02 && Math.sign(d.swing) === side);
    const deep = r + d.thick / 2 - away;
    const k = (stuck ? 1 : 0.5) * deep / Math.max(1e-4, away);
    x += ex * k;
    y += ey * k;
  }
  return [x, y];
}

/** A swinging leaf leaves the grenade behind on the opener's side. */
function trip(world, d, side = d.grenade.place.side) {
  const item = d.grenade, { armed, setter } = item.place;
  const middle = along(d, 0.5);
  if (world.time < armed) {
    if (d.gone) dropAt(world, item, middle.x, middle.y);
    return;
  }
  const a = leafAngle(d), x = middle.x - Math.sin(a) * side * 0.09, y = middle.y + Math.cos(a) * side * 0.09;
  put(item, null);
  world.emit({ kind: 'clink', x, y, z: 1.15, db: 62, by: setter, m: d.m });
  world.thrown.push({
    id: world.nextId++, item, x, y, z: 1.15, vx: 0, vy: 0, vz: 0,
    fuse: spec(item).smoke ? 0.5 : 0.9, by: setter, live: true, spin: 0, struck: true, kg: spec(item).kg,
  });
}

/** What the hand can do with a grenade at this leaf. */
export function doorTask(p, d) {
  if (!d || d.gone || Math.abs(d.speed) >= 0.01) return null;
  const kind = p.hands && spec(p.hands).kind;
  if (d.grenade) return (!kind || kind === 'gun') && sideOf(d, p) === d.grenade.place.side ? 'unrig' : null;
  return kind === 'grenade' && Math.abs(d.swing) < 0.1 ? 'rig' : null;
}

/** F at a door: swing it open, or shut it again. */
export function handle(world, p, d) {
  const open = Math.abs(d.swing) > 0.35;
  if (open) d.speed = 0;
  swing(world, d, -3.2 * (open ? Math.sign(d.swing) : sideOf(d, p, d.a)), p.id);
}
