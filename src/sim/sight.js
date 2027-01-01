// One rule for every pair of eyes: a near circle all round and a cone ahead, as
// far as the light allows, stopped by matter, leaves and smoke. Light counts at
// both ends: where the eyes are, and where the one looked at stands.

import { apart, clamp, turn } from '../core/math.js';
import { smoky } from './blasts.js';
import { rayDoor } from './doors.js';
import { OPAQUE } from './materials.js';
import { eye, eyeHeight, gunHeight } from './people.js';

const HALF_CONE = 1.05, FAR = 170;
/** A torch's beam: how far it reaches (m) and half its width (rad). */
export const BEAM = 19, HALF_BEAM = 0.42;
/** In as much light as this nobody is hidden. A night outdoors has half of it. */
const LIT = 0.1;
/** How far off someone still shows in full dark (m), how much further for each m/s they go, and for how long a shot shows them (s). */
const UNLIT = 6, STIRS = 0.6, FLASH = 0.8;

/** How bright the day leaves a place, lamps apart. */
function dayAt(world, x, y) {
  const s = world.sky;
  return clamp(s.daylight * (1 - 0.35 * s.cloud), 0, 1) * (s.indoors || world.roofed(x, y) ? 0.2 : 1);
}

/** Lamplight goes level at this height (m): so it is drawn, and so it finds people. */
export const LAMPLIGHT = 1.95;

/** What has been worked out of light and eyes this step, for as long as nothing in their way changes. */
function litOf(world) {
  const { lit } = world;
  if (lit?.steps === world.steps && lit.sight === world.sightVersion) return lit;
  return (world.lit = { steps: world.steps, sight: world.sightVersion, at: new Map(), shows: new Map() });
}

/** How bright it is at a place, 0 dark to 1 a clear day. Asked by many of the same place in one step, it is worked out once. */
export function lightAt(world, x, y) {
  const lit = litOf(world), key = x * 65537 + y, had = lit.at.get(key);
  if (had !== undefined) return had;
  const l = measured(world, x, y);
  lit.at.set(key, l);
  return l;
}

function measured(world, x, y) {
  let l = dayAt(world, x, y);
  for (const p of world.lamps) {
    if (!p.on || Math.abs(p.x - x) > 6.5 || Math.abs(p.y - y) > 6.5) continue;
    const d = Math.hypot(p.x - x, p.y - y);
    if (d < 6.5 && 0.26 * p.power * (1 - d / 8) > l && world.clearLine(p.x, p.y, LAMPLIGHT, x, y, LAMPLIGHT)) l = Math.max(l, 0.26 * p.power * (1 - d / 8));
  }
  return l;
}

/** Where a person's torch shines from. It is seen, and lights, along the level from there. */
export const torchAt = (p) => ({ x: p.x + Math.cos(p.face) * 0.25, y: p.y + Math.sin(p.face) * 0.25, z: 1.25 });

/** Whether one person's torch is on another. */
export function lights(world, o, p) {
  if (!o.torch || o === p || o.state === 'dead') return false;
  const { x, y, z } = torchAt(o);
  return Math.hypot(p.x - x, p.y - y) < BEAM && Math.abs(turn(o.face, Math.atan2(p.y - y, p.x - x))) < HALF_BEAM && world.clearLine(x, y, z, p.x, p.y, z);
}

/** Whether someone else's torch is on a person. */
const inBeam = (world, p) => world.people.some((o) => lights(world, o, p));

/**
 * The torches to draw for a picture round `cam`: the player's own and every one
 * that is on them, wherever it is, then the nearest others up to `most`. So
 * nothing gives the player away that they are not shown.
 */
export function torchesFor(world, cam, most) {
  const me = world.player, on = [], others = [];
  for (const p of world.people) {
    if (!p.torch || p.state === 'dead') continue;
    if (p === me || (me && lights(world, p, me))) on.push(p);
    else if (apart(p, cam) <= cam.hw + BEAM) others.push(p);
  }
  const near = (at) => (a, b) => apart(a, at) - apart(b, at);
  return { on: me ? on.sort(near(me)) : on, others: others.sort(near(cam)).slice(0, Math.max(0, most - on.length)) };
}

/** Whether a person can be made out however dark it is round them: by a torch, their own or another's, or a shot just now. */
const givenAway = (world, p) => p.torch || world.time - p.firedAt < FLASH || inBeam(world, p);

/** How far off a person shows (m), by the light where they stand and what gives them away. */
export function showsFrom(world, p) {
  // By day this is all that is asked.
  if (dayAt(world, p.x, p.y) >= LIT) return Infinity;
  const { shows } = litOf(world), had = shows.get(p.id);
  if (had && had.x === p.x && had.y === p.y && had.torch === p.torch) return had.far;
  const far = showsInDark(world, p);
  shows.set(p.id, { x: p.x, y: p.y, torch: p.torch, far });
  return far;
}

function showsInDark(world, p) {
  const l = lightAt(world, p.x, p.y);
  if (l >= LIT || givenAway(world, p)) return Infinity;
  return Math.max(UNLIT + STIRS * p.speed, FAR * (l / LIT) ** 4);
}

/** Whether the dark hides a person from all but those close to. */
export const hidden = (world, p) => showsFrom(world, p) < 12;

/** How far eyes reach in so much light (m). */
const byLight = (l) => Math.max(5, FAR * l ** 0.75);

/** { range, near, horizon }: how far a person sees ahead and all round, and through the weather at most (m). */
export function sightOf(world, p) {
  const l = lightAt(world, p.x, p.y);
  const bare = byLight(l);
  const haze = Math.max(world.sky.fog, world.sky.rain * 0.12, world.sky.snow * 0.3);
  const horizon = FAR / (1 + 14 * haze);
  return { range: Math.min(horizon, Math.max(bare, p.torch ? BEAM : 0)), near: Math.min(12, 0.48 * bare, 0.48 * horizon), light: l, horizon };
}

/** The share of a body another's eyes can see, 0 to 1. */
export function shows(world, viewer, target, sight = sightOf(world, viewer)) {
  const dx = target.x - viewer.x, dy = target.y - viewer.y, d = Math.hypot(dx, dy);
  // From the dark one sees into the light: a lit room, a torch, a shot.
  if (d > sight.range && (d > sight.horizon || (d > byLight(lightAt(world, target.x, target.y)) && !givenAway(world, target)))) return 0;
  if (d > sight.near) {
    const look = Math.atan2(viewer.aimY - viewer.y, viewer.aimX - viewer.x);
    const head = viewer.face + clamp(turn(viewer.face, look), -1.2, 1.2);
    if (Math.abs(turn(head, Math.atan2(dy, dx))) > HALF_CONE) return 0;
  }
  if (smoky(world, viewer.x, viewer.y, target.x, target.y)) return 0;
  if (d > UNLIT && d > showsFrom(world, target)) return 0;
  const [ex, ey, ez] = eye(viewer);
  let seen = 0;
  // Head, chest, hips, and either shoulder: a corner shows a part of a man.
  const top = target.z + eyeHeight(target), nx = -dy / Math.max(0.1, d) * 0.2, ny = dx / Math.max(0.1, d) * 0.2;
  const [tx, ty] = eye(target);
  if (world.clearLine(ex, ey, ez, tx, ty, top)) seen += 0.3;
  if (world.clearLine(ex, ey, ez, target.x + nx, target.y + ny, target.z + (top - target.z) * 0.75)) seen += 0.25;
  if (world.clearLine(ex, ey, ez, target.x - nx, target.y - ny, target.z + (top - target.z) * 0.75)) seen += 0.25;
  if (world.clearLine(ex, ey, ez, target.x, target.y, target.z + (top - target.z) * 0.5)) seen += 0.2;
  // A hole shot at the gun's height is looked through by stooping to it.
  if (seen === 0 && d < 30) {
    const z = viewer.z + gunHeight(viewer);
    if (world.clearLine(ex, ey, z, target.x, target.y, Math.min(z, target.z + eyeHeight(target) * 0.85))) seen = 0.3;
  }
  return seen;
}

/** Keeps how much of each person the player sees, for the picture. */
export function sense(world, dt) {
  const me = world.player;
  if (!me) return;
  if (world.steps % 3 === 0) {
    world.mySight = sightOf(world, me);
    for (const p of world.people) if (p !== me) p.shown = me.state === 'dead' ? 1 : shows(world, me, p, world.mySight);
  }
  for (const p of world.people) {
    if (p === me) continue;
    const to = (p.shown ?? 0) > 0.05 ? 1 : 0;
    p.vis += clamp(to - p.vis, -dt * 4, dt * 9);
  }
}

/**
 * The outline of what an eye sees: `n` distances round the compass, into
 * `out`, each to the first opaque matter or leaf. Of a beam only what lies in
 * it is looked at: `half` to either side of `facing`.
 */
export function outline(world, x, y, z, reach, out, facing = 0, half = Math.PI) {
  const n = out.length;
  const leaves = world.doors.filter((d) => !d.gone && OPAQUE[d.m] && Math.hypot(d.x - x, d.y - y) < reach + d.length);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2, dx = Math.cos(a), dy = Math.sin(a);
    if (half < Math.PI && Math.abs(turn(facing, a)) > half) { out[i] = 0; continue; }
    let t = world.vox.see(x, y, z, dx, dy, 0, reach);
    for (const d of leaves) {
      const h = rayDoor(d, x, y, z, dx, dy, 0, t);
      if (h) t = h.t;
    }
    out[i] = t;
  }
  return out;
}

/** Other heights (m) an eye may be put to, to look through a hole. */
const STOOPS = [1.46, 1.39, 1.3];

/**
 * What an eye sees, holes counted: where the look at `z` is stopped, it is
 * tried on from there through the same wall a little lower.
 */
export function outlook(world, x, y, z, reach, out) {
  outline(world, x, y, z, reach, out);
  if (z < 1.5) return out;
  const n = out.length;
  for (let i = 0; i < n; i++) {
    if (out[i] >= reach) continue;
    const a = (i / n) * Math.PI * 2, dx = Math.cos(a), dy = Math.sin(a), from = Math.max(0, out[i] - 0.03);
    let best = out[i];
    for (const s of STOOPS) best = Math.max(best, from + world.seeFar(x + dx * from, y + dy * from, s, dx, dy, 0, reach - from));
    out[i] = best;
  }
  return out;
}
