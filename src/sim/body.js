// The body: what fear, running, load and wounds leave behind in anyone, how
// each wears off by itself, and all that follows from them for hands and legs.

import { clamp, lerp } from '../core/math.js';
import { weakness } from './needs.js';

/**
 * What a body remembers. `suppressed` is fear, in near misses; `stamina` the
 * breath that is left, `shock` pain and `tired` exhaustion, from 0 to 1.
 */
export const fresh = () => ({ suppressed: 0, stamina: 1, shock: 0, tired: 0 });
export const STORES = Object.keys(fresh());

/** What a near miss frightens by, the most fear there is, and how much of it goes in a second. */
export const NEAR = 0.9, TERROR = 2.8;
const CALMS = 0.45;
/** Seconds of running a full breath lasts, and that it takes to come back. */
const SPRINT_S = 12, WIND_S = 20;
/** Seconds in which pain and exhaustion fall to about a third; seconds of running, without a load, that exhaust. */
const PAIN_S = 180, REST_S = 3600, RUN_OUT_S = 1500;
/** How much of the breath, and of how fast it comes back, exhaustion takes at most. */
const WINDED = 0.5;

/** How much of a leg's, an arm's or the lungs' use is left, 0 to 1. */
export const use = (p, limb) => 1 - clamp(p.limbs[limb], 0, 1);
export const legs = (p) => Math.min(use(p, 'legL'), use(p, 'legR'));
export const arms = (p) => clamp(p.limbs.armL + p.limbs.armR, 0, 1);

export const fear = (p) => p.suppressed / TERROR;
/** Pain as it is felt: fear masks it, so it comes when the fight is over. */
export const felt = (p) => p.shock * (1 - fear(p));
/** What fear and pain together do to hands and heart, 0 to 1. */
export const strain = (p) => fear(p) + felt(p);

/** The stores after `dt` seconds in which nothing happens, however many. */
export function after(p, dt) {
  const was = p.tired, tired = was * Math.exp(-dt / REST_S), room = lerp(0.3, 1, use(p, 'lung')) * (1 - WINDED * tired) * (1 - 0.5 * weakness(p));
  return {
    suppressed: Math.max(0, p.suppressed - CALMS * dt),
    // Breath comes back the faster the more they have rested meanwhile.
    stamina: Math.min(room, p.stamina + (dt - WINDED * REST_S * (was - tired)) / WIND_S),
    shock: p.shock * Math.exp(-dt / PAIN_S),
    tired,
  };
}

/** One step of a body: `effort` is 1 for a run, less for hauling, 0 for anything else. */
export function live(p, dt, effort) {
  // They never tire.
  if (p.undead) return;
  const now = after(p, dt);
  p.suppressed = now.suppressed;
  p.shock = now.shock;
  p.stamina = effort > 0 ? Math.max(0, p.stamina - (effort * dt) / (SPRINT_S * lerp(0.35, 1, use(p, 'lung')))) : now.stamina;
  p.tired = effort > 0 ? Math.min(1, now.tired + (effort * dt * (1 + p.load / 30)) / RUN_OUT_S) : now.tired;
}

export function frighten(p, much) {
  if (p.undead) return;
  p.suppressed = Math.min(TERROR, p.suppressed + much);
}

/** Hit points lost, to a blow or to bleeding, hurt and tire. */
export function ache(p, points) {
  if (p.undead) return;
  p.shock = Math.min(1, p.shock + points / 120);
  p.tired = Math.min(1, p.tired + points / 500);
}

/** How fast the legs go, against a whole and rested pair with nothing to carry. */
export const swiftness = (p) => lerp(0.45, 1, legs(p)) * clamp(1.08 - p.load / 90, 0.45, 1) * (1 + 0.1 * fear(p) - 0.15 * felt(p) - 0.15 * p.tired - 0.3 * weakness(p));

/** The most one person with two good arms can shift along the ground (kg). */
export const STRONG = 700;
/** How much of their pace is left to someone hauling a weight, and how hard that is on them against a run. */
export const heave = (p, kg) => 0.45 * clamp(1 - kg / (STRONG * (1 - 0.6 * arms(p))), 0, 1) * (p.stamina > 0 ? 1 : 0.5);
export const strive = (kg) => 0.15 + kg / STRONG;

/** How much longer than whole hands these take over anything. */
export const slowness = (p) => 1 + 0.75 * arms(p) + 0.3 * felt(p) + 0.2 * p.tired + 0.6 * weakness(p);

/** How much more the hands wander for blood lost and breath spent. */
export function unsteady(p) {
  const bad = clamp(1.15 * (1 - p.hp / 100) + 0.16 * p.wounds.filter((w) => w.open && !w.tied).length, 0, 1);
  return 1 + 0.45 * bad + 0.25 * (1 - p.stamina);
}
/** And how far they tremble, whatever they hold (rad). */
export const tremble = (p) => 0.012 * (strain(p) + weakness(p));
