// Small numeric helpers shared by the simulation and the picture.

const TAU = Math.PI * 2;
export const G = 9.80665;

export const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (t) => {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
};

/** The signed turn from angle `a` to angle `b`, in (-PI, PI]. */
export function turn(a, b) {
  let d = (b - a) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d <= -Math.PI) d += TAU;
  return d;
}

/** Moves `v` toward `to` by at most `by`. */
export function toward(v, to, by) {
  return v < to ? Math.min(to, v + by) : Math.max(to, v - by);
}

/** How far apart two things stand on the ground (m). */
export const apart = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

/**
 * The first distance along a ray at which it enters the capsule a-b of radius
 * r, or -1. `d` must be a unit vector.
 */
export function rayCapsule(ox, oy, oz, dx, dy, dz, a, b, r) {
  const bax = b[0] - a[0], bay = b[1] - a[1], baz = b[2] - a[2];
  const oax = ox - a[0], oay = oy - a[1], oaz = oz - a[2];
  const baba = bax * bax + bay * bay + baz * baz;
  const bard = bax * dx + bay * dy + baz * dz;
  const baoa = bax * oax + bay * oay + baz * oaz;
  const rdoa = dx * oax + dy * oay + dz * oaz;
  const oaoa = oax * oax + oay * oay + oaz * oaz;
  const qa = baba - bard * bard;
  let y = baoa;
  if (qa > 1e-9) {
    const qb = baba * rdoa - baoa * bard;
    const qc = baba * oaoa - baoa * baoa - r * r * baba;
    const h = qb * qb - qa * qc;
    if (h < 0) return -1;
    const t = (-qb - Math.sqrt(h)) / qa;
    y = baoa + t * bard;
    if (y > 0 && y < baba) return t >= 0 ? t : inside(oax, oay, oaz, bax, bay, baz, baba, r) ? 0 : -1;
  }
  const end = y <= 0 ? a : b;
  const cx = ox - end[0], cy = oy - end[1], cz = oz - end[2];
  const pb = dx * cx + dy * cy + dz * cz;
  const pc = cx * cx + cy * cy + cz * cz - r * r;
  const ph = pb * pb - pc;
  if (ph < 0) return -1;
  const t = -pb - Math.sqrt(ph);
  return t >= 0 ? t : pc <= 0 ? 0 : -1;
}

function inside(px, py, pz, bx, by, bz, bb, r) {
  const h = bb > 0 ? clamp((px * bx + py * by + pz * bz) / bb, 0, 1) : 0;
  return (px - bx * h) ** 2 + (py - by * h) ** 2 + (pz - bz * h) ** 2 <= r * r;
}

/** How far the point p is from the segment a-b (2D). */
export function pointSegment(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const l = dx * dx + dy * dy;
  const t = l > 0 ? clamp(((px - ax) * dx + (py - ay) * dy) / l, 0, 1) : 0;
  return Math.hypot(px - ax - dx * t, py - ay - dy * t);
}
