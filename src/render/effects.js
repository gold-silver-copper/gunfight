// What flies about for a moment: chips, sparks, dust, smoke, cases, tracers.
// None of it is simulation; it is drawn from the step's events and forgotten.

import { BREAK, MATERIALS } from '../sim/materials.js';
import { tint } from './figures.js';

const MOST = 500;
const r = (a, b) => a + (b - a) * Math.random();

export class Effects {
  constructor() {
    this.bits = [];
    this.puffs = [];
    this.streaks = [];
    this.lights = [];
    this.cases = [];
    this.flash = 0;
    this.calm = false;
  }

  bit(x, y, z, vx, vy, vz, size, colour, life, glow = 0) {
    if (this.bits.length > MOST) this.bits.shift();
    this.bits.push({ x, y, z, vx, vy, vz, size, colour, life, age: 0, glow, a: Math.random() * 6 });
  }

  puff(x, y, z, size, grow, colour, alpha, life, glow = 0, vx = 0, vy = 0) {
    if (this.puffs.length > 500) this.puffs.shift();
    this.puffs.push({ x, y, z, size, grow, colour, alpha, life, age: 0, glow, vx, vy, seed: Math.random() });
  }

  light(x, y, z, colour, reach, life) {
    this.lights.push({ x, y, z, colour, reach, life, age: 0 });
  }

  /** Turns one step's events into things to see. */
  take(world, events) {
    for (const e of events) {
      const see = this[e.kind];
      if (see) see.call(this, e, world);
    }
  }

  shot(e) {
    const k = e.flash;
    if (k > 0.2) {
      this.light(e.x, e.y, 1.3, [1, 0.72, 0.36], 5 + 3 * k, 0.055);
      this.puff(e.x + e.dx * 0.12, e.y + e.dy * 0.12, e.z, 0.09 + 0.07 * k, 1.6, [1, 0.8, 0.42], 0.95, 0.045, 1);
      this.streaks.push({ x: e.x + e.dx * 0.2 * k, y: e.y + e.dy * 0.2 * k, z: e.z, a: Math.atan2(e.dy, e.dx), l: 0.22 * k, w: 0.045, colour: [1, 0.85, 0.5], life: 0.045, age: 0 });
    }
    for (let i = 0; i < 3; i++) this.puff(e.x + e.dx * r(0.1, 0.4), e.y + e.dy * r(0.1, 0.4), e.z, r(0.05, 0.1), 0.5, [0.7, 0.7, 0.68], 0.22, r(0.4, 0.9), 0, e.dx * r(0.4, 1.4), e.dy * r(0.4, 1.4));
  }

  /** A round's path, shown for a moment so a shot can be followed. */
  flew(e) {
    const dx = e.tx - e.x, dy = e.ty - e.y, l = Math.hypot(dx, dy);
    this.streaks.push({ x: (e.x + e.tx) / 2, y: (e.y + e.ty) / 2, z: (e.z + e.tz) / 2, a: Math.atan2(dy, dx), l: l / 2, w: 0.016, colour: e.tracer ? [1, 0.62, 0.28] : [1, 0.94, 0.72], life: 0.055, age: 0 });
  }

  broke(e) {
    const m = MATERIALS[e.m];
    if (!m) return;
    const n = Math.min(12, 3 + (e.count >> 1));
    const [px, py, pz] = e.push ?? [0, 0, 0];
    for (let i = 0; i < n; i++) {
      const c = tint(m.colours[i % 3]);
      this.bit(e.x + r(-0.06, 0.06), e.y + r(-0.06, 0.06), Math.max(0.03, e.z + r(-0.06, 0.06)), px * r(0.3, 1) + r(-1.3, 1.3), py * r(0.3, 1) + r(-1.3, 1.3), pz * 0.4 + r(0.2, 2.2), r(0.016, 0.036), c, r(1, 3), m.breaks === BREAK.glass ? 0.12 : 0);
    }
    if (m.breaks === BREAK.plaster || m.breaks === BREAK.masonry) for (let i = 0; i < Math.min(5, 1 + e.count / 5); i++) this.puff(e.x, e.y, e.z, r(0.08, 0.2), 0.45, tint(m.colours[2]), 0.3, r(0.5, 1.3), 0, px * 0.12 + r(-0.3, 0.3), py * 0.12 + r(-0.3, 0.3));
  }

  struck(e) {
    const m = MATERIALS[e.m];
    if (!m || e.energy < 8) return;
    if (m.breaks === BREAK.metal) {
      for (let i = 0; i < 7; i++) this.bit(e.x, e.y, e.z, e.nx * r(1, 5) + r(-2, 2), e.ny * r(1, 5) + r(-2, 2), r(0, 3), 0.007, [1, 0.78, 0.4], r(0.12, 0.35), 1);
      this.light(e.x, e.y, 1, [1, 0.75, 0.4], 1.6, 0.05);
    } else this.puff(e.x + e.nx * 0.06, e.y + e.ny * 0.06, e.z, 0.05, 0.55, tint(m.colours[2]), 0.42, 0.4, 0, e.nx * 0.7, e.ny * 0.7);
  }

  ricochet(e) {
    const v = Math.hypot(e.dx, e.dy) || 1;
    for (let i = 0; i < 8; i++) this.bit(e.x, e.y, e.z, (e.dx / v) * r(2, 9) + r(-1, 1), (e.dy / v) * r(2, 9) + r(-1, 1), r(0, 2), 0.007, [1, 0.85, 0.5], r(0.1, 0.3), 1);
  }

  spall(e) {
    const m = MATERIALS[e.m];
    for (let i = 0; i < 4; i++) this.bit(e.x, e.y, e.z, e.dx * r(1, 4) + r(-1, 1), e.dy * r(1, 4) + r(-1, 1), r(0, 1.6), r(0.008, 0.02), tint(m.colours[0]), r(0.8, 2.5));
  }

  struckBody(e) {
    if (e.stopped) {
      this.puff(e.x, e.y, e.z, 0.06, 0.4, [0.75, 0.73, 0.68], 0.4, 0.3);
      return;
    }
    for (let i = 0; i < 9; i++) this.bit(e.x, e.y, e.z, e.dx * r(0.4, 3.4) + r(-0.7, 0.7), e.dy * r(0.4, 3.4) + r(-0.7, 0.7), r(0, 1.7), r(0.008, 0.017), [0.36, 0.05, 0.04], r(0.4, 1));
    this.puff(e.x, e.y, e.z, 0.05, 0.5, [0.45, 0.07, 0.06], 0.45, 0.22, 0, e.dx, e.dy);
  }

  blast(e) {
    const k = e.size;
    this.flash = Math.max(this.flash, 0.35 * k);
    this.light(e.x, e.y, 1, [1, 0.66, 0.3], 14 * k, 0.16);
    for (let i = 0; i < 16; i++) this.puff(e.x + r(-0.4, 0.4), e.y + r(-0.4, 0.4), r(0.2, 1.4), r(0.25, 0.6) * k, 2.4, e.fuel ? [1, 0.55, 0.2] : [1, 0.75, 0.4], 0.85, r(0.08, e.fuel ? 0.6 : 0.22), 1, r(-3, 3) * k, r(-3, 3) * k);
    for (let i = 0; i < 30; i++) this.puff(e.x + r(-0.8, 0.8), e.y + r(-0.8, 0.8), r(0.2, 1.8), r(0.3, 0.8) * k, 0.5, e.fuel ? [0.14, 0.13, 0.12] : [0.42, 0.4, 0.37], 0.42, r(1.2, 3.6), 0, r(-1.6, 1.6), r(-1.6, 1.6));
    for (let i = 0; i < 50; i++) {
      const a = Math.random() * 6.28, v = r(3, 13);
      this.bit(e.x, e.y, 0.3, Math.cos(a) * v, Math.sin(a) * v, r(1, 7), r(0.01, 0.03), i % 3 ? [0.3, 0.26, 0.22] : [1, 0.7, 0.35], r(0.4, 2.4), i % 3 ? 0 : 0.9);
    }
  }

  thud(e) {
    for (let i = 0; i < Math.min(10, 2 + e.mass / 6); i++) this.puff(e.x + r(-0.3, 0.3), e.y + r(-0.3, 0.3), 0.1, r(0.1, 0.3), 0.5, [0.6, 0.57, 0.52], 0.3, r(0.5, 1.4), 0, r(-0.6, 0.6), r(-0.6, 0.6));
  }

  step(e) {
    if (e.ground === 10) for (let i = 0; i < 4; i++) this.bit(e.x + r(-0.1, 0.1), e.y + r(-0.1, 0.1), 0.05, r(-0.8, 0.8), r(-0.8, 0.8), r(0.8, 1.7), 0.012, [0.55, 0.66, 0.7], 0.5);
  }

  case(e) {
    if (this.cases.length > 260) this.cases.shift();
    this.cases.push({ x: e.x, y: e.y, z: e.z, vx: e.vx, vy: e.vy, vz: e.vz, a: Math.random() * 6, spin: r(-20, 20), shell: e.shell, long: e.long, rest: false });
  }

  /** Moves everything on; `world` gives the matter bits land on. */
  move(world, dt) {
    const keep = (list) => list.filter((q) => (q.age += dt) < q.life);
    for (const b of this.bits) {
      if (b.rest) continue;
      b.vz -= 9.8 * dt;
      b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
      if (b.z < b.size) {
        b.z = b.size;
        b.vz = -b.vz * 0.25;
        b.vx *= 0.45; b.vy *= 0.45;
        if (Math.abs(b.vz) < 0.4) b.rest = true;
      } else if (world.vox.at(b.x, b.y, b.z) !== 0) {
        b.vx *= -0.3; b.vy *= -0.3;
        b.x += b.vx * dt * 2; b.y += b.vy * dt * 2;
      }
    }
    for (const c of this.cases) {
      if (c.rest) continue;
      c.vz -= 9.8 * dt;
      c.x += c.vx * dt; c.y += c.vy * dt; c.z += c.vz * dt;
      c.a += c.spin * dt;
      if (c.z < 0.012) {
        c.z = 0.012;
        c.vz = -c.vz * 0.4;
        c.vx *= 0.6; c.vy *= 0.6; c.spin *= 0.6;
        if (Math.abs(c.vz) < 0.3) c.rest = true;
      } else if (world.vox.at(c.x, c.y, c.z) !== 0) { c.vx *= -0.4; c.vy *= -0.4; c.x += c.vx * dt * 2; c.y += c.vy * dt * 2; }
    }
    for (const p of this.puffs) {
      p.x += p.vx * dt; p.y += p.vy * dt;
      p.vx *= Math.exp(-2.5 * dt); p.vy *= Math.exp(-2.5 * dt);
      p.size += p.grow * dt;
    }
    this.bits = keep(this.bits);
    this.puffs = keep(this.puffs);
    this.streaks = keep(this.streaks);
    this.lights = keep(this.lights);
    this.flash = Math.max(0, this.flash - dt * 4);
  }

  clear() {
    for (const k of ['bits', 'puffs', 'streaks', 'lights', 'cases']) this[k] = [];
    this.flash = 0;
  }
}
