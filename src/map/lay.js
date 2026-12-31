// Laying matter in a site's own frame. A ground is drawn going east; the frame
// turns it by quarters and may mirror it, and every box, leaf, lamp and prop
// goes through the same turn.

import { put } from '../sim/items.js';
import { GROUND, MAT } from '../sim/materials.js';
import { hang } from '../sim/doors.js';
import { PROPS } from '../data/props.js';
import { RES } from '../sim/voxels.js';

export const WALL_H = 2.7;
/** What takes more ground than this (m2) is not moved by anyone. */
const MOVES = 3;

export class Lay {
  /** A frame over a ground `w` by `h` metres before it is turned. */
  constructor(w, h, quarter = 0, mirrored = false) {
    this.w = w;
    this.h = h;
    this.q = quarter & 3;
    this.mirrored = mirrored;
    this.size = this.q & 1 ? [h, w] : [w, h];
    this.world = null;
    this.zones = [];
  }

  /** A place in the frame as the world has it. */
  at(x, y) {
    const v = this.mirrored ? this.h - y : y;
    switch (this.q) {
      case 1: return [this.h - v, x];
      case 2: return [this.w - x, this.h - v];
      case 3: return [v, this.w - x];
      default: return [x, v];
    }
  }

  /** A direction in the frame as an angle in the world. */
  angle(a) {
    return (this.mirrored ? -a : a) + (this.q * Math.PI) / 2;
  }

  rect(x0, y0, x1, y1) {
    const a = this.at(x0, y0), b = this.at(x1, y1);
    return [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])];
  }

  box(x0, y0, z0, x1, y1, z1, m) {
    const [a, b, c, d] = this.rect(x0, y0, x1, y1);
    this.world.vox.box(a, b, z0, c, d, z1, m === 0 ? 0 : MAT[m] ?? m);
  }

  surface(x0, y0, x1, y1, ground, roof = null) {
    this.world.surface(...this.rect(x0, y0, x1, y1), ground === null ? null : GROUND[ground], roof);
  }

  lamp(x, y, more) {
    this.world.addLamp(...this.at(x, y), more);
  }

  /** Open ground with a name, for cover and standing room. */
  zone(name, r) {
    this.zones.push({ name, r });
  }

  /** The same under a roof: it is furnished, and lit unless said otherwise. */
  room(name, r, lit = true) {
    this.zones.push({ name, r, inside: true, lit });
  }

  /** Walls round a rectangle, each side with its openings, in the order given. */
  walls([x0, y0, x1, y1], { t, m }, sides, h = WALL_H) {
    const line = { s: [x0, y0, x1, y0], n: [x0, y1, x1, y1], w: [x0, y0, x0, y1], e: [x1, y0, x1, y1] };
    for (const [side, openings] of Object.entries(sides)) this.wall(...line[side], t, m, { h, openings });
  }

  /** A leaf hung in a gap from (x, y), `length` along `a` (frame angle). */
  door(x, y, a, length, kind) {
    if (kind === 'broken' || kind === 'none') return;
    const hinge = this.at(x, y);
    if (kind === 'double') {
      const half = length / 2;
      const end = this.at(x + Math.cos(a) * length, y + Math.sin(a) * length);
      hang(this.world, { x: hinge[0], y: hinge[1], a: this.angle(a), length: half - 0.01 });
      hang(this.world, { x: end[0], y: end[1], a: this.angle(a + Math.PI), length: half - 0.01 });
    } else hang(this.world, { x: hinge[0], y: hinge[1], a: this.angle(a), length, kind });
  }

  /**
   * A straight wall along x or y, `thick` across, with openings. Each opening:
   * { at (m along), wide, kind: 'door' | 'window' | 'gap', leaf, sill }.
   */
  wall(x0, y0, x1, y1, thick, m, { h = WALL_H, openings = [] } = {}) {
    const along = Math.abs(x1 - x0) >= Math.abs(y1 - y0);
    const t = thick / 2;
    const len = along ? x1 - x0 : y1 - y0;
    const part = (a, b, z0, z1, mat, k = t) => {
      if (b - a < 0.01 || z1 - z0 < 0.01) return;
      if (along) this.box(x0 + a, y0 - k, z0, x0 + b, y0 + k, z1, mat);
      else this.box(x0 - k, y0 + a, z0, x0 + k, y0 + b, z1, mat);
    };
    let from = 0;
    for (const o of [...openings].sort((p, q) => p.at - q.at)) {
      const a = Math.max(0, o.at - o.wide / 2), b = Math.min(len, o.at + o.wide / 2);
      part(from, a, 0, h, m);
      from = b;
      if (o.kind === 'gap') {
        if (o.top) part(a, b, o.top, h, m);
        continue;
      }
      if (o.kind === 'door') {
        part(a, b, 2.08, h, m);
        const ang = along ? 0 : Math.PI / 2;
        if (along) this.door(x0 + a + 0.02, y0, ang, b - a - 0.04, o.leaf ?? 'hinged');
        else this.door(x0, y0 + a + 0.02, ang, b - a - 0.04, o.leaf ?? 'hinged');
        continue;
      }
      const sill = o.sill ?? 0.95;
      part(a, b, 0, sill, m);
      part(a, b, 2.05, h, m);
      if (o.boarded) for (const z of [sill + 0.08, sill + 0.42, sill + 0.76]) part(a, b, z, z + 0.24, 'wood', 0.02);
      else if (!o.broken) part(a, b, sill, 2.05, 'glass', 0.012);
    }
    part(from, len, 0, h, m);
  }

  /** The space a prop needs turned `turn` quarters: [w, d]. */
  static span(name, turn) {
    const [w, d] = PROPS[name].size;
    return turn & 1 ? [d, w] : [w, d];
  }

  prop(name, cx, cy, turn = 0, rng = null) {
    const p = PROPS[name];
    const spin = (x, y) => [[x, y], [-y, x], [-x, -y], [y, -x]][turn & 3];
    this.loose(name, p, cx, cy, spin);
    if (p.drum) {
      const [r, h, shell, fill] = p.drum;
      const [x, y] = this.at(cx, cy);
      this.world.vox.drum(x, y, r, 0, h, MAT[shell]);
      this.world.vox.drum(x, y, r - 0.05, 0.06, h - 0.06, MAT[fill]);
    }
    if (p.tree) this.tree(cx, cy, rng);
    for (const [x0, y0, z0, x1, y1, z1, m] of p.boxes) {
      const a = spin(x0, y0), b = spin(x1, y1);
      this.box(cx + Math.min(a[0], b[0]), cy + Math.min(a[1], b[1]), z0, cx + Math.max(a[0], b[0]), cy + Math.max(a[1], b[1]), z1, m);
    }
    if (p.fuel) {
      const f = spin(p.fuel[0], p.fuel[1]);
      const [x, y] = this.at(cx + f[0], cy + f[1]);
      this.world.fuel.set(`${x.toFixed(2)},${y.toFixed(2)}`, { x, y, r: name === 'drum' ? 0.35 : 0.5, gone: false, lit: 0 });
    }
    if (p.radio) {
      const [x0, y0, z0, x1, y1, z1] = p.radio, points = [];
      for (let k = 0; k < 60; k++) {
        const s = spin(x0 + ((x1 - x0) * ((k % 5) + 0.5)) / 5, y0 + ((y1 - y0) * ((Math.floor(k / 5) % 3) + 0.5)) / 3);
        points.push([...this.at(cx + s[0], cy + s[1]), z0 + ((z1 - z0) * (Math.floor(k / 15) + 0.5)) / 4]);
      }
      this.world.radio = { points, on: true };
    }
    const [x, y] = this.at(cx, cy);
    if (p.stores) {
      const store = this.world.items.make(p.stores);
      put(store, { at: 'fixture', x, y });
      this.world.stores.push(store);
    }
  }

  /** Notes a thing that is not built in, before it is laid: the box it will be in, if nothing else is. */
  loose(name, p, cx, cy, spin) {
    if (p.fixed || p.tree || p.size[0] * p.size[1] > MOVES) return;
    const { vox, things } = this.world, [r, h] = p.drum ?? [], at = [Infinity, Infinity, -Infinity, -Infinity, 1];
    for (const [x0, y0, , x1, y1, z1] of p.drum ? [[-r, -r, 0, r, r, h]] : p.boxes) {
      const a = spin(x0, y0), b = spin(x1, y1), q = this.rect(cx + a[0], cy + a[1], cx + b[0], cy + b[1]);
      // A drum's round is cut to whole voxels outward; boxes to the nearest.
      const [lo, hi] = p.drum ? [Math.floor, (v) => Math.ceil(v) + 1] : [Math.round, Math.round];
      for (const k of [0, 1]) { at[k] = Math.min(at[k], lo(q[k] * RES)); at[k + 2] = Math.max(at[k + 2], hi(q[k + 2] * RES), at[k] + 1); }
      at[4] = Math.max(at[4], Math.round(z1 * RES));
    }
    const [x0, y0, x1, y1, z1] = at, g = vox.ground;
    for (let z = g; z < g + z1; z += 3) for (let y = y0; y < y1; y += 2) for (let x = x0; x < x1; x += 2) if (vox.raw(x, y, z) !== 0) return;
    things.push({ id: things.length, name: name.replace('_', ' '), x0, y0, x1, y1, z1: g + z1 });
  }

  tree(cx, cy, rng) {
    const { vox } = this.world;
    const [x, y] = this.at(cx, cy);
    const r = rng.range(0.14, 0.24);
    vox.drum(x, y, r, 0, 3, MAT.trunk);
    // Roots, and a broken ring of leaves about head height and over.
    for (let k = 0; k < 4; k++) {
      const a = rng.next() * 6.28;
      vox.drum(x + Math.cos(a) * r, y + Math.sin(a) * r, 0.09, 0, 0.16, MAT.trunk);
    }
    for (let k = 0; k < 7; k++) {
      const a = rng.next() * 6.28, d = rng.range(0.35, 1), s = rng.range(0.22, 0.42), z = rng.range(2.05, 2.6);
      // A branch out to each spray of leaves, so it hangs from something.
      for (let q = r * 0.7; q < d; q += 0.03) vox.box(x + Math.cos(a) * q - 0.03, y + Math.sin(a) * q - 0.03, z + 0.03, x + Math.cos(a) * q + 0.03, y + Math.sin(a) * q + 0.03, z + 0.1, MAT.trunk);
      vox.drum(x + Math.cos(a) * d, y + Math.sin(a) * d, s, z, z + rng.range(0.15, 0.35), MAT.leaves);
    }
  }
}
