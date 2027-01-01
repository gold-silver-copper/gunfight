// People, guns and small things as boxes of colour, placed over the capsules
// the simulation poses.

import { spec } from '../data/catalogue.js';
import { rgb } from './gl.js';

/** Cached colours, since every frame asks for the same few. */
const memo = new Map();
export const tint = (hex) => {
  let c = memo.get(hex);
  if (!c) memo.set(hex, (c = rgb(hex)));
  return c;
};
const shade = (c, k) => [c[0] * k, c[1] * k, c[2] * k];

const norm = (v) => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};

/** An upright-ish frame: z along the part, x as near `ahead` as it can be. */
function frame(a, b, ahead) {
  let z = [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  z = Math.hypot(...z) < 0.02 ? [0, 0, 1] : norm(z);
  const d = ahead[0] * z[0] + ahead[1] * z[1] + ahead[2] * z[2];
  let x = [ahead[0] - z[0] * d, ahead[1] - z[1] * d, ahead[2] - z[2] * d];
  if (Math.hypot(...x) < 0.1) x = Math.abs(z[0]) < 0.9 ? [1 - z[0] * z[0], -z[0] * z[1], -z[0] * z[2]] : [-z[1] * z[0], 1 - z[1] * z[1], -z[1] * z[2]];
  x = norm(x);
  return { x, y: [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]], z };
}

const from = (o, f, x, y, z) => [o[0] + f.x[0] * x + f.y[0] * y + f.z[0] * z, o[1] + f.x[1] * x + f.y[1] * y + f.z[1] * z, o[2] + f.x[2] * x + f.y[2] * y + f.z[2] * z];
const PATTERNS = { plain: 0, camo: 1, check: 2, hivis: 3, cap: 0, brim: 0, beanie: 0, hard: 0 };

/** What a person looks like from what they wear, worked out when it changes. */
export function dressed(p) {
  const key = `${Object.values(p.worn).map((i) => i.id).join()}|${p.state}|${Object.values(p.look).join()}`;
  if (p.dress?.key === key) return p.dress;
  const worn = (slot) => (p.worn[slot] ? spec(p.worn[slot]) : null);
  const skin = tint(p.look.skin ?? '#c59a6d');
  const colour = (d, other) => (d ? tint(d.colour) : other);
  const coat = worn('coat'), top = worn('top'), under = worn('under'), legs = worn('legs');
  const sleeve = coat && coat.id !== 'clothing.hivis' && coat.id !== 'clothing.vest_tan' ? coat : top ?? null;
  p.dress = {
    key, skin, hair: tint(p.look.hair ?? '#33221a'),
    style: p.look.style === 0 ? 'shaved' : p.look.style ?? 'short', beard: p.look.beard ?? 'none', eyes: tint(p.look.eyes ?? '#3b2314'),
    chest: colour(coat ?? top ?? under, skin), chestP: PATTERNS[(coat ?? top)?.look] ?? 0,
    arm: colour(sleeve, skin), armP: PATTERNS[sleeve?.look] ?? 0, bareArm: !sleeve,
    leg: colour(legs, skin), legP: PATTERNS[legs?.look] ?? 0, foot: colour(worn('feet'), skin), hand: colour(worn('hands'), skin),
    vest: worn('vest'), carrier: worn('carrier'), rig: worn('rig'), pack: worn('pack'), head: worn('head'), face: worn('face'), hat: worn('hat'), band: worn('band'), ears: worn('ears'), tape: worn('tape'),
  };
  return p.dress;
}

/** What a cut has besides the hair that covers the head: [x, y, z, half sizes]. `behind` shows under a cap too. */
const HAIRCUTS = {
  long: { behind: [[-0.12, 0, -0.06, 0.05, 0.1, 0.13], [-0.03, 0.1, -0.06, 0.06, 0.022, 0.1], [-0.03, -0.1, -0.06, 0.06, 0.022, 0.1]] },
  mohawk: { over: [[-0.03, 0, 0.12, 0.13, 0.026, 0.055]] },
  ponytail: { behind: [[-0.17, 0, 0.04, 0.04, 0.035, 0.035], [-0.22, 0, -0.04, 0.03, 0.03, 0.09]] },
  bun: { over: [[-0.12, 0, 0.12, 0.055, 0.055, 0.045]] },
  curly: { over: [[-0.045, 0, 0.07, 0.125, 0.105, 0.09], [-0.045, 0, 0.07, 0.09, 0.145, 0.09]] },
  swept: { over: [[0.02, 0.03, 0.12, 0.085, 0.07, 0.03], [0.07, 0.055, 0.1, 0.045, 0.045, 0.03]] },
};
/** Boxes on the lower face: [x, z, half sizes]. */
const WHISKERS = {
  stubble: [[0.07, -0.055, 0.068, 0.078, 0.038]], moustache: [[0.135, -0.022, 0.014, 0.042, 0.011]],
  beard: [[0.08, -0.07, 0.075, 0.08, 0.045], [0.135, -0.022, 0.014, 0.042, 0.011]],
  'long beard': [[0.08, -0.07, 0.075, 0.08, 0.045], [0.115, -0.15, 0.05, 0.055, 0.06], [0.135, -0.022, 0.014, 0.042, 0.011]],
};

/**
 * Draws one person: a few bold shapes that read from above. `q` is where each
 * part is just now, `face` which way they face, `put` adds a box; with
 * `more.near` the eyes are as they are from in front, not from above.
 */
export function person(p, { q, face }, put, more) {
  const d = dressed(p);
  const c = Math.cos(face), s = Math.sin(face), ahead = [c, s, 0];
  const flat = { x: ahead, y: [-s, c, 0], z: [0, 0, 1] };
  const m = (pattern = 0) => ({ ...more, pattern });
  const limb = (i, colour, w, pattern = 0) => {
    const { a, b } = q[i], f = frame(a, b, ahead);
    put([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], [w, w, Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) / 2 + w * 0.5], f, colour, m(pattern));
    return f;
  };
  for (const k of [9, 12]) {
    limb(k, d.leg, 0.085, d.legP);
    limb(k + 1, shade(d.leg, 0.86), 0.07, d.legP);
    const t = q[k + 2];
    put([(t.a[0] + t.b[0]) / 2, (t.a[1] + t.b[1]) / 2, (t.a[2] + t.b[2]) / 2], [0.13, 0.06, 0.05], flat, shade(d.foot, 0.9), m());
  }
  const tor = q[1], spine = frame(tor.b, q[2].a, ahead);
  const mid = [(tor.a[0] + tor.b[0]) / 2, (tor.a[1] + tor.b[1]) / 2, (tor.a[2] + tor.b[2]) / 2];
  // The trunk: rounded shoulders, then the one thing worn over it that shows.
  put(q[2].a, [0.12, 0.16, 0.12], spine, d.leg, m(d.legP));
  put(mid, [0.13, 0.19, 0.22], spine, d.chest, m(d.chestP));
  put(from(mid, spine, 0, 0, 0.08), [0.095, 0.245, 0.13], spine, d.chest, m(d.chestP));
  const over = d.carrier ?? d.vest ?? d.rig;
  if (over) put(from(mid, spine, 0.02, 0, 0.05), [0.15, 0.13, 0.185], spine, tint(over.colour), m());
  if (d.pack) put(from(mid, spine, -0.2, 0, 0.02), [0.1, 0.15, 0.18], spine, tint(d.pack.colour), m());
  for (const k of [3, 6]) {
    limb(k, d.arm, 0.065, d.armP);
    const f = limb(k + 1, d.bareArm ? d.skin : shade(d.arm, 0.9), 0.055, d.armP);
    if (d.band && k === 3) put(q[k].b, [0.072, 0.072, 0.05], f, tint(d.band.colour), { ...more, glow: 0.35 });
    put(q[k + 2].a, [0.05, 0.05, 0.05], f, d.hand, m());
  }
  // The head: an eight-sided blot, its front edge skin so it shows a facing.
  const h = q[0].b, f = p.ragdoll ? frame(h, tor.b, ahead) : flat;
  const cap = d.head ?? d.hat, top = cap ? tint(cap.colour) : d.style === 'shaved' || d.style === 'mohawk' ? d.skin : d.hair;
  put(from(h, f, 0.05, 0, 0), [0.085, 0.075, 0.09], f, d.face ? tint(d.face.colour) : d.skin, m());
  // A cap comes down to the brow; hair leaves more of it to be seen.
  const brow = cap ? 0 : 0.03;
  put(from(h, f, -0.02 - brow / 2, 0, 0.05), [0.12 - brow / 2, 0.085, 0.075], f, top, m());
  put(from(h, f, -0.02 - brow / 2, 0, 0.05), [0.085, 0.12, 0.075], f, top, m());
  for (const [x, y, z, ...half] of [...(HAIRCUTS[d.style]?.behind ?? []), ...((!cap && HAIRCUTS[d.style]?.over) || [])]) put(from(h, f, x, y, z), half, f, shade(d.hair, 0.92), m());
  if (!d.face) {
    for (const [x, z, ...half] of WHISKERS[d.beard] ?? []) put(from(h, f, x, 0, z), half, f, d.beard === 'stubble' ? d.skin.map((v, i) => v * 0.68 + d.hair[i] * 0.32) : shade(d.hair, 0.85), m());
    if (more.near) {
      put(from(h, f, 0.14, 0, -0.004), [0.012, 0.012, 0.02], f, shade(d.skin, 1.04), m());
      put(from(h, f, 0.133, 0, -0.046), [0.005, 0.03, 0.006], f, [d.skin[0] * 0.68, d.skin[1] * 0.5, d.skin[2] * 0.5], m());
    }
    for (const y of [-0.036, 0.036]) {
      if (more.near) {
        put(from(h, f, 0.131, y, 0.012), [0.006, 0.02, 0.012], f, [0.95, 0.95, 0.93], m());
        put(from(h, f, 0.134, y, 0.012), [0.006, 0.009, 0.012], f, d.eyes, m());
        put(from(h, f, 0.134, y, 0.038), [0.006, 0.023, 0.006], f, shade(d.hair, 0.7), m());
      } else put(from(h, f, 0.12, y, 0.085), [0.018, 0.015, 0.012], f, d.eyes, m());
    }
  }
  if (cap && cap.look !== 'beanie') put(from(h, f, -0.02, 0, 0.12), [0.05, 0.05, 0.02], f, shade(top, 1.25), m());
  if (d.hat?.look === 'cap') put(from(h, f, 0.13, 0, 0.05), [0.045, 0.065, 0.02], f, shade(top, 0.8), m());
}

const STEEL = [0.17, 0.18, 0.19], DARK = [0.1, 0.105, 0.11], WOOD = [0.42, 0.28, 0.17], TAN = [0.45, 0.4, 0.3];

/** A magazine as it sits under a gun, `x` along it. */
function feed(box, d, x, colour) {
  if (d.cells[0] > 1) box(x, 0, -0.06, 0.055, 0.05, 0.055, colour);
  else box(x + 0.008, 0, -0.05 - d.rounds * 0.0006, 0.022, 0.012, 0.045 + d.rounds * 0.0008, colour);
}

/** What the free hand brings to a gun: a magazine, or a round. */
export function fresh(what, at, f, put, more) {
  // A little light on it, or it is lost against the clothes.
  const box = (x, y, z, hx, hy, hz, colour) => put(from(at, f, x, y, z), [hx, hy, hz], f, colour, { ...more, glow: 0.25 });
  if (what === 'round') box(0.03, 0, 0.03, 0.035, 0.013, 0.013, [0.93, 0.74, 0.32]);
  else {
    const d = spec({ def: what });
    feed((x, y, z, ...rest) => box(x, y, z + 0.08, ...rest), d, 0, shade(tint(d.colour ?? KIND_COLOURS.magazine), 2));
  }
}

/**
 * Draws a gun with its grip at `at`, bore along `f.x`. Lengths come from the
 * gun's own figures, so a carbine is drawn shorter than a rifle.
 */
export function gun(item, at, f, put, more) {
  const d = spec(item), L = d.length;
  const old = d.tags.includes('old') || (d.tags.includes('civ') && d.long);
  const furniture = old ? WOOD : d.tier > 3 ? TAN : DARK;
  const box = (x, y, z, hx, hy, hz, colour) => put(from(at, f, x, y, z), [hx, hy, hz], f, colour, more);
  const { muzzle, top, under, side } = item.parts;
  let tip;
  if (d.cls === 'pistol' || d.cls === 'revolver') {
    tip = L * 0.8;
    box(tip * 0.5 - 0.02, 0, 0.045, tip * 0.5 + 0.02, 0.014, 0.018, STEEL);
    box(-0.015, 0, -0.02, 0.022, 0.014, 0.05, furniture);
    box(tip * 0.4, 0, 0.018, tip * 0.36, 0.012, 0.01, DARK);
    if (d.cls === 'revolver') box(0.045, 0, 0.035, 0.026, 0.026, 0.026, STEEL);
  } else {
    const bull = d.shape === 'bullpup', stock = bull ? L * 0.28 : L * 0.34;
    tip = L - stock;
    const body = Math.min(0.17, L * 0.18);
    box(0.02, 0, 0.03, body, 0.021, 0.032, STEEL);
    if (d.shape !== 'sawn') {
      box(-stock * 0.62, 0, 0.012, stock * 0.42, 0.018, bull ? 0.05 : 0.026, furniture);
      box(-stock * 0.94, 0, -0.01, 0.022, 0.02, 0.052, shade(furniture, 0.8));
    }
    box(body + (tip - body) * 0.32, 0, 0.03, (tip - body) * 0.34, 0.022, 0.026, furniture);
    box(body + (tip - body) * 0.72, 0, 0.034, (tip - body) * 0.32, 0.01, 0.01, STEEL);
    box(-0.02, 0, -0.035, 0.018, 0.015, 0.04, DARK);
    if (d.cls === 'shotgun') box(body + (tip - body) * 0.5, 0, 0.008, (tip - body) * 0.48, 0.011, 0.011, STEEL);
    const { mag } = item;
    if (mag) {
      feed(box, spec(mag), bull ? -0.13 : 0.085, old ? shade(WOOD, 0.7) : DARK);
    }
    if (d.shape === 'scoped' && !top) scope(box, 0.15);
    if (d.shape === 'belt') box(tip * 0.8, 0, -0.02, 0.09, 0.05, 0.008, STEEL);
  }
  if (d.quiet) box(tip * 0.8, 0, 0.034, tip * 0.24, 0.02, 0.02, DARK);
  if (muzzle) {
    const quiet = spec(muzzle).does.quiet;
    box(tip + (quiet ? 0.08 : 0.02), 0, d.long ? 0.034 : 0.045, quiet ? 0.085 : 0.025, quiet ? 0.019 : 0.014, quiet ? 0.019 : 0.014, DARK);
  }
  if (top) {
    if (spec(top).does.zoom) scope(box, 0.1);
    else {
      box(0.02, 0, d.long ? 0.082 : 0.075, 0.028, 0.017, 0.02, DARK);
      box(0.048, 0, d.long ? 0.086 : 0.079, 0.002, 0.01, 0.01, [0.75, 0.12, 0.1]);
    }
  }
  if (under) box(tip * 0.55, 0, -0.03, 0.013, 0.013, 0.04, DARK);
  if (side) box(tip * 0.62, -0.032, 0.03, 0.035, 0.012, 0.012, DARK);
}

function scope(box, x) {
  box(x - 0.08, 0, 0.09, 0.1, 0.014, 0.014, DARK);
  box(x + 0.02, 0, 0.09, 0.02, 0.022, 0.022, DARK);
  box(x + 0.042, 0, 0.09, 0.002, 0.017, 0.017, [0.3, 0.5, 0.62]);
}

const KIND_COLOURS = { ammo: '#b98a3e', magazine: '#24282b', part: '#2c3033', phone: '#1b2024', salvage: '#8b8f92' };

/** A tin lying on its side, its label in one colour and what is pictured on it in another. */
const tin = (label, what) => [[0, 0, 0.03, 0.038, 0.05, 0.028, '#a9adb0'], [0, 0, 0.032, 0.039, 0.036, 0.029, label], [0, 0, 0.062, 0.02, 0.016, 0.002, what]];
/** A bag, sealed along the top. */
const bag = (colour, what) => [[0, -0.004, 0.02, 0.042, 0.046, 0.018, colour], [0, 0.05, 0.02, 0.042, 0.007, 0.008, '#d8d2c0'], [0, -0.008, 0.039, 0.024, 0.018, 0.002, what]];
/** A cross, over whatever it is on. */
const cross = (colour, z, size = 0.028) => [[0, 0, z, size, size * 0.32, 0.002, colour], [0, 0, z, size * 0.32, size, 0.002, colour]];
const RED = '#b32222', PALE = '#efece2';
/** What each food and each thing of a doctor's looks like, as boxes: middle, half sizes and colour. */
export const LOOKS = {
  bandage: [[0, 0, 0.022, 0.05, 0.036, 0.02, PALE], ...cross(RED, 0.044)],
  gauze: [[0, 0, 0.03, 0.03, 0.045, 0.03, '#f4f2ea'], [0, 0, 0.061, 0.012, 0.045, 0.002, '#d5d1c2'], [0.036, -0.03, 0.01, 0.01, 0.015, 0.006, '#f4f2ea']],
  field_dressing: [[0, 0, 0.022, 0.05, 0.036, 0.02, '#6d7350'], ...cross(PALE, 0.044)],
  hemostatic: [[0, 0, 0.018, 0.046, 0.044, 0.016, '#2f6f78'], [0, 0.032, 0.035, 0.046, 0.007, 0.002, PALE], ...cross(PALE, 0.036, 0.02)],
  hemostat_gauze: [[0, 0, 0.018, 0.046, 0.044, 0.016, '#3a3f44'], [0, 0.032, 0.035, 0.046, 0.007, 0.002, '#e08a2a'], ...cross('#e08a2a', 0.036, 0.02)],
  tourniquet: [[0, 0, 0.012, 0.052, 0.013, 0.01, '#1f2326'], [0, 0.026, 0.012, 0.052, 0.009, 0.01, '#1f2326'], [0.02, 0.012, 0.028, 0.009, 0.046, 0.007, '#d9661f']],
  medkit: [[0, 0, 0.03, 0.1, 0.08, 0.03, '#a32626'], [0, 0.088, 0.03, 0.035, 0.008, 0.012, '#5c1717'], ...cross(PALE, 0.062, 0.045)],
  trauma_kit: [[0, 0, 0.03, 0.1, 0.085, 0.03, '#39402f'], [0, 0.093, 0.03, 0.035, 0.008, 0.012, '#1f241a'], [0, 0.05, 0.062, 0.1, 0.006, 0.002, '#1f241a'], ...cross(RED, 0.062, 0.042)],
  antiseptic: [[0, -0.01, 0.03, 0.03, 0.042, 0.03, '#7a4a22'], [0, 0.042, 0.03, 0.013, 0.014, 0.013, '#e8e6df'], [0, -0.012, 0.061, 0.03, 0.02, 0.002, PALE], [0, -0.012, 0.064, 0.01, 0.01, 0.002, '#3f7a4a']],
  antibiotics: [[0, -0.008, 0.03, 0.028, 0.038, 0.028, '#e07b2a'], [0, 0.038, 0.03, 0.03, 0.012, 0.03, '#f4f2ea'], [0, -0.01, 0.059, 0.028, 0.016, 0.002, '#f4f2ea']],
  canned: tin('#3f7a4a', '#b5542c'), soup: tin('#b8362c', '#f0e2c0'), meat: tin('#2f4f86', '#d98a7a'), peaches: tin('#e0a030', '#f4d27a'),
  trail_mix: bag('#6a8f3c', '#a8743c'), jerky: bag('#5a2a22', '#a04a34'),
  water: [[0, -0.01, 0.035, 0.034, 0.085, 0.034, '#8fc3dc'], [0, 0.085, 0.035, 0.016, 0.014, 0.016, '#8fc3dc'], [0, 0.104, 0.035, 0.018, 0.009, 0.018, '#f2f4f5'], [0, -0.01, 0.07, 0.034, 0.024, 0.002, '#2f6fb0']],
  cola: [[0, 0, 0.03, 0.032, 0.056, 0.03, '#b9bdc0'], [0, 0, 0.032, 0.033, 0.046, 0.03, '#c02a26'], [0, 0, 0.063, 0.007, 0.046, 0.002, '#f2efe8']],
  juice: [[0, -0.01, 0.04, 0.042, 0.08, 0.04, '#e58a2a'], [0, 0.083, 0.04, 0.042, 0.013, 0.02, '#f2efe8'], [0.016, 0.1, 0.04, 0.012, 0.008, 0.012, '#3f7a4a'], [0, -0.02, 0.081, 0.024, 0.024, 0.002, '#f4d27a']],
  chocolate: [[0, 0, 0.012, 0.03, 0.056, 0.01, '#5a3424'], [0, 0.046, 0.013, 0.031, 0.012, 0.011, '#c9ccd0'], [0, -0.01, 0.023, 0.022, 0.014, 0.002, '#e0b13e']],
  crackers: [[0, 0, 0.025, 0.05, 0.036, 0.024, '#d9b25a'], [0, 0.022, 0.026, 0.051, 0.01, 0.025, '#a33a2a'], [0, -0.01, 0.05, 0.016, 0.014, 0.002, '#f0dca8']],
  ration: [[0, 0, 0.03, 0.05, 0.085, 0.028, '#6b6a48'], [0, 0.02, 0.059, 0.034, 0.03, 0.002, '#cdbf94'], [0, -0.05, 0.059, 0.034, 0.006, 0.002, '#2c2f26']],
};

/** Anything but a gun, lying or held: a small box or two that says what it is. */
export function thing(item, at, f, put, more) {
  const d = spec(item);
  const box = (x, y, z, hx, hy, hz, colour, extra) => put(from(at, f, x, y, z), [hx, hy, hz], f, colour, extra ? { ...more, ...extra } : more);
  const c = tint(d.colour ?? KIND_COLOURS[d.kind] ?? '#7a7f83');
  switch (d.kind) {
    case 'grenade':
      box(0, 0, 0.035, 0.032, 0.03, 0.032, c);
      box(0.03, 0, 0.05, 0.012, 0.01, 0.012, STEEL);
      break;
    case 'magazine':
      if (d.cells[0] > 1) box(0, 0, 0.05, 0.07, 0.07, 0.05, c);
      else box(0, 0, 0.015, 0.075, 0.022, 0.014, c);
      break;
    case 'ammo':
      box(0, 0, 0.025, 0.05, 0.035, 0.024, [0.45, 0.38, 0.24]);
      box(0, 0, 0.052, 0.035, 0.022, 0.005, c);
      break;
    case 'armour':
    case 'carry':
    case 'clothing':
      box(0, 0, 0.06, 0.04 + d.cells[0] * 0.045, 0.04 + d.cells[1] * 0.04, d.kind === 'clothing' ? 0.025 : 0.06, c);
      if (d.kind === 'carry') box(0, 0.02, 0.125, 0.05, 0.05, 0.01, shade(c, 0.75));
      break;
    case 'melee':
    {
      const l = d.length, at = l - 0.14, WOOD = [0.62, 0.45, 0.28], [, name] = d.id.split('.');
      if (d.edge === 'stab' || ['machete', 'sword', 'cleaver'].includes(name)) {
        box(0, 0, 0.02, 0.06, 0.018, 0.018, [0.16, 0.14, 0.13]);
        box(l / 2, 0, 0.02, l / 2 - 0.04, name === 'cleaver' ? 0.045 : 0.02, 0.006, STEEL);
      } else box(l / 2 - 0.1, 0, 0.02, l / 2, name === 'bat' ? 0.03 : 0.017, 0.02, ['pipe', 'crowbar', 'wrench'].includes(name) ? STEEL : WOOD);
      if (['hatchet', 'fire_axe'].includes(name)) box(at, 0.05, 0.02, 0.05, 0.07, 0.014, name === 'fire_axe' ? [0.7, 0.16, 0.12] : STEEL);
      if (['hammer', 'sledge'].includes(name)) box(at, 0, 0.02, name === 'sledge' ? 0.06 : 0.03, name === 'sledge' ? 0.11 : 0.06, name === 'sledge' ? 0.05 : 0.025, STEEL);
      if (['shovel', 'pan'].includes(name)) box(at, 0, 0.02, 0.1, 0.09, 0.012, STEEL);
      if (name === 'wrench') box(at, 0.02, 0.02, 0.04, 0.045, 0.02, STEEL);
    }
      break;
    case 'food':
    case 'medical':
      for (const [x, y, z, hx, hy, hz, colour] of LOOKS[d.id.split('.')[1]]) box(x, y, z, hx, hy, hz, tint(colour));
      break;
    default:
      box(0, 0, 0.03, 0.05, 0.035, 0.03, c);
  }
}

export { frame, from, shade };
