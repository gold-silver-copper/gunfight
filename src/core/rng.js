// Seeded dice. All chance in the simulation comes from here, so one seed and
// one list of intents always play out the same way.

/** Mixes numbers or strings into one unsigned 32-bit hash. */
export function hash(...parts) {
  let h = 0x811c9dc5;
  for (const part of parts) {
    const s = typeof part === 'string' ? part : String(part);
    for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
    h = Math.imul(h ^ (h >>> 13), 0x5bd1e995);
    h ^= h >>> 15;
  }
  return h >>> 0;
}

export class Rng {
  constructor(seed) {
    this.s = seed >>> 0;
  }

  /** The next number in [0, 1). */
  next() {
    this.s = (this.s + 0x6d2b79f5) >>> 0;
    let t = this.s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  range(lo, hi) {
    return lo + (hi - lo) * this.next();
  }

  /** A whole number from lo to hi, both included. */
  int(lo, hi) {
    return lo + Math.floor(this.next() * (hi - lo + 1));
  }

  chance(p) {
    return this.next() < p;
  }

  pick(list) {
    return list[Math.floor(this.next() * list.length)];
  }

  /** Picks from [value, weight] pairs. */
  weighted(pairs) {
    let total = 0;
    for (const p of pairs) total += p[1];
    let roll = this.next() * total;
    for (const p of pairs) {
      roll -= p[1];
      if (roll < 0) return p[0];
    }
    return pairs[pairs.length - 1][0];
  }

  shuffle(list) {
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(this.next() * (i + 1));
      [list[i], list[j]] = [list[j], list[i]];
    }
    return list;
  }

  /** A roughly normal number of mean 0 and deviation 1. */
  normal() {
    let sum = -3;
    for (let i = 0; i < 6; i++) sum += this.next();
    return sum * 1.41421356;
  }
}
