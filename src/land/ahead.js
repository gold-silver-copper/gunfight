// Tiles before they are needed. Which thread lays a tile changes nothing in it,
// so one that is not there in time is laid on the spot, and the walk is the same.

import { layPlace, layTile } from './ground.js';
import { planLand } from './plan.js';

/** Places laid and kept at hand. */
const AT_HAND = 4;
export const key = ({ x, y }) => `${x},${y}`;

/** Lays tiles of a land, each of its places once for as long as it is at hand. */
export class Layer {
  constructor(seed, size) {
    this.land = planLand(seed, size);
    this.laid = new Map();
  }

  place(n) {
    const had = this.laid.get(n) ?? layPlace(this.land.places[n]);
    this.laid.delete(n);
    this.laid.set(n, had);
    if (this.laid.size > AT_HAND) this.laid.delete(this.laid.keys().next().value);
    return had;
  }

  tile(rect) {
    return layTile(this.land, rect, (n) => this.place(n));
  }
}

export class Ahead {
  constructor(seed, size) {
    this.of = { seed, size };
    this.layer = new Layer(seed, size);
    this.ready = new Map();
    this.asked = new Set();
    /** How many had to be laid on the spot after the first. */
    this.late = 0;
    // Where there are no threads, as in the tests, all are.
    if (typeof Worker === 'undefined') return;
    this.thread = new Worker(new URL('./layer.js', import.meta.url), { type: 'module' });
    this.thread.onmessage = ({ data: { rect, tile } }) => { if (this.asked.delete(key(rect))) this.ready.set(key(rect), tile); };
    this.thread.onerror = () => this.end();
  }

  /** Asks for tiles, the most wanted first, and lets go of those no longer wanted. */
  want(rects) {
    if (!this.thread) return;
    const wanted = new Set(rects.map(key));
    for (const k of this.ready.keys()) if (!wanted.has(k)) this.ready.delete(k);
    for (const k of this.asked) if (!wanted.has(k)) this.asked.delete(k);
    for (const rect of rects) {
      if (this.ready.has(key(rect)) || this.asked.has(key(rect))) continue;
      this.asked.add(key(rect));
      this.thread.postMessage({ ...this.of, rect });
    }
  }

  take(rect) {
    const k = key(rect), tile = this.ready.get(k);
    this.ready.delete(k);
    this.asked.delete(k);
    if (tile) return tile;
    this.late++;
    return this.layer.tile(rect);
  }

  end() {
    this.thread?.terminate();
    this.thread = null;
  }
}
