// Damage, armour, bleeding, and the treatment of wounds.

import { apart } from '../core/math.js';
import { ARMOUR } from '../data/gear.js';
import { spec } from '../data/catalogue.js';
import { DOWN_HP, ZONES, ZONE_OF, PARTS, rock, topple } from './people.js';
import { NEAR, ache, frighten } from './body.js';
import { letGo } from './grip.js';
import { dropAt } from './items.js';
import { clean, cure } from './needs.js';
import { fallen } from './ragdoll.js';

/** What of a blow anywhere but the head one of the dead takes. */
const UNFELT = 0.4;
const WOUND_MOST = 2.5, DOWN_BLEED = 0.6;
/** From how near (m) seeing a friend die frightens, and how much. */
const FRIEND_NEAR = 9, FRIEND_LOST = 0.45;
const LIMB = { upperArmL: 'armL', forearmL: 'armL', handL: 'armL', upperArmR: 'armR', forearmR: 'armR', handR: 'armR', thighL: 'legL', shinL: 'legL', footL: 'legL', thighR: 'legR', shinR: 'legR', footR: 'legR' };

/** What a person wears over a part, outermost first, facing the way hit. */
function cover(world, p, part, fromFront) {
  const out = [];
  const add = (i) => {
    if (i && spec(i).armour) out.push(i);
  };
  if (part === 'head') {
    if (fromFront) add(p.worn.face);
    add(p.worn.head);
  }
  if (part === 'torso') {
    const { carrier } = p.worn, pockets = fromFront === null ? [2, 3] : [fromFront ? 0 : 1];
    if (carrier) world.items.where((q) => q.at === 'plate' && q.in === carrier && pockets.includes(q.n)).forEach(add);
    add(p.worn.vest);
  }
  if (part === 'pelvis') add(p.worn.vest);
  return out;
}

/**
 * A round or fragment meets a body. Returns { damage, through } with armour's
 * share taken; worn pieces lose a hit each time they are struck.
 */
export function armourMeets(world, p, part, dx, dy, threat, damage) {
  const front = Math.cos(p.face) * -dx + Math.sin(p.face) * -dy;
  const side = front > 0.45 ? true : front < -0.45 ? false : null;
  let left = damage, stopped = false;
  for (const i of cover(world, p, part, side)) {
    const a = ARMOUR[spec(i).armour];
    if (i.wear >= a.hits) continue;
    i.wear++;
    world.sound(p, 'plate', p.z + 1.2);
    if (threat <= a.stops) {
      left *= a.blunt;
      stopped = true;
      threat = -1;
    } else left *= a.through;
  }
  return { damage: left, stopped };
}

/** Takes a hit: { damage, part, x, y, z, dx, dy, by, gun, cause, bleed }. */
export function hurt(world, p, hit) {
  if (p.state === 'dead') return;
  const part = hit.part ?? 'torso';
  const zone = ZONES[ZONE_OF[PARTS.indexOf(part)]] ?? ZONES.torso;
  // The dead stop for nothing but the head.
  const dead = p.undead ? (part === 'head' ? (hit.flat ? 2 : 1) : hit.flat ? UNFELT + 0.3 : UNFELT) : 1;
  let damage = hit.damage * (hit.flat ? 1 : zone.damage) * dead;
  if (!(damage > 0.05)) return;
  p.hp -= damage;
  const rate = hit.stopped || p.undead ? 0 : Math.min(WOUND_MOST, damage * zone.bleed * (hit.bleed ?? 1));
  if (rate > 0.03) p.wounds.push({ part, rate, damage, tied: false, open: true, at: world.time, ...(p.needs && { cause: hit.cause }) });
  const limb = LIMB[part];
  if (limb && !hit.stopped) p.limbs[limb] = Math.min(1, p.limbs[limb] + damage / dead / 45);
  if (part === 'torso' && !hit.stopped && damage > 12) p.limbs.lung = Math.min(1, p.limbs.lung + damage / 90);
  ache(p, damage);
  // A round that hits has mostly frightened as it came, and does not twice.
  frighten(p, Math.max(0, NEAR - p.suppressed));
  // The harder, the longer it checks them; pellets add up.
  p.flinch = Math.min(0.5, Math.max(p.flinch, 0.1) + damage / 90);
  rock(p, hit.dx ?? 0, hit.dy ?? 0, damage);
  // It drives them back a step, and a leg that is hit hard gives way.
  const push = Math.min(1, damage / 40) * 1.8, had = Math.hypot(p.shoveX, p.shoveY);
  if (had < 2.4) { p.shoveX += (hit.dx ?? 0) * push; p.shoveY += (hit.dy ?? 0) * push; }
  if (limb?.startsWith('leg') && !hit.stopped && damage > 12) topple(p, 0.35 + Math.min(0.4, damage / 90), 1);
  p.recoil.vp += world.rng.range(0.3, 0.9) * Math.min(1, damage / 20);
  p.recoil.vy += world.rng.range(-0.9, 0.9) * Math.min(1, damage / 20);
  p.lastHit = { by: hit.by ?? null, gun: hit.gun ?? null, cause: hit.cause ?? 'a round', part, damage, far: hit.far ?? 0, at: world.time };
  p.struckAt = world.time;
  world.emit({ kind: 'wounded', x: hit.x ?? p.x, y: hit.y ?? p.y, z: hit.z ?? p.z + 1, person: p.id, by: hit.by ?? null, damage, dx: hit.dx ?? 0, dy: hit.dy ?? 0, stopped: !!hit.stopped });
  // A hit breaks off what the hands were doing to a wound.
  if (p.task?.kind === 'treat') p.task = null;
  if (p.hp <= 0) return die(world, p, hit);
  if (p.hp <= DOWN_HP && p.state === 'up' && !p.undead) goDown(world, p);
}

function goDown(world, p) {
  p.state = 'down';
  p.vault = null;
  p.task = null;
  world.emit({ kind: 'down', x: p.x, y: p.y, z: 0.4, person: p.id });
}

export function die(world, p, hit = {}) {
  if (p.state === 'dead') return;
  p.state = 'dead';
  p.hp = 0;
  p.task = null;
  p.torch = false;
  letGo(world, p);
  p.killedBy = p.lastHit ?? { cause: hit.cause ?? 'blood loss', part: null, at: world.time };
  p.diedAt = world.time;
  if (p.hands) dropAt(world, p.hands, p.x + Math.cos(p.face) * 0.4, p.y + Math.sin(p.face) * 0.4);
  fallen(world, p, hit);
  for (const o of world.people) if (o !== p && o.team === p.team && o.state !== 'dead' && apart(o, p) < FRIEND_NEAR && world.clearLine(o.x, o.y, 1.5, p.x, p.y, 0.4)) frighten(o, FRIEND_LOST);
  world.emit({ kind: 'died', x: p.x, y: p.y, z: 0.5, person: p.id, by: hit.by ?? p.lastHit?.by ?? null });
}

export const bleeding = (p) => p.wounds.reduce((s, w) => s + (w.open && !w.tied ? w.rate : 0), 0);
export const openWounds = (p) => p.wounds.filter((w) => w.open && !w.tied).length;
/** How hard a single open wound bleeds, in words. */
export const woundWord = (rate) => (rate < 0.25 ? 'a graze' : rate < 0.65 ? 'bad' : 'pouring');

/** Every wound on a person, open worst first, as found by looking over them. */
export function inspectBody(p) {
  return [...p.wounds]
    .sort((a, b) => Number(b.open && !b.tied) - Number(a.open && !a.tied) || b.rate - a.rate)
    .map((w) => ({ part: w.part, open: w.open && !w.tied, tied: !!w.tied, state: (w.rot ?? 0) > 0.2 ? (w.rot > 0.7 ? 'gone bad' : 'festering') : w.tied ? 'tied off' : w.open ? woundWord(w.rate) : 'dressed' }));
}

/** Bleeding and getting up again for one step. */
export function vitals(world, p, dt) {
  if (p.state === 'dead') return;
  const rate = bleeding(p);
  let loss = rate;
  if (p.state === 'down') {
    // Someone down who is bleeding goes on bleeding hard until dressed.
    if (rate > 0) loss = Math.max(DOWN_BLEED, rate);
  }
  p.hp -= loss * dt;
  ache(p, loss * dt);
  if (rate > 0) {
    p.dripped = (p.dripped ?? 0) + dt * (0.6 + rate * 1.6);
    if (p.dripped > 1) {
      p.dripped = 0;
      world.stain(p.x, p.y, 0.05 + Math.min(0.12, rate * 0.05), 'blood', p.state === 'down' ? { smear: p.face } : {});
      world.trail(p);
    }
  }
  if (p.hp <= 0) return die(world, p, { cause: 'blood loss' });
  if (p.state === 'down' && rate === 0) {
    p.hp = Math.min(DOWN_HP + 1, p.hp + dt * 2);
    if (p.hp > DOWN_HP && !p.surrendered) {
      p.state = 'up';
      p.stagger = 0.8;
      world.emit({ kind: 'rose', x: p.x, y: p.y, z: 0.6, person: p.id });
    }
  }
}

/** What a medical item would treat next, or null. */
export function treats(p, d) {
  const open = p.wounds.filter((w) => w.open && !w.tied).sort((a, b) => b.rate - a.rate);
  if (d.treats === 'clean') return p.needs && p.wounds.some((w) => w.dirty !== false || w.rot > 0) ? { wash: true } : null;
  if (d.treats === 'rot') return p.needs && p.needs.cured < 12 && p.wounds.length > 0 ? { pills: true } : null;
  if (d.treats === 'dress') return open[0] ?? null;
  if (d.treats === 'tourniquet') return open.find((w) => LIMB[w.part]) ?? null;
  if (open[0]) return open[0];
  // Where days go by, only they mend what is broken.
  if (p.needs) return null;
  const worst = Object.entries(p.limbs).sort((a, b) => b[1] - a[1])[0];
  if (worst[1] > 0.05) return { limb: worst[0] };
  return p.hp < 60 ? { hp: true } : null;
}

/** One finished use of a medical item on a person. */
export function apply(world, p, item, wound) {
  const d = spec(item);
  if (wound.wash) { clean(p); item.uses -= 1; } else if (wound.pills) { cure(p); item.uses -= 1; } else if (wound.limb) {
    p.limbs[wound.limb] = Math.max(0, p.limbs[wound.limb] - 0.45);
    item.uses -= 30;
  } else if (wound.hp) {
    p.hp = Math.min(60, p.hp + 8);
    item.uses -= 30;
  } else if (d.treats === 'tourniquet') {
    const limb = LIMB[wound.part];
    for (const w of p.wounds) if (LIMB[w.part] === limb) w.tied = true;
    item.uses -= 1;
  } else {
    wound.open = false;
    if (d.treats === 'kit') wound.dirty = false;
    item.uses -= d.treats === 'kit' ? 30 : 1;
  }
  world.sound(p, 'handled', 1, { what: 'bandage' });
  if (item.uses <= 0) world.items.drop(item);
}
