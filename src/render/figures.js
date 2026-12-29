// People, guns and small things as boxes of colour, placed over the capsules
// the simulation poses.

import { ITEMS } from '../data/catalogue.js';
import { rgb } from './gl.js';

const SKIN = 'skin';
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
export function dressed(world, p) {
  const key = `${Object.values(p.worn).join()}|${p.state}`;
  if (p.dress?.key === key) return p.dress;
  const worn = (slot) => {
    const i = p.worn[slot] && world.items.get(p.worn[slot]);
    return i ? ITEMS.get(i.def) : null;
  };
  const skin = tint(p.look.skin ?? '#c59a6d');
  const colour = (d, other) => (d ? tint(d.colour) : other);
  const coat = worn('coat'), top = worn('top'), under = worn('under'), legs = worn('legs');
  const sleeve = coat && coat.id !== 'clothing.hivis' && coat.id !== 'clothing.vest_tan' ? coat : top ?? null;
  p.dress = {
    key, skin, hair: tint(p.look.hair ?? '#33221a'), style: p.look.style ?? 0,
    chest: colour(coat ?? top ?? under, skin), chestP: PATTERNS[(coat ?? top)?.look] ?? 0,
    arm: colour(sleeve, skin), armP: PATTERNS[sleeve?.look] ?? 0, bareArm: !sleeve,
    leg: colour(legs, skin), legP: PATTERNS[legs?.look] ?? 0, foot: colour(worn('feet'), skin), hand: colour(worn('hands'), skin),
    vest: worn('vest'), carrier: worn('carrier'), rig: worn('rig'), pack: worn('pack'), head: worn('head'), face: worn('face'), hat: worn('hat'), band: worn('band'), ears: worn('ears'), tape: worn('tape'),
  };
  return p.dress;
}

/** Draws one person. `put(centre, half, frame, colour, more)` adds a box. */
export function person(world, p, put, more) {
  const d = dressed(world, p), q = p.parts;
  const c = Math.cos(p.face), s = Math.sin(p.face);
  const ahead = [c, s, 0];
  const m = (pattern = 0) => ({ ...more, pattern });
  const limb = (i, colour, w, pattern, over = 0.01) => {
    const part = q[i], f = frame(part.a, part.b, ahead);
    const mid = [(part.a[0] + part.b[0]) / 2, (part.a[1] + part.b[1]) / 2, (part.a[2] + part.b[2]) / 2];
    const l = Math.hypot(part.a[0] - part.b[0], part.a[1] - part.b[1], part.a[2] - part.b[2]) / 2;
    put(mid, [w, w, l + over], f, colour, m(pattern));
    return { mid, f, l };
  };
  // Legs and boots, pelvis, then the trunk and what is worn over it.
  for (const k of [9, 12]) {
    limb(k, d.leg, 0.075, d.legP, 0.03);
    limb(k + 1, shade(d.leg, 0.94), 0.06, d.legP, 0.02);
    const ft = q[k + 2];
    const f = { x: ahead, y: [-s, c, 0], z: [0, 0, 1] };
    const mid = [(ft.a[0] + ft.b[0]) / 2, (ft.a[1] + ft.b[1]) / 2, (ft.a[2] + ft.b[2]) / 2];
    put(mid, [0.12, 0.05, 0.05], f, d.foot, m());
  }
  const pel = q[2], tor = q[1], spine = frame(tor.b, pel.a, ahead);
  put([pel.a[0], pel.a[1], pel.a[2]], [0.105, 0.15, 0.1], spine, shade(d.leg, 0.9), m(d.legP));
  const tm = [(tor.a[0] + tor.b[0]) / 2, (tor.a[1] + tor.b[1]) / 2, (tor.a[2] + tor.b[2]) / 2];
  put(tm, [0.115, 0.185, 0.22], spine, d.chest, m(d.chestP));
  if (d.vest) put(tm, [0.135, 0.175, 0.17], spine, tint(d.vest.colour), m());
  if (d.carrier) {
    const k = tint(d.carrier.colour);
    put(from(tm, spine, 0.135, 0, 0.02), [0.03, 0.14, 0.15], spine, k, m());
    put(from(tm, spine, -0.135, 0, 0.02), [0.03, 0.14, 0.15], spine, k, m());
    put(from(tm, spine, 0, 0.12, 0.2), [0.14, 0.025, 0.025], spine, shade(k, 0.8), m());
    put(from(tm, spine, 0, -0.12, 0.2), [0.14, 0.025, 0.025], spine, shade(k, 0.8), m());
  }
  if (d.rig) {
    const k = tint(d.rig.colour), low = d.rig.id.includes('belt') || d.rig.id.includes('hip') || d.rig.id.includes('dropleg');
    const z = low ? -0.24 : -0.08, x = d.carrier ? 0.185 : 0.14;
    for (const y of [-0.12, -0.04, 0.04, 0.12]) put(from(tm, spine, x, y, z), [0.028, 0.034, 0.06], spine, shade(k, y < 0 ? 1.05 : 0.92), m());
    put(from(tm, spine, 0, 0, z - 0.01), [0.13, 0.19, 0.02], spine, shade(k, 0.75), m());
  }
  if (d.pack) {
    const big = Math.min(0.13, 0.05 + d.pack.grids[0][0] * d.pack.grids[0][1] * 0.0022);
    put(from(tm, spine, -0.15 - big, 0, 0.02), [big, 0.13 + big * 0.2, 0.16 + big * 0.5], spine, tint(d.pack.colour), m());
    put(from(tm, spine, -0.15 - big * 1.6, 0, 0.1), [big * 0.7, 0.1, 0.05], spine, shade(tint(d.pack.colour), 0.8), m());
  }
  for (const k of [3, 6]) {
    const up = limb(k, d.arm, 0.052, d.armP, 0.03);
    limb(k + 1, d.bareArm ? d.skin : shade(d.arm, 0.95), 0.044, d.armP, 0.01);
    if (d.band && k === 3) put(up.mid, [0.06, 0.06, 0.035], up.f, tint(d.band.colour), { ...more, pattern: 0, glow: 0.05 });
    if (d.tape && k === 6) put(up.mid, [0.058, 0.058, 0.02], up.f, tint(d.tape.colour), m());
    const h = q[k + 2].a;
    put(h, [0.045, 0.04, 0.045], up.f, d.hand, m());
  }
  head(p, d, put, m, more);
}

function head(p, d, put, m, more) {
  const q = p.parts[0];
  const c = Math.cos(p.face), s = Math.sin(p.face);
  const f = p.ragdoll ? frame(q.b, p.parts[1].b, [c, s, 0]) : { x: [c, s, 0], y: [-s, c, 0], z: [0, 0, 1] };
  const h = q.b;
  put(h, [0.09, 0.075, 0.1], f, d.skin, m());
  put(from(h, f, 0.095, 0, -0.02), [0.015, 0.018, 0.02], f, shade(d.skin, 0.92), m());
  if (!d.face) for (const y of [-0.035, 0.035]) put(from(h, f, 0.088, y, 0.02), [0.006, 0.012, 0.01], f, [0.08, 0.07, 0.07], m());
  const cap = d.head ?? d.hat;
  if (!cap && d.style > 0) {
    put(from(h, f, -0.015, 0, 0.08), [0.09, 0.083, 0.04], f, d.hair, m());
    put(from(h, f, -0.075, 0, 0.01), [0.03, 0.08, 0.07 + (d.style === 4 ? 0.05 : 0)], f, d.hair, m());
  }
  if (d.head) {
    const k = tint(d.head.colour);
    put(from(h, f, -0.01, 0, 0.055), [0.118, 0.108, 0.065], f, k, m());
    put(from(h, f, -0.01, 0, 0.125), [0.09, 0.08, 0.018], f, shade(k, 1.12), m());
    put(from(h, f, -0.07, 0, -0.02), [0.05, 0.1, 0.05], f, shade(k, 0.85), m());
    if (d.head.visor) put(from(h, f, 0.13, 0, 0), [0.008, 0.09, 0.08], f, [0.6, 0.72, 0.76], m());
  } else if (d.hat) {
    const k = tint(d.hat.colour), kind = d.hat.look;
    put(from(h, f, -0.005, 0, 0.09), [0.1, 0.09, 0.045], f, k, m());
    if (kind === 'cap') put(from(h, f, 0.13, 0, 0.065), [0.05, 0.065, 0.008], f, shade(k, 0.85), m());
    if (kind === 'brim' || kind === 'hard') put(from(h, f, 0, 0, 0.055), [0.15, 0.14, 0.008], f, shade(k, 0.9), m());
  }
  if (d.face) put(from(h, f, 0.09, 0, d.face.id.includes('half') ? -0.04 : 0), [0.02, 0.078, d.face.id.includes('goggles') ? 0.03 : d.face.id.includes('half') ? 0.05 : 0.09], f, tint(d.face.colour), m());
  if (d.ears || d.head?.ears) for (const y of [-0.09, 0.09]) put(from(h, f, -0.01, y, 0), [0.03, 0.02, 0.035], f, [0.16, 0.17, 0.18], { ...more, pattern: 0 });
}

const STEEL = [0.17, 0.18, 0.19], DARK = [0.1, 0.105, 0.11], WOOD = [0.42, 0.28, 0.17], TAN = [0.45, 0.4, 0.3];

/**
 * Draws a gun with its grip at `at`, bore along `f.x`. Lengths come from the
 * gun's own figures, so a carbine is drawn shorter than a rifle.
 */
export function gun(world, item, at, f, put, more) {
  const d = ITEMS.get(item.def), L = d.length;
  const old = d.tags.includes('old') || (d.tags.includes('civ') && d.long);
  const furniture = old ? WOOD : d.tier > 3 ? TAN : DARK;
  const box = (x, y, z, hx, hy, hz, colour) => put(from(at, f, x, y, z), [hx, hy, hz], f, colour, more);
  const part = (socket) => item.parts?.[socket] && world.items.get(item.parts[socket]);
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
    const mag = item.mag && world.items.get(item.mag);
    if (mag) {
      const md = ITEMS.get(mag.def), wide = md.cells[0] > 1, x = bull ? -0.13 : 0.085;
      if (wide) box(x, 0, -0.06, 0.055, 0.05, 0.055, DARK);
      else box(x + 0.008, 0, -0.05 - md.rounds * 0.0006, 0.022, 0.012, 0.045 + md.rounds * 0.0008, old ? shade(WOOD, 0.7) : DARK);
    }
    if (d.shape === 'scoped' && !part('top')) scope(box, 0.15);
    if (d.shape === 'belt') box(tip * 0.8, 0, -0.02, 0.09, 0.05, 0.008, STEEL);
  }
  const muzzle = part('muzzle'), top = part('top'), under = part('under'), side = part('side');
  if (d.quiet) box(tip * 0.8, 0, 0.034, tip * 0.24, 0.02, 0.02, DARK);
  if (muzzle) {
    const quiet = ITEMS.get(muzzle.def).does.quiet;
    box(tip + (quiet ? 0.08 : 0.02), 0, d.long ? 0.034 : 0.045, quiet ? 0.085 : 0.025, quiet ? 0.019 : 0.014, quiet ? 0.019 : 0.014, DARK);
  }
  if (top) {
    if (ITEMS.get(top.def).does.zoom) scope(box, 0.1);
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

const KIND_COLOURS = { medical: '#dcdad2', ammo: '#b98a3e', magazine: '#24282b', part: '#2c3033', food: '#6d93a8', phone: '#1b2024', salvage: '#8b8f92', goal: '#d9a93c' };

/** Anything but a gun, lying or held: a small box or two that says what it is. */
export function thing(_world, item, at, f, put, more) {
  const d = ITEMS.get(item.def);
  const box = (x, y, z, hx, hy, hz, colour, extra) => put(from(at, f, x, y, z), [hx, hy, hz], f, colour, extra ? { ...more, ...extra } : more);
  const c = tint(d.colour ?? KIND_COLOURS[d.kind] ?? '#7a7f83');
  switch (d.kind) {
    case 'medical':
      box(0, 0, 0.03, d.cells[0] * 0.055, d.cells[1] * 0.045, 0.03, d.treats === 'kit' ? [0.62, 0.13, 0.13] : c);
      box(0, 0, 0.062, 0.03, 0.009, 0.003, d.treats === 'kit' ? [0.93, 0.92, 0.88] : [0.7, 0.12, 0.12]);
      box(0, 0, 0.062, 0.009, 0.03, 0.003, d.treats === 'kit' ? [0.93, 0.92, 0.88] : [0.7, 0.12, 0.12]);
      break;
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
      box(d.length / 2 - 0.1, 0, 0.02, d.length / 2, 0.02, 0.02, d.id.includes('bat') ? [0.62, 0.45, 0.28] : STEEL);
      break;
    case 'goal':
      box(0, 0, 0.09, 0.17, 0.12, 0.09, c, { glow: 0.12 });
      box(-0.08, 0, 0.183, 0.02, 0.122, 0.004, [0.93, 0.89, 0.76], { glow: 0.12 });
      box(0.08, 0, 0.183, 0.02, 0.122, 0.004, [0.93, 0.89, 0.76], { glow: 0.12 });
      break;
    default:
      box(0, 0, 0.03, 0.05, 0.035, 0.03, c);
  }
}

export { SKIN, frame, from, shade };
