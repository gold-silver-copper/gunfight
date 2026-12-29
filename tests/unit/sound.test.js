import assert from 'node:assert/strict';
import { test } from 'node:test';
import { recipes } from '../../src/audio/synth.js';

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
