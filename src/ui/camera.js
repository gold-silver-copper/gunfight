// Where the picture looks and what the pointer points at. Everything leans
// away from the middle, so a place on the screen is a place on the ground only
// at one height; the pointer is read at the height the gun is held.

import { clamp, lerp, smooth } from '../core/math.js';
import { eye, eyeHeight, gunHeight } from '../sim/people.js';
import { HIGH } from '../render/renderer.js';

/** The most ground across the page there is to see (m), and the closest look against the one it opens at. */
const FARTHEST = 130, CLOSEST = 0.5;
/** How much further off a notch of the wheel goes. */
const NOTCH = 1.2;
/** From this share of the way to the page's edge on, the picture goes further with the pointer, and widens. */
const CALM = 0.4;

export class Camera {
  constructor(input) {
    this.input = input;
    this.dpr = 1;
    /** How much further off than it opens at is asked for, and how far it has got. */
    this.zoom = 1;
    this.wide = 1;
    /** Where on the page was last pointed at, in the fight and not in a page over it. */
    this.point = { x: innerWidth / 2, y: innerHeight / 2 };
    this.moveTo({ x: 0, y: 0 });
  }

  /** Looks straight at a place. */
  moveTo({ x, y }) {
    this.x = x;
    this.y = y;
    this.aimed = { x, y, z: null };
  }

  /** Screen pixels to a voxel as it opens: whole, so that all is at its sharpest. */
  get fits() {
    return clamp(Math.round(Math.max(innerWidth / 26, innerHeight / 16) * (this.dpr / 32)), 1, 8);
  }

  /** And from as far off as there is. */
  get least() {
    return Math.min(this.fits, (innerWidth * this.dpr) / (32 * FARTHEST));
  }

  get px() {
    return clamp(this.fits / this.wide, this.least, 16);
  }

  /** How high the eye hangs (m): the more is seen, the higher, so that walls lean no more than they do from near by. */
  get high() {
    return HIGH * Math.max(1, this.fits / this.px);
  }

  /** Page pixels to a metre. */
  get ppc() {
    return (32 * this.px) / this.dpr;
  }

  toScreen(x, y, z = 1.4) {
    const ppc = this.ppc / (1 - z / this.high);
    return [innerWidth / 2 + (x - this.x) * ppc, innerHeight / 2 - (y - this.y) * ppc];
  }

  /** Where on the page is pointed at, with the mouse or a stick. */
  pointer(me) {
    const { mouse, pad } = this.input;
    if (pad && Math.hypot(pad.ax, pad.ay) > 0.2) {
      const [x, y] = this.toScreen(me.x, me.y);
      return { x: x + pad.ax * 260, y: y - pad.ay * 260 };
    }
    return mouse.inside ? { x: mouse.x, y: mouse.y } : { x: innerWidth / 2 + 80, y: innerHeight / 2 };
  }

  /** Reads what is aimed at: a place on the ground, and how high over it. */
  aim(world) {
    const me = world.player, at = (this.point = this.pointer(me)), k = (1 - (me.z + gunHeight(me)) / this.high) / this.ppc;
    const x = this.x + (at.x - innerWidth / 2) * k, y = this.y - (at.y - innerHeight / 2) * k;
    const z = this.personOn(world, x, y) ?? this.tankAt(world, x, y), lamp = z === null ? this.lampAt(world, x, y) : null;
    // A lamp hangs well over that plane, so what is aimed at is where it hangs.
    this.aimed = lamp ? { x: lamp.x, y: lamp.y, z: lamp.z } : { x, y, z };
    return this.aimed;
  }

  /**
   * How high to aim so a shot toward a point meets the first person seen on
   * its line: their middle, or their head where cover hides the rest.
   */
  personOn(world, x, y) {
    const me = world.player, far = Math.hypot(x - me.x, y - me.y);
    if (far < 0.3) return null;
    const dx = (x - me.x) / far, dy = (y - me.y) / far;
    let who = null, near = Infinity;
    for (const p of world.people) {
      if (p === me || p.state === 'dead' || p.vis < 0.3) continue;
      const along = (p.x - me.x) * dx + (p.y - me.y) * dy;
      if (along > 0.4 && along < near && Math.abs((p.x - me.x) * dy - (p.y - me.y) * dx) < 0.42) { near = along; who = p; }
    }
    if (!who) return null;
    const from = me.z + gunHeight(me), tall = eyeHeight(who);
    const at = [0.76, 0.98].map((k) => who.z + tall * k).find((z) => world.clearLine(me.x, me.y, from, who.x, who.y, z)) ?? who.z + tall * 0.76;
    return from + ((at - from) * far) / near;
  }

  /**
   * How far from a pointed at place something `z` metres up is seen (m). What
   * is lower than the plane the pointer is read on leans less, what is higher more.
   */
  off(me, q, z, x, y) {
    const k = (1 - (me.z + gunHeight(me)) / this.high) / (1 - z / this.high);
    return Math.hypot(this.x + (q.x - this.x) * k - x, this.y + (q.y - this.y) * k - y);
  }

  /** The height to aim at a drum or tank of fuel under the pointer, or null. */
  tankAt(world, x, y) {
    for (const f of world.fuel.values()) if (!f.gone && this.off(world.player, f, 0.7, x, y) < f.r + 0.1) return 0.5;
    return null;
  }

  /** The lit lamp right under the pointer, if the player sees it, or null. */
  lampAt(world, x, y) {
    const me = world.player;
    return world.lamps.find((l) => l.on && this.off(me, l, l.z, x, y) < 0.2 && world.clearLine(...eye(me), l.x, l.y, l.z)) ?? null;
  }

  /**
   * Follows someone standing at `at`, unless it is `still`. It leads toward the
   * pointer: a little near the middle, where one aims, and the further and wider
   * the nearer the pointer is to the page's edge.
   */
  follow(world, at, dt, { still, zooms }) {
    const { input } = this, me = world.player, { x, y } = this.point, hx = innerWidth / 2, hy = innerHeight / 2;
    if (zooms) this.zoom = clamp(this.zoom * NOTCH ** input.wheel, CLOSEST, this.fits / this.least);
    input.wheel = 0;
    const looks = input.down('look'), out = Math.max(Math.abs(x - hx) / hx, Math.abs(y - hy) / hy);
    const edge = still ? 0 : smooth(clamp((out - CALM) / (0.95 - CALM), 0, 1));
    // Both are eased, the zoom by its ratio, so that it glides as evenly from far off as from close to.
    this.wide *= ((this.zoom * (1 + (looks ? 0.5 : 0.25) * edge)) / this.wide) ** (1 - Math.exp(-9 * dt));
    // A scope carries a longer look further still.
    const lead = still ? 0 : looks ? lerp(0.62, 0.88, edge) * (me.held?.f?.zoom ?? 1) : lerp(0.3, 0.74, edge);
    const k = 1 - Math.exp(-10 * dt), { ppc } = this;
    this.x += (at.x + ((x - hx) / ppc) * lead - this.x) * k;
    this.y += (at.y - ((y - hy) / ppc) * lead - this.y) * k;
  }
}
