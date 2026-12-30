// Where the picture looks and what the pointer points at. Everything leans
// away from the middle, so a place on the screen is a place on the ground only
// at one height; the pointer is read at the height the gun is held.

import { clamp } from '../core/math.js';
import { eye, eyeHeight, gunHeight } from '../sim/people.js';
import { HIGH } from '../render/renderer.js';

export class Camera {
  constructor(input) {
    this.input = input;
    this.dpr = 1;
    /** Steps closer or further off than it opens at. */
    this.closer = 0;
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

  /** Screen pixels to one of the picture's: always whole, so pixels stay square. */
  get px() {
    const fits = Math.round(Math.max(innerWidth / 26, innerHeight / 16) * (this.dpr / 32));
    return clamp(fits + this.closer, 1, 8);
  }

  /** Page pixels to a metre. */
  get ppc() {
    return (32 * this.px) / this.dpr;
  }

  toScreen(x, y, z = 1.4) {
    const ppc = this.ppc / (1 - z / HIGH);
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
    const me = world.player, at = (this.point = this.pointer(me)), k = (1 - (me.z + gunHeight(me)) / HIGH) / this.ppc;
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
    const k = (1 - (me.z + gunHeight(me)) / HIGH) / (1 - z / HIGH);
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
   * Follows someone standing at `at`, leading toward the pointer, further with
   * a longer look, unless it is `still`; and tells the world what is in view.
   */
  follow(world, at, dt, { still, zooms }) {
    const { input, ppc } = this, me = world.player, { x, y } = this.point;
    if (zooms) this.closer = clamp(this.closer - Math.sign(input.wheel), -1, 2);
    input.wheel = 0;
    // A scope carries a longer look further still.
    const lead = still ? 0 : input.down('look') ? 0.62 * (me.held?.f?.zoom ?? 1) : 0.3, k = 1 - Math.exp(-10 * dt);
    this.x += (at.x + ((x - innerWidth / 2) / ppc) * lead - this.x) * k;
    this.y += (at.y - ((y - innerHeight / 2) / ppc) * lead - this.y) * k;
    const seen = (1 - 1.4 / HIGH) / (2 * ppc);
    world.view = { x: this.x, y: this.y, hw: innerWidth * seen, hh: innerHeight * seen };
    world.fallback = { hw: Math.max(10, innerWidth / 80), hh: Math.max(8, innerHeight / 80) };
  }
}
