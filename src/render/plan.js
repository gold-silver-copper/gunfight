// The matter as a flat picture: one pixel to a voxel, seen from straight above
// with the walls cut at the height a gun is held, so a hole shot in one shows.
// Only what changes is painted again.

import { GROUND_COLOURS, MAT, MATERIALS, PATTERN } from '../sim/materials.js';
import { CRACK } from '../sim/voxels.js';

/** Voxels over the ground at which walls are cut: a standing gun's height. */
export const CUT = 44;
const CUTS = new Uint8Array(128);
for (const m of ['concrete', 'block', 'brick', 'dry stone', 'drywall', 'plywood', 'board', 'timber', 'tin', 'wood', 'sheet steel', 'glass', 'trunk']) CUTS[MAT[m]] = 1;

const rgb = (hex) => { const n = parseInt(hex.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
const TONES = MATERIALS.map((m) => m && m.colours.map(rgb));
const FLOORS = GROUND_COLOURS.map((g) => g.map(rgb));
const P = PATTERN;

/** A fixed roll from 0 to 255 for a place. */
const roll = (x, y, s = 0) => {
  const h = Math.imul((x * 73856093) ^ (y * 19349663) ^ (s * 83492791), 1274126177);
  return ((h ^ (h >>> 15)) >>> 3) & 255;
};

/** Slow rolls run together: patches with ragged, unsquare edges. */
function patch(x, y) {
  const u = x / 40, v = y / 40, a = Math.floor(u), b = Math.floor(v), s = u - a, t = v - b;
  const top = roll(a, b, 2) * (1 - s) + roll(a + 1, b, 2) * s, low = roll(a, b + 1, 2) * (1 - s) + roll(a + 1, b + 1, 2) * s;
  return top * (1 - t) + low * t + (roll(x >> 1, y >> 1, 4) - 128) * 0.12;
}

/** Which of a material's three tones a pixel has: mostly the first. */
function tone(pattern, x, y) {
  switch (pattern) {
    case P.planks: return y % 6 === 0 || (x + ((y / 6) | 0) * 11) % 30 === 0 ? 1 : 0;
    case P.ribs: return (x & 3) === 0 ? 1 : 0;
    case P.bags: return x % 16 === 0 || y % 10 === 0 ? 1 : (x + y) % 16 === 5 ? 2 : 0;
    case P.leaves: { const n = roll(x >> 1, y >> 1); return n < 80 ? 1 : n > 190 ? 2 : 0; }
    case P.weave: return (x >> 1) % 5 === 0 && (y >> 1) % 5 === 0 ? 1 : 0;
    case P.stones: case P.brick: { const n = roll(x >> 1, y >> 1); return n > 236 ? 1 : n < 14 ? 2 : 0; }
    default: return 0;
  }
}

/** The same for what the ground is surfaced with, by GROUND id. */
function floorTone(g, x, y) {
  switch (g) {
    case 0: { const n = roll(x >> 1, y >> 2); return n > 246 ? 2 : n < 12 || patch(x, y) > 166 ? 1 : 0; }
    case 1: case 3: { const n = roll(x >> 1, y >> 1); return n > 249 ? 2 : n < 9 ? 1 : 0; }
    case 2: return roll(x >> 1, y >> 1) > 247 ? 2 : 0;
    case 4: return x % 96 === 0 || y % 96 === 0 ? 1 : roll(x >> 1, y >> 1) > 250 ? 1 : 0;
    case 5: return ((x >> 4) + (y >> 4)) & 1 ? 1 : 0;
    case 6: { const s = (y / 6) | 0; return y % 6 === 0 || (x + s * 17) % 36 === 0 ? 1 : roll(((x + s * 17) / 36) | 0, s) > 190 ? 2 : 0; }
    case 8: return ((x >> 4) + (y >> 4)) & 1 ? 1 : 0;
    case 9: return y % 8 === 0 ? 1 : 0;
    case 10: return (x + ((y >> 2) * 7)) % 24 < 5 && y % 8 === 0 ? 2 : 0;
    default: return 0;
  }
}

export class Plan {
  constructor(world) {
    this.world = world;
    const v = world.vox;
    this.w = v.nx;
    this.h = v.ny;
    /** Red, green, blue, and the height in voxels from the bottom. */
    this.data = new Uint8Array(this.w * this.h * 4);
    /** The tallest thing drawn (voxels over the ground). */
    this.top = 1;
    for (let i = 0; i < v.bx * v.by; i++) this.column(i);
  }

  /** Paints the eight by eight pixels of one brick column. */
  column(i) {
    const { world, data, w } = this, v = world.vox;
    const cx = i % v.bx, cy = (i / v.bx) | 0, layer = v.bx * v.by, cut = v.ground + CUT;
    let top = v.bz - 1;
    while (top > 0 && v.index[i + layer * top] === 0) top--;
    const bare = top < v.ground >> 3 && v.index[i + layer * top] < 0;
    for (let k = 0; k < 64; k++) {
      const x = cx * 8 + (k & 7), y = cy * 8 + (k >> 3), at = (x + w * y) * 4;
      let z = bare ? v.ground - 1 : top * 8 + 7, raw = bare ? MAT.earth : 0;
      if (!bare) {
        for (; z >= 0; z--) {
          const s = v.index[i + layer * (z >> 3)];
          if (s === 0) { z &= ~7; continue; }
          raw = s < 0 ? -s : v.store[s * 512 + k + 64 * (z & 7)];
          if (raw !== 0 && (z <= cut || !CUTS[raw & 127])) break;
          raw = 0;
        }
      }
      const m = raw & 127;
      let c, dim = 1;
      if (z < v.ground) {
        const g = world.groundAt((x + 0.5) / 32, (y + 0.5) / 32);
        const deep = v.ground - 1 - z;
        c = deep > 1 && g !== 10 ? TONES[MAT.earth][deep > 6 ? 1 : 0] : FLOORS[g][floorTone(g, x, y)];
        dim = 1 - Math.min(0.3, deep * 0.02);
      } else if (m === 0) c = [20, 22, 24];
      else {
        const row = MATERIALS[m];
        c = TONES[m][tone(row.pattern, x, y)];
        if (raw & CRACK && (x + y) & 1) dim = 0.72;
      }
      data[at] = c[0] * dim;
      data[at + 1] = c[1] * dim;
      data[at + 2] = c[2] * dim;
      data[at + 3] = Math.max(0, z + 1);
      this.top = Math.max(this.top, z + 1 - v.ground);
    }
  }

  /** Paints the columns of changed bricks; returns the box they lie in. */
  follow(dirty) {
    const v = this.world.vox, done = new Set();
    let x0 = Infinity, y0 = Infinity, x1 = -1, y1 = -1;
    for (const b of dirty) {
      const i = b % (v.bx * v.by);
      if (done.has(i)) continue;
      done.add(i);
      this.column(i);
      const x = i % v.bx, y = (i / v.bx) | 0;
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    }
    return x1 < 0 ? null : [x0 * 8, y0 * 8, x1 * 8 + 7, y1 * 8 + 7];
  }
}
