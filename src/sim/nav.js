// The walking grid, read from the matter: quarter-metre cells, each open, low
// (to be vaulted) or shut. Feet collide with a finer grid of eighths.

import { GROUND } from './materials.js';
import { RES } from './voxels.js';

/** Fine cells a metre, for bodies; and coarse ones, for routes. */
const FINE = 8;
export const CELL = 4;
/** Half a body's width (m). */
export const RADIUS = 0.25;

export const OPEN = 0, LOW = 1, SHUT = 2;
/** A search this long asks whether its goal is shut in, by up to so many cells round it. */
const LONG = 3000, POCKET = 6000;
const STEP_TOP = Math.round(0.3 * RES), VAULT_TOP = Math.round(1.05 * RES), HEAD = Math.round(1.8 * RES);

export class Nav {
  /** Read from the matter and the ground under it, or from what another has `read` of the same. */
  constructor(vox, ground, read = null) {
    this.vox = vox;
    /** What kind of ground each fine cell is: nobody gets through deep water. */
    this.ground = ground;
    this.fw = vox.nx / (RES / FINE);
    this.fh = vox.ny / (RES / FINE);
    this.fine = new Uint8Array(this.fw * this.fh);
    /** The ground's height under each fine cell (cm, craters and ditches). */
    this.level = new Int8Array(this.fw * this.fh);
    this.w = this.fw / (FINE / CELL);
    this.h = this.fh / (FINE / CELL);
    this.way = new Uint8Array(this.w * this.h);
    this.version = 0;
    const n = this.w * this.h;
    vox.columns.clear();
    if (read) return void Object.assign(this, read);
    for (let i = 0; i < vox.bx * vox.by; i++) this.column(i);
    for (let i = 0; i < n; i++) this.widen(vox.brickX(i), vox.brickY(i));
  }

  /** A page looking at the ground need not keep a search of its own. */
  search() {
    const n = this.w * this.h;
    this.cost = new Float32Array(n);
    this.from = new Int32Array(n);
    this.mark = new Uint32Array(n);
    this.done = new Uint32Array(n);
    this.priced = new Uint32Array(n);
    this.toll = new Float32Array(n);
    this.heap = new Heap();
    this.turn = 0;
  }

  outside(a, b) {
    const v = this.vox;
    return a * 8 < v.x0 || b * 8 < v.y0 || a * 8 >= v.x1 || b * 8 >= v.y1;
  }

  off(a, b) {
    const v = this.vox;
    return a * 4 < v.x0 || b * 4 < v.y0 || a * 4 >= v.x1 || b * 4 >= v.y1;
  }

  /** Reads one brick column's four fine cells. */
  column(i) {
    this.read(i);
    const base = (i % this.vox.bx) * 2 + ((i / this.vox.bx) | 0) * this.fw * 2;
    for (const k of [base, base + 1, base + this.fw, base + this.fw + 1]) if (this.ground[k] === GROUND.deep) this.fine[k] = SHUT;
  }

  /** What the matter makes of them. */
  read(i) {
    const v = this.vox;
    // The fine grid wraps at exactly the same columns as the matter.
    const layer = v.bx * v.by, g = v.ground;
    const base = (i % v.bx) * 2 + ((i / v.bx) | 0) * this.fw * 2;
    const top = v.index[i + layer * ((g >> 3) - 1)];
    let any = false;
    for (let bz = (g + STEP_TOP) >> 3; bz <= (g + HEAD - 1) >> 3; bz++) {
      if (v.index[i + layer * bz] !== 0) { any = true; break; }
    }
    if (!any && top < 0) {
      const next = base + this.fw;
      this.level[base] = this.level[base + 1] = this.level[next] = this.level[next + 1] = 0;
      this.fine[base] = this.fine[base + 1] = this.fine[next] = this.fine[next + 1] = OPEN;
      return;
    }
    for (let cy = 0; cy < 2; cy++) {
      for (let cx = 0; cx < 2; cx++) {
        const fi = base + cx + this.fw * cy;
        this.level[fi] = top < 0 ? 0 : Math.round(v.floor((v.brickX(i) * 8 + cx * 4 + 2) / RES, (v.brickY(i) * 8 + cy * 4 + 2) / RES) * 100);
        if (!any) {
          this.fine[fi] = OPEN;
          continue;
        }
        let low = 0, high = 0;
        for (let z = g + STEP_TOP; z < g + HEAD; z++) {
          // Nothing in all the brick: on to the next.
          const slot = v.index[i + layer * (z >> 3)];
          if (!slot) { z |= 7; continue; }
          if (low >= 5 && z < g + VAULT_TOP) { z = g + VAULT_TOP - 1; continue; }
          let here = 0;
          if (slot < 0) here = 16;
          else {
            const at = slot * 512 + cx * 4 + cy * 32 + (z & 7) * 64;
            for (let k = 0; k < 16 && here < 5; k++) if (v.store[at + (k & 3) + (k >> 2) * 8] !== 0) here++;
          }
          if (here === 0) continue;
          if (z < g + VAULT_TOP) low += here;
          else high += here;
          if (high >= 5) break;
        }
        this.fine[fi] = high >= 5 ? SHUT : low >= 5 ? LOW : OPEN;
      }
    }
  }

  /** What a body's width makes of a route cell. */
  widen(x, y) {
    let worst = OPEN;
    const x0 = x * 2 - 1, y0 = y * 2 - 1, cell = this.vox.brickAt(x, y, 0);
    if (this.off(x0, y0) || this.off(x0 + 3, y0 + 3)) return void (this.way[cell] = SHUT);
    for (let b = y0; b < y0 + 4; b++) {
      for (let a = x0; a < x0 + 4; a++) {
        const f = this.fine[this.vox.fineAt(a, b)];
        if (f === SHUT) return void (this.way[cell] = SHUT);
        if (f > worst) worst = f;
      }
    }
    this.way[cell] = worst;
  }

  /** Catches up with what changed in the matter. */
  follow() {
    const { columns } = this.vox;
    if (columns.size === 0) return;
    for (const i of columns) {
      this.column(i);
      const x = this.vox.brickX(i), y = this.vox.brickY(i);
      for (let b = y - 1; b <= y + 1; b++) {
        for (let a = x - 1; a <= x + 1; a++) if (!this.outside(a, b)) this.widen(a, b);
      }
    }
    columns.clear();
    this.version++;
  }

  fineAt(x, y) {
    const a = Math.floor(x * FINE), b = Math.floor(y * FINE);
    return this.off(a, b) ? SHUT : this.fine[this.vox.fineAt(a, b)];
  }

  levelAt(x, y) {
    const a = Math.floor(x * FINE), b = Math.floor(y * FINE);
    return this.off(a, b) ? 0 : this.level[this.vox.fineAt(a, b)] / 100;
  }

  wayAt(x, y) {
    const a = Math.floor(x * CELL), b = Math.floor(y * CELL);
    return this.outside(a, b) ? SHUT : this.way[this.vox.brickAt(a, b, 0)];
  }

  /**
   * Moves a circle out of cells that are not open. Returns the place it can
   * have, and whether it fits there: between two walls it may not.
   */
  slide(x, y, r) {
    for (let pass = 0; pass < 6; pass++) {
      const x0 = Math.floor((x - r) * FINE), x1 = Math.floor((x + r) * FINE);
      const y0 = Math.floor((y - r) * FINE), y1 = Math.floor((y + r) * FINE);
      let deep = 0, px = 0, py = 0;
      for (let b = y0; b <= y1; b++) {
        for (let a = x0; a <= x1; a++) {
          const f = this.off(a, b) ? SHUT : this.fine[this.vox.fineAt(a, b)];
          if (f < LOW) continue;
          const nx = Math.max(a / FINE, Math.min(x, (a + 1) / FINE)), ny = Math.max(b / FINE, Math.min(y, (b + 1) / FINE));
          let dx = x - nx, dy = y - ny;
          let d = Math.hypot(dx, dy);
          if (d >= r) continue;
          if (d < 1e-6) {
            dx = x - (a + 0.5) / FINE;
            dy = y - (b + 0.5) / FINE;
            d = Math.hypot(dx, dy) || 1;
            if (r > deep) { deep = r; px = dx / d; py = dy / d; }
          } else if (r - d > deep) {
            deep = r - d; px = dx / d; py = dy / d;
          }
        }
      }
      if (deep === 0) return [x, y, true];
      x += px * (deep + 1e-4);
      y += py * (deep + 1e-4);
    }
    return [x, y, false];
  }

  /** The nearest walkable cell's middle to a point, within `reach` metres. */
  near(x, y, reach = 3) {
    const cx = Math.floor(x * CELL), cy = Math.floor(y * CELL);
    const most = Math.ceil(reach * CELL);
    for (let r = 0; r <= most; r++) {
      let best = null, far = Infinity;
      for (let b = cy - r; b <= cy + r; b++) {
        for (let a = cx - r; a <= cx + r; a++) {
          if (Math.max(Math.abs(a - cx), Math.abs(b - cy)) !== r) continue;
          if (this.outside(a, b) || this.way[this.vox.brickAt(a, b, 0)] !== OPEN) continue;
          const d = Math.hypot((a + 0.5) / CELL - x, (b + 0.5) / CELL - y);
          if (d < far) { far = d; best = { x: (a + 0.5) / CELL, y: (b + 0.5) / CELL }; }
        }
      }
      if (best) return best;
    }
    return null;
  }

  /**
   * A route from (ax, ay) to (bx, by): points in metres, the last the goal,
   * or null. `price(cellX, cellY)` adds to a cell's cost; low cover costs
   * `vault` cells to cross. The search gives up after `most` cells. A cell that
   * is not open costs what `soft(cellX, cellY)` says instead, unless that is null.
   */
  route(ax, ay, bx, by, { price = null, vault = 5, most = 40000, soft = null } = {}) {
    const start = this.near(ax, ay, 1.5), goal = this.near(bx, by, 2.5);
    if (!start || !goal) return null;
    if (!this.heap) this.search();
    const { vox, way, cost, from, mark, done } = this;
    const turn = ++this.turn;
    const sx = Math.floor(start.x * CELL), sy = Math.floor(start.y * CELL);
    const gx = Math.floor(goal.x * CELL), gy = Math.floor(goal.y * CELL);
    const s = vox.brickAt(sx, sy, 0), g = vox.brickAt(gx, gy, 0);
    const guess = (x, y) => {
      const dx = Math.abs(x - gx), dy = Math.abs(y - gy);
      // Eager: far fewer cells looked at, for a way some 3% longer.
      return 1.8 * (Math.max(dx, dy) + 0.4142 * Math.min(dx, dy));
    };
    const heap = this.heap;
    heap.size = 0;
    cost[s] = 0; from[s] = -1; mark[s] = turn;
    heap.push(s, guess(sx, sy));
    let looked = 0;
    while (heap.size > 0) {
      const i = heap.pop();
      if (done[i] === turn) continue;
      done[i] = turn;
      if (i === g) return this.trace(g, bx, by);
      if (++looked > most || (looked === LONG && !soft && this.shutIn(g, s))) return null;
      const x = vox.brickX(i), y = vox.brickY(i);
      for (let k = 0; k < 8; k++) {
        const a = x + DX[k], b = y + DY[k];
        if (this.outside(a, b)) continue;
        const j = vox.brickAt(a, b, 0);
        const c = way[j];
        if (done[j] === turn) continue;
        const through = c === OPEN ? 0 : soft?.(a, b) ?? (c === LOW ? vault : null);
        if (through === null) continue;
        if (k > 3 && (way[vox.brickAt(x, b, 0)] !== OPEN || way[vox.brickAt(a, y, 0)] !== OPEN)) continue;
        let step = (k > 3 ? 1.4142 : 1) + through;
        if (price) {
          if (this.priced[j] !== turn) { this.priced[j] = turn; this.toll[j] = price(a, b); }
          step += this.toll[j];
        }
        const total = cost[i] + step;
        if (mark[j] === turn && total >= cost[j]) continue;
        mark[j] = turn; cost[j] = total; from[j] = i;
        heap.push(j, total + guess(a, b));
      }
    }
    return null;
  }

  /** Whether a cell is, or would be but for the matter in these boxes (voxels), open. */
  openBut(x, y, boxes) {
    const n = RES / FINE;
    for (let b = y * 2 - 1; b < y * 2 + 3; b++) for (let a = x * 2 - 1; a < x * 2 + 3; a++) {
      if (this.off(a, b)) return false;
      if (this.fine[this.vox.fineAt(a, b)] !== OPEN && !boxes.some((t) => a * n < t.x1 && (a + 1) * n > t.x0 && b * n < t.y1 && (b + 1) * n > t.y0)) return false;
    }
    return true;
  }

  /** Whether a cell is in a small part of the ground with no way out, and `from` is not in it as well. */
  shutIn(cell, from) {
    const seen = new Set([cell]);
    for (const i of seen) {
      if (seen.size > POCKET) return false;
      const x = this.vox.brickX(i), y = this.vox.brickY(i);
      for (let k = 0; k < 4; k++) {
        const a = x + DX[k], b = y + DY[k], j = this.vox.brickAt(a, b, 0);
        if (!this.outside(a, b) && this.way[j] !== SHUT) seen.add(j);
      }
    }
    return !seen.has(from);
  }

  trace(end, bx, by) {
    const cells = [];
    for (let i = end; i >= 0; i = this.from[i]) cells.push(i);
    cells.reverse();
    const at = (i) => [(this.vox.brickX(i) + 0.5) / CELL, (this.vox.brickY(i) + 0.5) / CELL];
    // Keep only the corners a straight walk cannot cut.
    const out = [];
    let a = 0;
    while (a < cells.length - 1) {
      let b = Math.min(cells.length - 1, a + 24);
      while (b > a + 1 && !this.straight(at(cells[a]), at(cells[b]))) b--;
      out.push(at(cells[b]));
      a = b;
    }
    if (this.wayAt(bx, by) === OPEN && out.length > 0) out[out.length - 1] = [bx, by];
    return out.length > 0 ? out : [[bx, by]];
  }

  /** Whether a body can walk the straight line between two points. */
  straight(p, q) {
    const l = Math.hypot(q[0] - p[0], q[1] - p[1]);
    const n = Math.ceil(l * CELL * 2);
    for (let i = 0; i <= n; i++) {
      const t = n === 0 ? 0 : i / n;
      if (this.wayAt(p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t) !== OPEN) return false;
    }
    return true;
  }

  /** Every cell that can be walked to from a point, as a mask. */
  flood(x, y) {
    const seen = new Uint8Array(this.w * this.h);
    const s = this.near(x, y, 2);
    if (!s) return seen;
    const list = [this.vox.brickAt(Math.floor(s.x * CELL), Math.floor(s.y * CELL), 0)];
    seen[list[0]] = 1;
    while (list.length > 0) {
      const i = list.pop();
      const cx = this.vox.brickX(i), cy = this.vox.brickY(i);
      for (let k = 0; k < 4; k++) {
        const a = cx + DX[k], b = cy + DY[k];
        if (this.outside(a, b)) continue;
        const j = this.vox.brickAt(a, b, 0);
        if (seen[j] || this.way[j] === SHUT) continue;
        seen[j] = 1;
        list.push(j);
      }
    }
    return seen;
  }

  reached(mask, x, y) {
    const a = Math.floor(x * CELL), b = Math.floor(y * CELL);
    return !this.outside(a, b) && mask[this.vox.brickAt(a, b, 0)] === 1;
  }
}

const DX = [1, -1, 0, 0, 1, 1, -1, -1];
const DY = [0, 0, 1, -1, 1, -1, 1, -1];

/** A binary heap of (item, key), least key first, kept between searches. */
export class Heap {
  constructor() {
    this.items = new Int32Array(4096);
    this.keys = new Float64Array(4096);
    this.size = 0;
  }

  push(item, key) {
    if (this.size === this.items.length) {
      const items = new Int32Array(this.size * 2), keys = new Float64Array(this.size * 2);
      items.set(this.items);
      keys.set(this.keys);
      this.items = items;
      this.keys = keys;
    }
    const { items, keys } = this;
    let i = this.size++;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (keys[p] <= key) break;
      items[i] = items[p]; keys[i] = keys[p];
      i = p;
    }
    items[i] = item; keys[i] = key;
  }

  pop() {
    const { items, keys } = this;
    const top = items[0], n = --this.size;
    const item = items[n], key = keys[n];
    let i = 0;
    for (;;) {
      let c = 2 * i + 1;
      if (c >= n) break;
      if (c + 1 < n && keys[c + 1] < keys[c]) c++;
      if (keys[c] >= key) break;
      items[i] = items[c]; keys[i] = keys[c];
      i = c;
    }
    items[i] = item; keys[i] = key;
    return top;
  }
}
