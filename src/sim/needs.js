// The body over days: food, water, sleep, and how wounds heal or fester. Only
// where days go by, on the open land, does anyone have `needs`.

import { clamp } from '../core/math.js';

/** A day of the land (s of play), and an hour of it. */
export const DAY = 3600;
export const HOUR = DAY / 24;
/** Hours a full stomach, a body's water and a night's sleep last, and that it takes to sleep off a day. */
const FED = 44, WATERED = 26, WAKES = 19, SLEEPS = 8;
/** How much of each is used asleep. */
const ASLEEP = 0.6;
/** What a whole day's healing mends of a limb and of hit points, and how much faster it goes asleep. */
const MENDS = 0.11, GAINS = 7, AT_REST = 2;
/** Hit points an hour that hunger, thirst and a wound gone bad take. */
const STARVES = 0.35, PARCHES = 2, ROTS = 1.6;
/** Hours before a dirty wound begins to fester, and until it has gone bad. */
const CLEAN_FOR = 6, FESTERS = 40;
/** How likely a wound is dirty, by what made it. */
const DIRT = { teeth: 0.55, claws: 0.3 }, ANY_DIRT = 0.1;
/** Hours a course of antibiotics works. */
const COURSE = 72;

export const needs = () => ({ fed: 0.8, water: 0.75, rest: 0.95, cured: 0 });
/** The worst of any wound gone bad, 0 to 1. */
export const fever = (p) => p.wounds.reduce((m, w) => Math.max(m, w.rot ?? 0), 0);

/** How much hunger, thirst, want of sleep and fever have taken out of someone, 0 to 1. */
export function weakness(p) {
  const n = p.needs;
  if (!n) return 0;
  const short = (v, from) => clamp((from - v) / from, 0, 1);
  return clamp(0.5 * short(n.fed, 0.35) + 0.7 * short(n.water, 0.3) + 0.7 * short(n.rest, 0.25) + 0.8 * fever(p), 0, 1);
}

/** So many seconds of play go by for a body, awake or asleep. */
export function pass(p, s, rng, asleep = false) {
  const n = p.needs, h = s / HOUR, slow = asleep ? ASLEEP : 1;
  if (!n || p.state === 'dead') return;
  n.fed = Math.max(0, n.fed - (h / FED) * slow);
  n.water = Math.max(0, n.water - (h / WATERED) * slow);
  n.rest = clamp(n.rest + (asleep ? h / SLEEPS : -h / WAKES), 0, 1);
  n.cured = Math.max(0, n.cured - h);
  // Nobody mends on nothing.
  const well = Math.min(1, 0.2 + 2 * n.fed) * Math.min(1, 0.2 + 2 * n.water), days = (h / 24) * (asleep ? AT_REST : 1) * well;
  for (const k of Object.keys(p.limbs)) p.limbs[k] = Math.max(0, p.limbs[k] - MENDS * days);
  let bad = 0, open = false;
  p.wounds = p.wounds.filter((w) => {
    w.dirty ??= rng.chance(DIRT[w.cause] ?? ANY_DIRT);
    w.age = (w.age ?? 0) + h;
    if (w.open && !w.tied) { open = true; return true; }
    w.healed = (w.healed ?? 0) + days;
    if (n.cured > 0) { w.rot = Math.max(0, (w.rot ?? 0) - h / 24); w.dirty &&= w.rot > 0; }
    else if (w.dirty && w.age > CLEAN_FOR) w.rot = Math.min(1, (w.rot ?? 0) + (h / FESTERS) * (1.3 - 0.6 * well));
    if (w.rot >= 1) bad++;
    return w.healed < 2 + w.damage / 8 || w.rot > 0;
  });
  const loss = (n.fed === 0 ? STARVES : 0) + (n.water === 0 ? PARCHES : 0) + Math.min(2, bad) * ROTS;
  if (loss > 0) p.hp -= loss * h;
  else if (!open && p.hp < 100) p.hp = Math.min(100, p.hp + GAINS * days);
}

/** A bite or a swallow of something. */
export function eat(p, d) {
  p.needs.fed = Math.min(1, p.needs.fed + d.eat);
  p.needs.water = clamp(p.needs.water + d.drink, 0, 1);
}

/** What someone washes, and what they swallow, against what festers. */
export function clean(p) {
  for (const w of p.wounds) { w.dirty = false; if ((w.rot ?? 0) < 0.35) w.rot = 0; else w.dirty = true; }
}
export function cure(p) {
  p.needs.cured = COURSE;
}

/** How someone feels, in the words the player is told. */
export function feels(p) {
  const n = p.needs, out = [];
  if (!n) return out;
  if (n.fed < 0.4) out.push(n.fed === 0 ? 'STARVING' : n.fed < 0.15 ? 'VERY HUNGRY' : 'HUNGRY');
  if (n.water < 0.4) out.push(n.water === 0 ? 'DYING OF THIRST' : n.water < 0.15 ? 'PARCHED' : 'THIRSTY');
  if (n.rest < 0.3) out.push(n.rest < 0.1 ? 'EXHAUSTED' : 'TIRED');
  if (fever(p) > 0.25) out.push(fever(p) > 0.7 ? 'BURNING UP' : 'FEVERISH');
  return out;
}
