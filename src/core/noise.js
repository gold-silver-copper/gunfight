// Smooth seeded noise.

import { smooth } from './math.js';
import { hash } from './rng.js';

/** A field of about 0 to 1, in layers each twice as fine and half as strong. */
export function noise(seed, name, layers) {
  const key = hash(seed, name), at = (i, j, n) => {
    let h = Math.imul(key ^ Math.imul(i + 1013, 0x27d4eb2f) ^ Math.imul(j + 7919, 0x165667b1) ^ Math.imul(n + 1, 0xc2b2ae35), 0x85ebca6b);
    h = Math.imul(h ^ (h >>> 13), 0x2c1b3c6d);
    return ((h ^ (h >>> 16)) >>> 0) / 2 ** 32;
  };
  return (x, y) => {
    let sum = 0, all = 0;
    for (let n = 0, fine = 1, weight = 1; n < layers; n++, fine *= 2, weight /= 2) {
      const u = x * fine, v = y * fine, i = Math.floor(u), j = Math.floor(v), a = smooth(u - i), b = smooth(v - j);
      const top = at(i, j, n) * (1 - a) + at(i + 1, j, n) * a, low = at(i, j + 1, n) * (1 - a) + at(i + 1, j + 1, n) * a;
      sum += weight * (top * (1 - b) + low * b);
      all += weight;
    }
    return sum / all;
  };
}
