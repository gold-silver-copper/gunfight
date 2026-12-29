import assert from 'node:assert/strict';
import { test } from 'node:test';
import { RATE, recipes } from '../../src/audio/synth.js';

test('every sound is a sound: finite, not silent, never clipped, and it ends quietly', () => {
  const all = recipes();
  assert.ok(Object.keys(all).length >= 63, `${Object.keys(all).length} families`);
  for (const [name, make] of Object.entries(all)) {
    for (const take of make()) {
      let peak = 0, sum = 0;
      for (const v of take) { assert.ok(Number.isFinite(v), name); peak = Math.max(peak, Math.abs(v)); sum += v; }
      assert.ok(peak > 0.05 && peak <= 1, `${name}: peak ${peak}`);
      assert.ok(Math.abs(sum / take.length) < 0.05, `${name}: leans to one side`);
      if (!name.startsWith('bed.')) assert.ok(Math.abs(take[take.length - 1]) < 0.02, `${name}: ends with a click`);
    }
  }
});

/** The power of a sound under and over a pitch, by one-pole filters. */
function split(data, hz) {
  const a = 1 - Math.exp((-2 * Math.PI * hz) / RATE);
  let l1 = 0, l2 = 0, low = 0, high = 0;
  for (const v of data) {
    l1 += (v - l1) * a;
    l2 += (l1 - l2) * a;
    low += l2 * l2;
    high += (v - l2) ** 2;
  }
  return [low, high];
}

test('a gunshot is a crack with a body, not a held bass note', () => {
  const all = recipes();
  for (const g of ['small', 'pistol', 'magnum', 'rifle', 'heavy', 'shotgun']) {
    for (const take of all[`shot.${g}`]()) {
      const [low, high] = split(take, 150);
      assert.ok(high > low * 1.6, `${g}: ${(high / low).toFixed(2)} times as much over 150 Hz as under`);
      const power = (from, to) => take.slice(from * RATE, to * RATE).reduce((n, v) => n + v * v, 0);
      assert.ok(power(0, 0.1) > 5 * power(0.1, 0.3), `${g}: it is over quickly`);
      const first = take.slice(0, 0.004 * RATE).reduce((m, v) => Math.max(m, Math.abs(v)), 0);
      assert.ok(first > 0.7, `${g}: its front is ${first.toFixed(2)}`);
    }
  }
  const power = (d) => d.reduce((n, v) => n + v * v, 0);
  assert.ok(power(all['quiet.rifle']()[0]) < power(all['shot.rifle']()[0]) / 3);
});
