// A fallen body: points at the joints, held together by sticks, dropped into
// the voxels. It stops being worked out once it lies still.

import { G } from '../core/math.js';

const JOINTS = ['head', 'neck', 'waist', 'elbowL', 'handL', 'elbowR', 'handR', 'kneeL', 'footL', 'kneeR', 'footR', 'shoulderL', 'shoulderR', 'hipL', 'hipR'];
const J = Object.fromEntries(JOINTS.map((n, i) => [n, i]));
const STICKS = [
  ['head', 'neck'], ['neck', 'waist'], ['neck', 'shoulderL'], ['neck', 'shoulderR'], ['shoulderL', 'shoulderR'], ['shoulderL', 'waist'], ['shoulderR', 'waist'],
  ['waist', 'hipL'], ['waist', 'hipR'], ['hipL', 'hipR'], ['neck', 'hipL'], ['neck', 'hipR'],
  ['shoulderL', 'elbowL'], ['elbowL', 'handL'], ['shoulderR', 'elbowR'], ['elbowR', 'handR'],
  ['hipL', 'kneeL'], ['kneeL', 'footL'], ['hipR', 'kneeR'], ['kneeR', 'footR'], ['head', 'shoulderL'], ['head', 'shoulderR'],
].map(([a, b]) => [J[a], J[b]]);
const LIVE = 12;

/** Lets a body go: its joints carry on with how it moved and what hit it. */
export function fallen(world, p, hit) {
  const q = p.parts;
  const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
  const at = [
    q[0].b, mid(q[3].a, q[6].a), q[2].a, q[3].b, q[4].b, q[6].b, q[7].b, q[9].b, q[10].b, q[12].b, q[13].b, q[3].a, q[6].a, q[9].a, q[12].a,
  ].map((v) => [...v]);
  const push = Math.min(6, 1.2 + (hit.damage ?? 0) / 14);
  const hx = (hit.dx ?? 0) * push, hy = (hit.dy ?? 0) * push;
  const high = hit.part === 'head' ? 0 : hit.part === 'torso' ? 1 : 2;
  const rng = world.rng;
  p.ragdoll = {
    at,
    was: at.map((v, i) => {
      const k = i === high ? 1 : 0.45;
      return [v[0] - ((p.vx + hx * k + rng.range(-0.4, 0.4)) / 60), v[1] - ((p.vy + hy * k + rng.range(-0.4, 0.4)) / 60), v[2]];
    }),
    long: STICKS.map(([a, b]) => Math.hypot(at[a][0] - at[b][0], at[a][1] - at[b][1], at[a][2] - at[b][2])),
    still: 0, asleep: false,
  };
  const live = world.people.filter((o) => o.ragdoll && !o.ragdoll.asleep);
  if (live.length > LIVE) live[0].ragdoll.asleep = true;
}

/** One step of a fallen body. */
export function ragdoll(world, p, dt) {
  const r = p.ragdoll;
  if (!r || (r.asleep && !r.pull)) return;
  const { pull } = r;
  // Hauled along, it is not let lie.
  if (pull) Object.assign(r, { pull: null, asleep: false, still: 0, age: Math.min(r.age ?? 0, 1) });
  const v = world.vox;
  const g = G * dt * dt;
  r.age = (r.age ?? 0) + dt;
  let moved = 0;
  for (let i = 0; i < r.at.length; i++) {
    const a = r.at[i], w = r.was[i];
    for (let k = 0; k < 3; k++) {
      const d = (a[k] - w[k]) * (r.age > 0.9 ? 0.93 : 0.982);
      w[k] = a[k];
      a[k] += Math.max(-0.2, Math.min(0.2, d));
      moved = Math.max(moved, Math.abs(d));
    }
    a[2] -= g;
  }
  for (let pass = 0; pass < 5; pass++) {
    for (let s = 0; s < STICKS.length; s++) {
      const a = r.at[STICKS[s][0]], b = r.at[STICKS[s][1]];
      const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
      const l = Math.hypot(dx, dy, dz) || 1e-6;
      const k = ((l - r.long[s]) / l) * 0.5;
      a[0] += dx * k; a[1] += dy * k; a[2] += dz * k;
      b[0] -= dx * k; b[1] -= dy * k; b[2] -= dz * k;
    }
    for (let i = 0; i < r.at.length; i++) {
      const a = r.at[i], w = r.was[i];
      const rad = i < 3 ? 0.12 : 0.06;
      const floor = world.nav.levelAt(a[0], a[1]) + rad;
      if (a[2] < floor) {
        a[2] = floor;
        w[0] += (a[0] - w[0]) * 0.5;
        w[1] += (a[1] - w[1]) * 0.5;
        w[2] = a[2];
      }
      if (v.at(a[0], a[1], a[2]) !== 0) {
        // Into matter: up if that frees it, else back the way it came.
        if (v.at(a[0], a[1], a[2] + 0.12) === 0) { a[2] += 0.05; w[2] = a[2]; }
        // Along the matter where it can, so it is dragged round a corner.
        else if (v.at(a[0], w[1], a[2]) === 0) a[1] = w[1];
        else if (v.at(w[0], a[1], a[2]) === 0) a[0] = w[0];
        // One that is in it already is let come out.
        else if (v.at(w[0], w[1], a[2]) === 0) { a[0] = w[0]; a[1] = w[1]; }
      }
    }
  }
  if (pull) for (const q of [r.at, r.was]) q[pull[0]] = pull.slice(1);
  r.still = moved < 0.004 ? r.still + dt : 0;
  if (r.still > 0.3 || r.age > 2.4) r.asleep = true;
  p.x = r.at[2][0];
  p.y = r.at[2][1];
  place(p);
}

/** The capsules laid over the joints. */
function place(p) {
  const a = p.ragdoll.at;
  const set = (i, m, n) => {
    p.parts[i].a = [...m];
    p.parts[i].b = [...n];
  };
  const mix = (m, n, t) => [m[0] + (n[0] - m[0]) * t, m[1] + (n[1] - m[1]) * t, m[2] + (n[2] - m[2]) * t];
  set(0, mix(a[1], a[0], 0.8), a[0]);
  set(1, mix(a[2], a[1], 0.45), mix(a[2], a[1], 0.8));
  set(2, a[2], mix(a[2], a[1], 0.05));
  set(3, a[11], a[3]); set(4, a[3], a[4]); set(5, a[4], a[4]);
  set(6, a[12], a[5]); set(7, a[5], a[6]); set(8, a[6], a[6]);
  set(9, a[13], a[7]); set(10, a[7], a[8]); set(11, a[8], a[8]);
  set(12, a[14], a[9]); set(13, a[9], a[10]); set(14, a[10], a[10]);
}
