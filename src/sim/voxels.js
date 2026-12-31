// The still matter: 32 voxels a metre, kept as sparse bricks of 8 x 8 x 8.
// A brick is absent (0), one material throughout (negative), or a slot in the
// shared store (positive). Rounds, eyes, ears, feet and the picture all read
// this one grid.

import { OPAQUE } from './materials.js';

export const RES = 32;
/** Side of one land tile in metres. */
export const TILE = 32;
export const VOX = 1 / RES;
const BRICK = 8;
/** Earth below the ground's surface (m); craters and ditches are cut in it. */
const DEPTH = 0.75;
/** Matter stands no higher than this over the ground (m). */
const TOP = 3;
export const CRACK = 128;
const NUDGE = 1e-4;

// A fixed ground has mask -1. Only smaller moving grounds of irregular
// size need a remainder, including for places west and south of zero.
export const wrap = (i, mask, n) => mask < -1 ? ((i % n) + n) % n : i & mask;

export class Voxels {
  /** An empty world w by h metres with solid earth under it. */
  constructor(w, h, earth, x = 0, y = 0) {
    this.bx = Math.ceil((w * RES) / BRICK);
    this.by = Math.ceil((h * RES) / BRICK);
    this.bz = Math.ceil(((DEPTH + TOP) * RES) / BRICK);
    this.nx = this.bx * BRICK;
    this.ny = this.by * BRICK;
    this.nz = this.bz * BRICK;
    this.w = this.nx * VOX;
    this.h = this.ny * VOX;
    // A power of two wraps with two bits of arithmetic.
    this.mx = (this.bx & (this.bx - 1)) === 0 ? this.bx - 1 : -1;
    this.my = (this.by & (this.by - 1)) === 0 ? this.by - 1 : -1;
    this.partial = x !== 0 || y !== 0;
    this.bounds(x, y, x + this.w, y + this.h);
    this.ground = Math.round(DEPTH * RES);
    this.index = new Int32Array(this.bx * this.by * this.bz);
    this.store = new Uint8Array(512 * 4096);
    this.used = 1;
    this.free = [];
    this.patterns = new Map();
    this.shared = new Map();
    /** Bricks changed since the picture last read them. */
    this.dirty = new Set();
    /** Brick columns changed since the walking grid last read them. */
    this.columns = new Set();
    this.index.fill(-earth, 0, this.bx * this.by * (this.ground / BRICK));
    this.edits = 0;
  }

  bounds(x, y, right, top) {
    if (!Number.isInteger(x * 4) || !Number.isInteger(y * 4)) throw new RangeError('Bad brick origin');
    if (x && this.mx === -1) this.mx = -2;
    if (y && this.my === -1) this.my = -2;
    this.x0 = x * RES; this.y0 = y * RES;
    this.x1 = right * RES; this.y1 = top * RES;
  }

  contains(x, y) {
    return x * RES >= this.x0 && y * RES >= this.y0 && x * RES < this.x1 && y * RES < this.y1;
  }

  brickAt(bx, by, bz) {
    return wrap(bx, this.mx, this.bx) + this.bx * (wrap(by, this.my, this.by) + this.by * bz);
  }

  brickX(i) {
    const start = this.x0 >> 3;
    return start + wrap(i % this.bx - start, this.mx, this.bx);
  }

  brickY(i) {
    const start = this.y0 >> 3;
    return start + wrap(Math.floor(i / this.bx) % this.by - start, this.my, this.by);
  }

  fineAt(a, b) {
    return wrap(a, this.mx * 2 + 1, this.bx * 2) + this.bx * 2 * wrap(b, this.my * 2 + 1, this.by * 2);
  }

  /** The material at voxel (x, y, z), its crack bit included; 0 is air. */
  raw(x, y, z) {
    if (x < this.x0 || y < this.y0 || z < 0 || x >= this.x1 || y >= this.y1 || z >= this.nz) return 0;
    const slot = this.index[this.brickAt(x >> 3, y >> 3, z >> 3)];
    if (slot === 0) return 0;
    if (slot < 0) return -slot;
    return this.store[slot * 512 + (x & 7) + 8 * ((y & 7) + 8 * (z & 7))];
  }

  /** The material at a place in metres, z over the ground's surface. */
  at(x, y, z) {
    return this.raw(Math.floor(x * RES), Math.floor(y * RES), Math.floor(z * RES) + this.ground) & 127;
  }

  /** The hash is only a hint. Cracks count too. */
  pattern(cells, slots) {
    const words = new Uint32Array(cells.buffer, cells.byteOffset, 128);
    let hash = 0;
    for (let i = 0; i < 128; i++) {
      hash = Math.imul(hash ^ words[i], 16777619);
      hash ^= hash >>> 16;
    }
    let bucket = this.patterns.get(hash);
    if (!bucket) this.patterns.set(hash, (bucket = []));
    for (const old of bucket) {
      const had = new Uint32Array(this.store.buffer, this.store.byteOffset + old * 512, 128);
      let i = 0;
      while (i < 128 && had[i] === words[i]) i++;
      if (i === 128) return old;
    }
    const slot = this.allocate();
    this.store.set(cells, slot * 512);
    bucket.push(slot);
    this.shared.set(slot, { hash, count: 0 });
    slots.push(slot);
    return slot;
  }

  release(slot) {
    const p = this.shared.get(slot);
    if (p) {
      if (--p.count > 0) return;
      const bucket = this.patterns.get(p.hash);
      if (bucket.length === 1) this.patterns.delete(p.hash);
      else bucket.splice(bucket.indexOf(slot), 1);
      this.shared.delete(slot);
    }
    this.free.push(slot);
  }

  allocate() {
    let slot = this.free.pop();
    if (slot === undefined) {
      slot = this.used++;
      if (this.used * 512 > this.store.length) {
        const grown = new Uint8Array(this.store.length * 2);
        grown.set(this.store);
        this.store = grown;
      }
    }
    return slot;
  }

  slotFor(brick) {
    const now = this.index[brick];
    if (now > 0 && !this.shared.has(now)) return now;
    if (now > 0) this.release(now);
    const slot = this.allocate();
    if (now <= 0) this.store.fill(-now, slot * 512, slot * 512 + 512);
    else if (slot !== now) this.store.copyWithin(slot * 512, now * 512, now * 512 + 512);
    this.index[brick] = slot;
    return slot;
  }

  set(x, y, z, m) {
    if (x < this.x0 || y < this.y0 || z < 0 || x >= this.x1 || y >= this.y1 || z >= this.nz) return;
    const brick = this.brickAt(x >> 3, y >> 3, z >> 3);
    const now = this.index[brick];
    if (now <= 0 && -now === m) return;
    const slot = this.slotFor(brick);
    const cell = slot * 512 + (x & 7) + 8 * ((y & 7) + 8 * (z & 7));
    if (this.store[cell] === m) return;
    this.store[cell] = m;
    this.touch(x >> 3, y >> 3, z >> 3, 1);
  }

  /** Physical column of the first brick of a tile. */
  tileAt(bx, by) {
    const mask = ~(TILE * 4 - 1);
    return this.brickAt(bx & mask, by & mask, 0);
  }

  /** Notes that a brick written to directly has changed. */
  touch(bx, by, bz, count) {
    this.edits += count;
    this.dirty.add(this.brickAt(bx, by, bz));
    this.tiles?.add(this.tileAt(bx, by));
    if (count > 0) this.columns.add(this.brickAt(bx, by, 0));
  }

  /** Makes a brick what another grid has there: its index there, and its cells if it has any. */
  brick(b, is, cells) {
    if (is > 0) {
      // The slot first: finding one may make the store anew.
      const slot = this.slotFor(b);
      this.store.set(cells, slot * 512);
    } else {
      if (this.index[b] > 0) this.release(this.index[b]);
      this.index[b] = is;
    }
    this.dirty.add(b);
    this.tiles?.add(this.tileAt(this.brickX(b), this.brickY(b)));
    this.columns.add(b % (this.bx * this.by));
  }

  /** Fills a box given in voxels, high ends left out. */
  fill(x0, y0, z0, x1, y1, z1, m) {
    x0 = Math.max(this.x0, x0); y0 = Math.max(this.y0, y0); z0 = Math.max(0, z0);
    x1 = Math.min(this.x1, x1); y1 = Math.min(this.y1, y1); z1 = Math.min(this.nz, z1);
    if (x0 >= x1 || y0 >= y1 || z0 >= z1) return;
    for (let bz = z0 >> 3; bz <= (z1 - 1) >> 3; bz++) {
      for (let by = y0 >> 3; by <= (y1 - 1) >> 3; by++) {
        for (let bx = x0 >> 3; bx <= (x1 - 1) >> 3; bx++) {
          const ax = Math.max(x0, bx * 8), ex = Math.min(x1, bx * 8 + 8);
          const ay = Math.max(y0, by * 8), ey = Math.min(y1, by * 8 + 8);
          const az = Math.max(z0, bz * 8), ez = Math.min(z1, bz * 8 + 8);
          const brick = this.brickAt(bx, by, bz);
          if ((ex - ax) * (ey - ay) * (ez - az) === 512) {
            if (this.index[brick] > 0) this.release(this.index[brick]);
            this.index[brick] = -m;
          } else {
            const base = this.slotFor(brick) * 512;
            for (let z = az; z < ez; z++) {
              for (let y = ay; y < ey; y++) {
                const row = base + 8 * ((y & 7) + 8 * (z & 7));
                this.store.fill(m, row + (ax & 7), row + (ax & 7) + ex - ax);
              }
            }
          }
          this.dirty.add(brick);
          this.tiles?.add(this.tileAt(bx, by));
          this.columns.add(this.brickAt(bx, by, 0));
        }
      }
    }
    this.edits++;
  }

  /** Fills a box in metres (z over the ground), at least one voxel thick. */
  box(x0, y0, z0, x1, y1, z1, m) {
    const lo = (v) => Math.round(v * RES);
    const ax = lo(x0), ay = lo(y0), az = lo(z0);
    this.fill(ax, ay, az + this.ground, Math.max(ax + 1, lo(x1)), Math.max(ay + 1, lo(y1)), Math.max(az + 1, lo(z1)) + this.ground, m);
  }

  /** Whether there is any matter in a box given in voxels, high ends left out. */
  any(x0, y0, z0, x1, y1, z1) {
    for (let z = z0; z < z1; z++) for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) if (this.raw(x, y, z) !== 0) return true;
    return false;
  }

  /** The matter in a box within the grid, row by row along x, cracks and all. `into` has rows `wide` long, the first at `at`. */
  read(x0, y0, z0, x1, y1, z1, into = new Uint8Array((x1 - x0) * (y1 - y0) * (z1 - z0)), wide = x1 - x0, deep = y1 - y0, at = 0) {
    for (let z = z0; z < z1; z++) for (let y = y0; y < y1; y++) {
      let o = at + wide * (y - y0 + deep * (z - z0));
      for (let x = x0; x < x1;) {
        const n = Math.min(8 - (x & 7), x1 - x), slot = this.index[this.brickAt(x >> 3, y >> 3, z >> 3)];
        const row = slot * 512 + (x & 7) + 8 * ((y & 7) + 8 * (z & 7));
        for (let k = 0; k < n; k++) into[o + k] = slot > 0 ? this.store[row + k] : -slot;
        x += n;
        o += n;
      }
    }
    return into;
  }

  /** Moves all matter in a box along x or y onto free ground beside it. `cracked` is told where each cracked voxel was. */
  shift(x0, y0, z0, x1, y1, z1, dx, dy, cracked) {
    // The box and the strip it comes onto are written as one, the box in its new place.
    const a = Math.min(x0, x0 + dx), b = Math.min(y0, y0 + dy), c = Math.max(x1, x1 + dx), d = Math.max(y1, y1 + dy), w = c - a, h = d - b;
    const now = this.read(x0, y0, z0, x1, y1, z1, new Uint8Array(w * h * (z1 - z0)), w, h, x0 + dx - a + w * (y0 + dy - b));
    for (let i = 0; i < now.length; i++) if (now[i] & CRACK) cracked(a + (i % w) - dx, b + (Math.floor(i / w) % h) - dy, z0 + Math.floor(i / (w * h)));
    let o = 0;
    for (let z = z0; z < z1; z++) for (let y = b; y < d; y++) for (let x = a; x < c;) {
      const n = Math.min(8 - (x & 7), c - x), brick = this.brickAt(x >> 3, y >> 3, z >> 3);
      let slot = this.index[brick], k = 0;
      if (slot <= 0) while (k < n && now[o + k] === -slot) k++;
      if (k < n) {
        slot = this.slotFor(brick);
        const row = slot * 512 + (x & 7) + 8 * ((y & 7) + 8 * (z & 7));
        for (k = 0; k < n; k++) this.store[row + k] = now[o + k];
      }
      x += n;
      o += n;
    }
    for (let bz = z0 >> 3; bz <= (z1 - 1) >> 3; bz++) for (let by = b >> 3; by <= (d - 1) >> 3; by++) for (let bx = a >> 3; bx <= (c - 1) >> 3; bx++) {
      const brick = this.brickAt(bx, by, bz), slot = this.index[brick];
      this.touch(bx, by, bz, 1);
      // A brick left empty is given back, or a trail of them would lie behind.
      if (slot > 0 && this.store.subarray(slot * 512, slot * 512 + 512).every((m) => m === 0)) {
        this.release(slot);
        this.index[brick] = 0;
      }
    }
  }

  /** An upright cylinder in metres. */
  drum(cx, cy, r, z0, z1, m) {
    const g = this.ground;
    const a = Math.floor((cx - r) * RES), b = Math.ceil((cx + r) * RES);
    const c = Math.floor((cy - r) * RES), d = Math.ceil((cy + r) * RES);
    const r2 = (r * RES) ** 2;
    for (let y = c; y <= d; y++) {
      for (let x = a; x <= b; x++) {
        if ((x + 0.5 - cx * RES) ** 2 + (y + 0.5 - cy * RES) ** 2 > r2) continue;
        for (let z = Math.round(z0 * RES); z < Math.round(z1 * RES); z++) this.set(x, y, z + g, m);
      }
    }
  }

  /**
   * Walks the matter along a ray in metres (`d` a unit vector), calling
   * visit(material, tIn, tOut, x, y, z) for each solid voxel until it returns
   * true or `most` metres are passed. Returns the distance reached, or `most`.
   */
  walk(ox, oy, oz, dx, dy, dz, most, visit) {
    const g = this.ground;
    const px = ox * RES, py = oy * RES, pz = oz * RES + g;
    const ix = dx === 0 ? Infinity : 1 / dx, iy = dy === 0 ? Infinity : 1 / dy, iz = dz === 0 ? Infinity : 1 / dz;
    const end = most * RES;
    let t = 0;
    // Come down to the top of the matter if the ray starts over it.
    if (pz >= this.nz) {
      if (dz >= 0) return most;
      t = (this.nz - pz) * iz + NUDGE;
    }
    const { x0, y0, x1, y1, nz, bx, by, mx, my, index, store } = this;
    for (let guard = 0; guard < 20000 && t < end; guard++) {
      const x = Math.floor(px + dx * t), y = Math.floor(py + dy * t), z = Math.floor(pz + dz * t);
      if (x < x0 || y < y0 || z < 0 || x >= x1 || y >= y1 || z >= nz) return most;
      const slot = index[wrap(x >> 3, mx, bx) + bx * (wrap(y >> 3, my, by) + by * (z >> 3))];
      let size = 1, m = 0;
      if (slot === 0) size = 8;
      else m = slot < 0 ? -slot : store[slot * 512 + (x & 7) + 8 * ((y & 7) + 8 * (z & 7))] & 127;
      const cx = size === 8 ? x & ~7 : x, cy = size === 8 ? y & ~7 : y, cz = size === 8 ? z & ~7 : z;
      const tx = dx === 0 ? Infinity : ((dx > 0 ? cx + size : cx) - px) * ix;
      const ty = dy === 0 ? Infinity : ((dy > 0 ? cy + size : cy) - py) * iy;
      const tz = dz === 0 ? Infinity : ((dz > 0 ? cz + size : cz) - pz) * iz;
      const out = Math.max(t, Math.min(tx, ty, tz));
      if (m !== 0 && visit(m, t * VOX, Math.min(out, end) * VOX, x, y, z)) return t * VOX;
      t = out + NUDGE;
    }
    return most;
  }

  /** How far a look goes before opaque matter stops it (m). */
  see(ox, oy, oz, dx, dy, dz, most) {
    // The same way as `walk`, written out: this runs some hundred thousand
    // times a second.
    const { x0, y0, x1, y1, nz, bx, by, mx, my, index, store } = this;
    const px = ox * RES, py = oy * RES, pz = oz * RES + this.ground, end = most * RES;
    const ix = dx === 0 ? Infinity : 1 / dx, iy = dy === 0 ? Infinity : 1 / dy, iz = dz === 0 ? Infinity : 1 / dz;
    let t = 0;
    if (pz >= nz) {
      if (dz >= 0) return most;
      t = (nz - pz) * iz + NUDGE;
    }
    while (t < end) {
      const x = Math.floor(px + dx * t), y = Math.floor(py + dy * t), z = Math.floor(pz + dz * t);
      // Beyond a complete ground is air. Beyond a strip is unknown.
      if (x < x0 || y < y0 || x >= x1 || y >= y1) return this.partial ? t * VOX : most;
      if (z < 0 || z >= nz) return most;
      const slot = index[wrap(x >> 3, mx, bx) + bx * (wrap(y >> 3, my, by) + by * (z >> 3))];
      let size = 1, cx = x, cy = y, cz = z;
      if (slot === 0) {
        size = 8;
        cx &= ~7; cy &= ~7; cz &= ~7;
      } else if (OPAQUE[slot < 0 ? -slot : store[slot * 512 + (x & 7) + 8 * ((y & 7) + 8 * (z & 7))] & 127] === 1) return t * VOX;
      let out = dx === 0 ? Infinity : ((dx > 0 ? cx + size : cx) - px) * ix;
      if (dy !== 0) { const e = ((dy > 0 ? cy + size : cy) - py) * iy; if (e < out) out = e; }
      if (dz !== 0) { const e = ((dz > 0 ? cz + size : cz) - pz) * iz; if (e < out) out = e; }
      t = (out > t ? out : t) + NUDGE;
    }
    return most;
  }

  /** Whether nothing opaque stands between two points. */
  clear(ax, ay, az, bx, by, bz) {
    const dx = bx - ax, dy = by - ay, dz = bz - az;
    const l = Math.hypot(dx, dy, dz);
    if (l < 1e-6) return true;
    return this.see(ax, ay, az, dx / l, dy / l, dz / l, l) >= l - 1e-6;
  }

  /**
   * The first solid voxel along a ray: { t, m, x, y, z, nx, ny, nz } with the
   * face's normal, or null.
   */
  hit(ox, oy, oz, dx, dy, dz, most) {
    let found = null;
    this.walk(ox, oy, oz, dx, dy, dz, most, (m, t, _out, x, y, z) => {
      found = { t, m, x, y, z, ...this.face(ox, oy, oz, dx, dy, dz, x, y, z) };
      return true;
    });
    return found;
  }

  /** The normal of the face by which a ray enters voxel (x, y, z). */
  face(ox, oy, oz, dx, dy, dz, x, y, z) {
    const near = (o, d, c) => (d === 0 ? -Infinity : ((d > 0 ? c : c + 1) - o) / d);
    const tx = near(ox * RES, dx, x), ty = near(oy * RES, dy, y), tz = near(oz * RES + this.ground, dz, z);
    if (tx >= ty && tx >= tz) return { nx: -Math.sign(dx), ny: 0, nz: 0 };
    if (ty >= tz) return { nx: 0, ny: -Math.sign(dy), nz: 0 };
    return { nx: 0, ny: 0, nz: -Math.sign(dz) };
  }

  /** The height of the ground's surface under a point (m), craters counted. */
  floor(x, y) {
    const vx = Math.floor(x * RES), vy = Math.floor(y * RES);
    for (let z = this.ground - 1; z >= 0; z--) if (this.raw(vx, vy, z) !== 0) return (z + 1 - this.ground) * VOX;
    return -DEPTH;
  }
}
