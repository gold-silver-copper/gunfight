// Marks on the ground, painted once into a buffer the shader reads: blood in
// red, soot and dirt in green, rubble in blue with its kind in alpha.

import { wrap } from '../sim/voxels.js';
import { BREAK, MATERIALS } from '../sim/materials.js';

const PER_M = 16;
/** Four metres square. Allocate only the pieces that have been painted. */
export const PATCH = 64;
const MASK = PATCH - 1;

export class Marks {
  constructor(world) {
    this.world = world;
    const { w, h } = world;
    this.w = Math.round(w * PER_M);
    this.h = Math.round(h * PER_M);
    this.pages = new Map();
    this.dirty = new Set();
  }

  /** Paints one mark as ragged specks about its middle. */
  paint(m) {
    const cx = m.x * PER_M, cy = m.y * PER_M;
    const blood = m.kind === 'blood', soot = m.kind === 'soot', rubble = m.kind === 'rubble';
    const long = blood && m.smear !== undefined ? 1.9 : 1;
    const r = m.r * PER_M;
    const c = Math.cos(m.smear ?? 0), s = Math.sin(m.smear ?? 0);
    const reach = Math.ceil(r * long + 1);
    const { world } = this;
    const x0 = Math.max(world.x * PER_M, Math.floor(cx - reach)), x1 = Math.min(world.right * PER_M - 1, Math.ceil(cx + reach));
    const y0 = Math.max(world.y * PER_M, Math.floor(cy - reach)), y1 = Math.min(world.top * PER_M - 1, Math.ceil(cy + reach));
    let seed = Math.floor((m.seed ?? 0.5) * 1e6) + 1;
    const next = () => {
      seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
      return (seed >>> 8) / 16777216;
    };
    const kind = rubble ? (MATERIALS[m.m]?.breaks === BREAK.plaster ? 0 : MATERIALS[m.m]?.breaks === BREAK.wood ? 200 : 255) : 0;
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const dx = x + 0.5 - cx, dy = y + 0.5 - cy;
        const u = (dx * c + dy * s) / (long || 1), v = -dx * s + dy * c;
        const d = Math.hypot(u, v) / Math.max(0.6, r);
        const n = next();
        if (d > 1 || n < d * d * 0.8) continue;
        const a = wrap(x, world.vox.mx * 4 + 3, this.w), b = wrap(y, world.vox.my * 4 + 3, this.h);
        const page = (a & ~MASK) + this.w * (b & ~MASK);
        let data = this.pages.get(page);
        if (!data) this.pages.set(page, (data = new Uint8Array(PATCH * PATCH * 4)));
        this.dirty.add(page);
        const i = ((a & MASK) + PATCH * (b & MASK)) * 4;
        if (blood) data[i] = Math.min(255, data[i] + 90 + 120 * (1 - d));
        else if (soot) data[i + 1] = Math.min(255, data[i + 1] + 235 * (1 - d) ** 0.7);
        else if (rubble) {
          data[i + 2] = Math.min(255, data[i + 2] + 150 * (1 - d) + 30);
          data[i + 3] = kind;
        }
      }
    }
  }

  /** Forget a box of bricks, aligned on whole patches. */
  clear(x, y, w, h) {
    for (let b = y * 4; b < (y + h) * 4; b += PATCH) for (let a = x * 4; a < (x + w) * 4; a += PATCH) {
      const page = a + this.w * b;
      if (this.pages.delete(page)) this.dirty.add(page);
    }
  }

  /** Paints whatever the world has marked since last time. */
  follow(events) {
    for (const e of events) if (e.kind === 'stain') this.paint({ ...e, kind: e.mark });
  }

  all(world) {
    for (const m of world.stains) this.paint(m);
  }
}
