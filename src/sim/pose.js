// How a body carries itself. What a person is doing says where hips, chest,
// head and gun should be; each is a weight on a spring and gets there in its
// own time. Feet stay where they are put down until they step.

import { clamp, lerp, smooth, toward } from '../core/math.js';
import { spec } from '../data/catalogue.js';
import { use } from './body.js';
import { PARTS, RADII, gunHeight } from './people.js';

/** By how far down a person is: how far ahead and how high are hips, shoulders and head (m). Upright, on a knee, on all fours, flat. */
const CARRIAGE = [
  [0, [0, 0.92, 0.05, 1.44, 0.1, 1.64]], [1, [-0.06, 0.53, 0.15, 1.0, 0.24, 1.2]],
  [1.3, [-0.4, 0.47, 0.1, 0.62, 0.3, 0.74]], [1.6, [-0.42, 0.17, 0.1, 0.26, 0.3, 0.34]],
];
/** Where the feet rest upright and on one knee: ahead, to the side; left, right. */
const STANCE = [[[0.05, 0.12], [-0.05, -0.12]], [[0.26, 0.17], [-0.34, -0.19]]];
/** How a gun is held while it is worked on, against how it is aimed. It is watched from above, so most is to the side: ahead, left, up (m), pitch, yaw, roll. */
const AIMED = [0, 0, 0, 0, 0, 0], OPENED = [-0.05, 0.05, 0, 0.35, 0.55, 0.6], RAISED = [-0.14, 0.05, 0.04, 0.5, 0.45, 0.45];
const CYCLED = [-0.05, -0.02, -0.02, 0.14, 0.14, 0.3], BROKEN = [-0.02, 0.05, -0.06, -0.55, 0.5, 0.2], LOWERED = [-0.1, 0, -0.2, -0.7, 0.1, 0], SLUNG = [-0.2, -0.05, -0.32, -0.9, -0.2, 0];
/** How long what follows a thing lasts: the action worked after a fresh feed, a throw followed through, a pump or a bolt after a shot (s). */
const AFTER = { bolt: 0.32, throw: 0.3, cycle: 0.42 };

const spring = (n = 3) => ({ x: new Array(n).fill(0), v: new Array(n).fill(0) });
const fresh = () => ({
  vx: 0, vy: 0, set: false, hip: spring(), neck: spring(), head: spring(), gun: spring(6), handL: spring(), handR: spring(), wrench: spring(1),
  feet: [0, 1].map(() => ({ x: 0, y: 0, z: 0, fx: 0, fy: 0, s: -1 })), after: null, last: null, t: 0, held: null, next: 0, bows: 0, pulls: 0, props: 0, under: 1, crawls: 0, knees: [[1, 0, 0], [1, 0, 0]],
});

/** Draws a weight toward a place: `k` how hard, `z` how soon it stops swinging. At once when no time passes. */
function follow(o, to, k, z, dt) {
  const c = 2 * z * Math.sqrt(k);
  for (let i = 0; i < to.length; i++) {
    if (dt === 0) { o.x[i] = to[i]; o.v[i] = 0; continue; }
    o.v[i] += (k * (to[i] - o.x[i]) - c * o.v[i]) * dt;
    o.x[i] += o.v[i] * dt;
  }
  return o.x;
}

const mix = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

/** Where a hand is at `t` on its way through places, each with its time. */
function through(t, stops) {
  let k = 1;
  while (k < stops.length - 1 && t > stops[k][0]) k++;
  const [t0, a] = stops[k - 1], [t1, b] = stops[k];
  return mix(a, b, smooth(clamp((t - t0) / Math.max(1e-6, t1 - t0), 0, 1)));
}

function carriage(crouch) {
  let k = 1;
  while (k < CARRIAGE.length - 1 && crouch > CARRIAGE[k][0]) k++;
  const [a, from] = CARRIAGE[k - 1], [b, to] = CARRIAGE[k], t = smooth(clamp((crouch - a) / (b - a), 0, 1));
  return from.map((v, i) => lerp(v, to[i], t));
}

const set = (part, a, b, r) => {
  part.a[0] = a[0]; part.a[1] = a[1]; part.a[2] = a[2];
  part.b[0] = b[0]; part.b[1] = b[1]; part.b[2] = b[2];
  part.r = r;
};

/** Two bones from s to e of lengths l1 and l2: where the joint goes. One that would be under `floor` goes round toward `out` until it is not. */
function bend(s, e, l1, l2, hint, floor = -Infinity, out = null) {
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
  const mid = s[2] + uz * a, steep = Math.hypot(ux, uy);
  if (mid + hz * h < floor && h * steep > 1e-4) {
    // Level and across the limb, and upright and across it.
    let ax = -uy / steep, ay = ux / steep;
    if (ax * out[0] + ay * out[1] < 0) { ax = -ax; ay = -ay; }
    const rise = clamp((floor - mid) / (h * steep), -1, 1), level = Math.sqrt(1 - rise * rise);
    hx = ax * level - (ux * uz * rise) / steep;
    hy = ay * level - (uy * uz * rise) / steep;
    hz = steep * rise;
  }
  return { joint: [s[0] + ux * a + hx * h, s[1] + uy * a + hy * h, s[2] + uz * a + hz * h], end, way: [hx, hy, hz] };
}

/**
 * Moves the feet on by a step. Walking, each swings for one half of the legs'
 * clock and stands for the other; running it stands for less, and for a moment
 * neither is down. At rest one is put right at a time, once the body has
 * turned or drifted off it.
 */
function step(world, p, b, low, dt) {
  // Pushed or walking, the feet go the way the body does.
  const vx = p.vx + p.shoveX, vy = p.vy + p.shoveY;
  const c = Math.cos(p.face), s = Math.sin(p.face), go = Math.hypot(vx, vy), walks = p.speed > 0.3 && go > 0.1;
  const long = p.speed > 4 ? 1.25 : p.speed > 1.6 ? 0.8 : 0.55, stands = 1 - 0.5 * clamp((p.speed - 2.5) / 2.5, 0, 1), ahead = walks ? (stands * long * 0.46) / go : 0;
  b.feet.forEach((f, k) => {
    const from = STANCE[0][k], to = STANCE[1][k], at = lerp(from[0], to[0], low), side = lerp(from[1], to[1], low);
    const x = p.x + c * at - s * side + vx * ahead, y = p.y + s * at + c * side + vy * ahead;
    const other = b.feet[1 - k], off = Math.hypot(f.x - x, f.y - y);
    if (dt === 0 || off > 1.8) return void Object.assign(f, { x, y, z: 0, s: -1 });
    // How far through its swing a foot should be: under nought it stands.
    const clock = (((p.phase / Math.PI + k) % 2) + 2) % 2, due = ((clock < 1 ? clock + 2 : clock) - 1 - stands) / (2 - stands);
    if (f.s < 0 && (walks ? due >= 0 && due < 0.8 : off > 0.13 && other.s < 0)) Object.assign(f, { fx: f.x, fy: f.y, s: 0 });
    if (f.s < 0) return;
    f.s = walks ? (due >= 0 ? Math.max(f.s, due) : 1) : f.s + dt / 0.2;
    const q = clamp(f.s, 0, 1), t = lerp(q, smooth(q), 0.5);
    f.x = lerp(f.fx, x, t);
    f.y = lerp(f.fy, y, t);
    // Highest early on, as the heel comes up behind.
    f.z = Math.sin(Math.PI * q ** 0.7) * Math.min(0.36, 0.05 + p.speed * 0.05) * (1 - 0.5 * low);
    if (f.s < 1) return;
    // Down it comes, and the body feels it.
    f.s = -1;
    f.z = 0;
    b.hip.v[2] -= Math.min(0.5, p.speed * 0.09);
    b.neck.v[2] -= Math.min(0.3, p.speed * 0.05);
  });
}

/** How the gun is held for what is being done with it. */
function holding(p, d) {
  switch (p.task?.kind) {
    case 'reload': case 'rack': case 'mode': return d?.long ? OPENED : RAISED;
    case 'check': case 'shells': return d?.action === 'break' || d?.action === 'revolver' ? BROKEN : d?.long ? OPENED : RAISED;
    case 'draw': case 'putAway': case 'take': case 'grip': return SLUNG;
    case 'treat': case 'load': case 'carry': case 'radio': case 'inspect': return LOWERED;
    default: return p.body.after?.kind === 'cycle' ? CYCLED : AIMED;
  }
}

/** A blow of so much speed (m/s) along (dx, dy): the knees give, the chest folds, the gun is knocked off. */
export function jolt(p, dx, dy, v) {
  const b = p.body;
  if (!b) return;
  const side = dy * Math.cos(p.face) - dx * Math.sin(p.face);
  b.hip.v[2] -= v * 0.6;
  b.neck.v[0] += dx * v * 0.9;
  b.neck.v[1] += dy * v * 0.9;
  b.wrench.v[0] += (side > 0 ? 1 : -1) * v * 4;
  b.neck.v[2] -= v * 0.75;
  b.head.v[2] -= v * 0.8;
  b.gun.v[2] -= v * 0.7;
  b.gun.v[3] -= v * 3.2;
  b.gun.v[4] += side * v * 3;
}

/**
 * Places the fifteen capsules and the held thing for how the person stands,
 * `dt` after they were last placed, or at once. A shot's own line, `yaw` and
 * `muzzle`, is not swung about. The fallen dead are placed by their ragdoll.
 */
export function pose(world, p, dt = 0) {
  if (p.ragdoll) return;
  const b = (p.body ??= fresh());
  if (!b.set) dt = 0;
  b.set = true;
  const c = Math.cos(p.face), s = Math.sin(p.face), low = Math.min(1, p.crouch);
  const down = clamp((p.crouch - 1) / 0.6, 0, 1), up = 1 - smooth(clamp((p.crouch - 1) / 0.3, 0, 1));
  const [hipF, hipZ, neckF, shZ, headF, headZ] = carriage(p.crouch);
  const swing = Math.sin(p.phase), pace = Math.min(1, p.speed / 5), lean = p.lean * 0.36, back = p.recoil.back;
  const d = p.hands ? spec(p.hands) : null, t = p.task, u = t ? clamp(t.t / t.time, 0, 1) : 0;

  // What was just finished has a movement of its own after it.
  if (b.last && !t) {
    if (b.last === 'reload' || b.last === 'shells') b.after = { kind: 'bolt', t: 0 };
    if (b.last === 'cook' || b.last === 'toss') b.after = { kind: 'throw', t: 0 };
  } else if (b.last === 'cook' && t.kind !== 'cook') b.after = { kind: 'throw', t: 0 };
  if ((d?.action === 'pump' || d?.action === 'bolt') && (p.hands.next ?? 0) > b.next && dt > 0) b.after = { kind: 'cycle', t: 0 };
  b.next = p.hands?.next ?? 0;
  if (b.after && (b.after.t += dt) > AFTER[b.after.kind]) b.after = null;
  if ((p.hands?.id ?? null) !== b.held) {
    // Fresh from the sling or a pocket: it comes up from there.
    if (p.hands && dt > 0) b.gun.x = [...SLUNG];
    b.held = p.hands?.id ?? null;
  }
  if (t?.kind === 'reload' && t.kind === b.last) {
    if (b.t < 0.4 && u >= 0.4) b.gun.v[2] -= 0.9;
    if (b.t < 0.94 && u >= 0.94) { b.gun.v[2] += 1.4; b.gun.v[3] += 2.5; }
  }
  b.last = t?.kind ?? null;
  b.t = u;

  // The weight is thrown the way the feet are about to go, and back to stop.
  const ease = dt === 0 ? 1 : 1 - Math.exp(-5 * dt);
  b.vx += (p.vx - b.vx) * ease;
  b.vy += (p.vy - b.vy) * ease;
  const tipX = clamp((p.vx - b.vx) * 0.045, -0.16, 0.16) * up, tipY = clamp((p.vy - b.vy) * 0.045, -0.16, 0.16) * up;
  // A crawl is eased into and out of.
  b.crawls = dt === 0 ? 0 : toward(b.crawls, down > 0.5 && p.speed > 0.05 ? 1 : 0, dt * 4);
  const sway = lerp(0.05 * b.crawls, -0.035 * Math.min(1, p.speed / 1.5), up) * swing;
  const bob = up * pace * (-0.025 * Math.cos(2 * p.phase) - 0.045), breath = 0.006 * Math.sin(p.swayT * 1.4);
  // Eyes and shoulders go down to what the hands are at.
  b.bows = dt === 0 ? 0 : toward(b.bows, t && t.kind !== 'cook' && t.kind !== 'toss' ? 1 : 0, dt * 5);
  const bows = smooth(b.bows) * up;
  const off = (f, l, z) => [c * f - s * l + (tipX * z) / 1.4, s * f + c * l + (tipY * z) / 1.4, z];
  /** An offset from the person's place on the ground, a blow's rocking counted: most at the head, not at all at the feet. */
  const real = (o) => {
    const h = clamp(o[2] / 1.6, 0, 1);
    return [p.x + o[0] + p.rock.x * h, p.y + o[1] + p.rock.y * h, Math.max(p.z + 0.05, p.z + o[2])];
  };
  const at = (f, l, z) => real([c * f - s * l, s * f + c * l, z]);
  const ahead = neckF + 0.11 * p.stoop * up;
  const hipO = follow(b.hip, off(hipF, sway - lean * 0.2, hipZ + bob), 420, 0.75, dt);
  const neckO = follow(b.neck, off(ahead + bows * 0.05, sway * 0.4 - lean, shZ + bob * 0.8 + breath - bows * 0.03), 260, 0.6, dt);
  const headO = follow(b.head, off(headF + 0.11 * p.stoop * up + bows * 0.13, sway * 0.2 - lean * 1.15 + bows * 0.03, headZ + bob * 0.5 + breath - bows * 0.09), 240, 0.62, dt);
  const kicked = ([x, y, z], k) => real([x - c * back * k, y - s * back * k, z]);
  const pelvis = real([hipO[0], hipO[1], hipO[2] + 0.04]), neck = kicked(neckO, 0.4), head = kicked(headO, 0.3), parts = p.parts;
  set(parts[0], [head[0], head[1], head[2] - 0.02], [head[0], head[1], head[2] + 0.03], RADII[0]);
  set(parts[1], mix(pelvis, neck, 0.45), mix(pelvis, neck, 0.8), RADII[1]);
  set(parts[2], pelvis, [pelvis[0], pelvis[1], pelvis[2] + 0.02], RADII[2]);

  step(world, p, b, low, dt);
  // The legs go by where the hips have got to, which is later than where they are bound.
  const stands = up * smooth(clamp((hipO[2] - 0.3) / 0.17, 0, 1));
  b.under = dt === 0 ? stands : toward(b.under, stands, dt * 5);
  const under = smooth(b.under), flat = 1 - smooth(clamp((hipO[2] - 0.17) / 0.28, 0, 1));
  for (let k = 0; k < 2; k++) {
    const side = k === 0 ? 1 : -1, f = b.feet[k], draws = Math.max(0, swing * side) * smooth(b.crawls);
    const hip = real([hipO[0] - s * side * 0.1, hipO[1] + c * side * 0.1, hipO[2]]);
    let foot = [f.x, f.y, world.nav.levelAt(f.x, f.y) + 0.07 + f.z];
    if (p.vault) foot = at(-0.12, side * 0.13, 0.34);
    if (under < 1) {
      // Behind the knees, then stretched out; a crawl draws one leg up at a time.
      foot = mix(at(hipF - lerp(0.42, 0.87, flat) + draws * 0.3, side * (0.13 + draws * 0.12), 0.07), foot, under);
    }
    if (p.kick > 0 && k === 1) {
      const q = 1 - p.kick / 0.8, out = q < 0.45 ? smooth(q / 0.45) : smooth((1 - q) / 0.55);
      foot = at(lerp(0.1, 0.9, out), -0.06, lerp(0.35, 0.6, out));
    }
    // Knees go ahead; the back one down to the ground on one knee, both on all fours, out to the side in a crawl
    // and wherever the hips are too low for a knee to go under them.
    const room = smooth(clamp((hipO[2] - 0.25) / 0.2, 0, 1)), out = draws + (1 - room) * 1.5, dip = room * (under * (k === 1 ? -low * 0.9 : 0.2) - (1 - under));
    const { way } = bend(hip, foot, 0.44, 0.45, [c * room - s * side * out, s * room + c * side * out, dip], p.z + 0.08, [-s * side, c * side]);
    // A knee has weight as well: it comes round to where it should point, as the body sees it.
    const knee = b.knees[k], points = [way[0] * c + way[1] * s, way[1] * c - way[0] * s, way[2]], soon = dt === 0 ? 1 : 1 - Math.exp(-10 * dt);
    for (let i = 0; i < 3; i++) knee[i] += (points[i] - knee[i]) * soon;
    const leg = bend(hip, foot, 0.44, 0.45, [c * knee[0] - s * knee[1], s * knee[0] + c * knee[1], knee[2]]);
    const o = 9 + k * 3;
    set(parts[o], hip, leg.joint, RADII[o]);
    set(parts[o + 1], leg.joint, leg.end, RADII[o + 1]);
    set(parts[o + 2], leg.end, [leg.end[0] + c * 0.15, leg.end[1] + s * 0.15, Math.max(p.z + 0.05, leg.end[2] - 0.02)], RADII[o + 2]);
  }

  // The hands: to what is held and what is done with it, or free.
  const h = p.held, belt = at(0.04, 0.33 - lean, Math.max(0.1, shZ - 0.42)), busy = smooth(clamp(p.reachIn, 0, 1));
  // A hand goes out to the ground on the way down to it and up from it.
  b.props = dt === 0 ? 0 : toward(b.props, down > 0 && down < 0.75 ? 1 : 0, dt * 5);
  const floor = smooth(b.props);
  let right, left;
  p.carry = null;
  if (h) {
    const aim = p.aimP + p.recoil.p, slack = 1 - p.ready, two = h.long;
    const yaw = p.face + p.settled + p.recoil.y - slack * 0.5 + (p.melee > 0 ? Math.sin((p.melee / 0.45) * Math.PI) * -1.1 : 0);
    const gz = gunHeight(p) - slack * 0.16, px = ahead - back * 1.4 + (two ? 0.2 : 0.42) - slack * 0.16;
    const line = [Math.cos(yaw) * Math.cos(aim), Math.sin(yaw) * Math.cos(aim), Math.sin(aim)];
    const muzzle = at(px, -0.03 - lean, gz).map((v, i) => v + line[i] * h.barrel);
    // As it is seen: the same, but for what the hands are doing to it.
    const g = follow(b.gun, holding(p, d), 320, 0.62, dt), pitch = clamp(aim + g[3], -1.4, 1.2), face = yaw + g[4];
    let grip = at(px + g[0], -0.03 - lean + g[1], Math.max(0.1, gz + g[2] + slack * up * pace * 0.03 * Math.sin(2 * p.phase)));
    if (t?.kind === 'cook' || t?.kind === 'toss') grip = mix(grip, at(-0.28, -0.32, shZ + 0.22 * up + 0.05), smooth(clamp(u * 1.3, 0, 1)));
    const X = [Math.cos(face) * Math.cos(pitch), Math.sin(face) * Math.cos(pitch), Math.sin(pitch)], cr = Math.cos(g[5]), sr = Math.sin(g[5]);
    const Y0 = [-Math.sin(face), Math.cos(face), 0], Z0 = [-Math.cos(face) * Math.sin(pitch), -Math.sin(face) * Math.sin(pitch), Math.cos(pitch)];
    const Y = Y0.map((v, i) => v * cr + Z0[i] * sr), Z = Z0.map((v, i) => v * cr - Y0[i] * sr);
    const on = (x, y, z) => grip.map((v, i) => v + X[i] * x + Y[i] * y + Z[i] * z);
    const support = two ? on(h.support, 0, -0.04) : on(0.02, 0.05, -0.04);
    right = grip;
    left = support;
    const bolt = on(0.05, 0.03, 0.06), drawn = on(-0.07, 0.03, 0.06);
    let does = null;
    if (t?.kind === 'reload') {
      const x = !two ? -0.015 : h.shape === 'bullpup' ? -0.13 : 0.085, well = on(x, 0.01, -0.09), under = on(x, 0.02, -0.27);
      does = through(u, [[0, support], [0.14, well], [0.32, well], [0.42, under], [0.58, belt], [0.68, belt], [0.88, under], [0.95, well], [1, well]]);
      if (u > 0.64) p.carry = t.next.def;
      else if (t.old && u > 0.4 && u < 0.6 && !t.emergency) p.carry = t.old;
    } else if (t?.kind === 'shells') {
      const port = on(0.07, 0.01, -0.03);
      does = through(u, [[0, port], [0.4, belt], [0.5, belt], [0.85, port], [1, on(0.1, 0.01, -0.01)]]);
      if (u > 0.45 && u < 0.92) p.carry = 'round';
    } else if (t?.kind === 'rack' || t?.kind === 'mode') does = through(u, [[0, support], [0.3, bolt], [0.65, t.kind === 'rack' ? drawn : bolt], [0.75, bolt], [1, support]]);
    else if (t?.kind === 'treat') {
      // Round and round the hurt place.
      const hurt = parts[Math.max(1, PARTS.indexOf(t.wound?.part))], a = t.t * 9;
      does = [(hurt.a[0] + hurt.b[0]) / 2 + Math.cos(a) * 0.07, (hurt.a[1] + hurt.b[1]) / 2 + Math.sin(a) * 0.07, (hurt.a[2] + hurt.b[2]) / 2 + 0.08];
    } else if (t?.kind === 'load') does = mix(belt, on(0.1, 0.03, 0.02), Math.abs(Math.sin(u * Math.PI)));
    else if (t?.kind === 'radio') does = [head[0] - s * 0.17 + c * 0.05, head[1] + c * 0.17 + s * 0.05, head[2] - 0.04];
    else if (t?.target) does = [t.target.x, t.target.y, p.z + 1.15];
    else if (t) does = belt;
    if (does) left = mix(support, does, t.kind === 'reload' || t.kind === 'rack' || t.kind === 'mode' ? 1 : busy);
    else if (b.after?.kind === 'bolt') left = through(b.after.t / AFTER.bolt, [[0, bolt], [0.4, drawn], [0.55, bolt], [1, support]]);
    else if (b.after?.kind === 'cycle') {
      // Worked between shots: the fore-end by the left hand, a bolt by the right.
      const q = clamp((b.after.t / AFTER.cycle - 0.2) / 0.8, 0, 1);
      if (d.action === 'pump') left = on(h.support - 0.13 * Math.sin(Math.PI * q), 0, -0.04);
      else right = through(q, [[0, grip], [0.3, on(0.04, -0.03, 0.05)], [0.55, on(-0.07, -0.03, 0.05)], [0.75, on(0.04, -0.03, 0.05)], [1, grip]]);
    }
    // The free hand hauls a crawl along; between pulls it stays out.
    b.pulls = dt === 0 ? 0 : toward(b.pulls, down > 0.6 && p.speed > 0.05 && !does ? 1 : 0, dt * 3);
    if (b.pulls > 0) left = mix(left, at(0.4 + swing * 0.2, 0.22, 0.07 + Math.max(0, Math.cos(p.phase)) * 0.05), smooth(b.pulls));
    if (floor > 0 && !does) left = mix(left, at(0.32, 0.24, 0.07), floor);
    if (use(p, 'armL') < 0.2) left = at(0.02, 0.24, Math.max(0.08, shZ - 0.5));
    // Where the hands are, should they be empty next.
    for (const [o, v] of [[b.handL, left], [b.handR, right]]) { o.x = [v[0] - p.x, v[1] - p.y, v[2] - p.z]; o.v = [0, 0, 0]; }
    p.hold = { at: grip, dir: X, turn: face, roll: g[5], muzzle, yaw, pitch: aim };
  } else {
    p.hold = null;
    b.gun.x = [...SLUNG];
    const hit = p.melee > 0 ? Math.sin((p.melee / 0.45) * Math.PI) * 0.4 : 0, arms = Math.cos(p.phase) * (0.06 + 0.2 * pace) * Math.min(1, p.speed / 1.5);
    const free = (side) => {
      if (p.grip) return [0.44, side * 0.22, shZ - 0.55];
      if (p.surrendered) return [0.08, side * 0.27, shZ + 0.33];
      if (down > 0.5) return [0.42 + side * swing * 0.18, side * 0.22, 0.07];
      // Swung against the legs, and bent in a run.
      return [0.06 + 0.2 * p.stoop + side * arms + hit, side * (0.26 - 0.05 * p.stoop), shZ - 0.54 + 0.26 * p.stoop + hit];
    };
    const [rf, rl, rz] = free(-1), [lf, ll, lz] = free(1);
    right = real(follow(b.handR, off(rf, rl, Math.max(0.07, rz)), 220, 0.55, dt));
    left = real(follow(b.handL, off(lf, ll, Math.max(0.07, lz)), 220, 0.55, dt));
    if (floor > 0) { right = mix(right, at(0.32, -0.24, 0.07), floor); left = mix(left, at(0.32, 0.24, 0.07), floor); }
    if (t && !p.surrendered) left = mix(left, t.target ? [t.target.x, t.target.y, p.z + 1.15] : belt, busy);
    const held = p.grip?.body !== undefined && world.person(p.grip.body);
    if (held) left = right = held.ragdoll?.at[p.grip.joint] ?? [held.x, held.y, held.z + 0.6];
    if (b.after?.kind === 'throw') right = mix(at(0.5, 0, shZ + 0.05), right, smooth(b.after.t / AFTER.throw));
  }
  // The shoulders turn against the hips.
  const twist = 0.05 * Math.cos(p.phase) * Math.min(1, p.speed / 2) * (h ? 0.5 : 1) + 0.19 * Math.sin(clamp(follow(b.wrench, [0], 170, 0.5, dt)[0], -0.9, 0.9)) + 0.06 * bows;
  for (let k = 0; k < 2; k++) {
    const side = k === 0 ? 1 : -1, from = [neck[0] - s * side * 0.19 + c * side * twist, neck[1] + c * side * 0.19 + s * side * twist, neck[2]];
    const arm = bend(from, k === 0 ? left : right, 0.3, 0.28, [-s * side * 0.6, c * side * 0.6, -1]);
    const o = 3 + k * 3;
    set(parts[o], from, arm.joint, RADII[o]);
    set(parts[o + 1], arm.joint, arm.end, RADII[o + 1]);
    set(parts[o + 2], arm.end, arm.end, RADII[o + 2]);
  }
}
