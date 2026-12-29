import assert from 'node:assert/strict';
import { test } from 'node:test';
import { THEMES } from '../../src/data/themes.js';
import { district } from '../../src/map/district.js';
import { quickFight } from '../../src/map/ground.js';
import { QuickFight, PRESETS, Sandbox } from '../../src/modes/quick.js';
import { fair } from '../../src/sim/bots.js';
import { fighting } from '../../src/sim/world.js';
import { autoplay } from '../../tools/autoplay.mjs';

test('every theme lays a ground that can be crossed, with nobody in sight at the start', () => {
  for (const theme of Object.keys(THEMES)) {
    for (const seed of [1, 2, 3]) {
      const g = quickFight({ seed, theme }), w = g.world, me = w.player;
      assert.ok(w.nav.reached(g.reach, g.exit.x, g.exit.y), `${theme} ${seed}`);
      const foes = w.people.filter(fighting);
      assert.ok(foes.length >= 2, `${theme} ${seed}: ${foes.length} hostiles`);
      for (const p of foes) {
        assert.ok(w.nav.reached(g.reach, p.x, p.y), `${theme} ${seed}: someone cannot be reached`);
        assert.ok(!(w.clearLine(me.x, me.y, 1.6, p.x, p.y, 1.6) && w.clearLine(me.x, me.y, 1.6, p.x, p.y, 1)), `${theme} ${seed}: someone is in sight`);
        assert.ok(p.hands, `${theme} ${seed}: a ${p.kind} with empty hands`);
      }
    }
  }
});

test('a district is one place: every block is reached, by streets, and its holds are apart', () => {
  for (let seed = 1; seed <= 12; seed++) {
    const g = district({ seed }), w = g.world, me = w.player, foes = w.people.filter(fighting);
    assert.ok(g.rooms.length >= 6, `${seed}: ${g.rooms.length} blocks`);
    assert.ok(new Set(g.rooms.map((r) => r.name)).size >= 4, `${seed}: ${g.rooms.map((r) => r.name)}`);
    assert.ok(foes.length >= 30 && foes.length <= 46, `${seed}: ${foes.length} hostiles`);
    for (const p of foes) {
      assert.ok(w.nav.reached(g.reach, p.x, p.y), `${seed}: someone cannot be reached`);
      assert.ok(!(w.clearLine(me.x, me.y, 1.6, p.x, p.y, 1.6) && w.clearLine(me.x, me.y, 1.6, p.x, p.y, 1)), `${seed}: someone is in sight`);
    }
    assert.equal(g.holds.length, 3);
    for (const a of g.holds) for (const b of g.holds) if (a !== b) assert.ok(Math.hypot(a.hold.x - b.hold.x, a.hold.y - b.hold.y) > 25, `${seed}: holds side by side`);
    assert.ok(g.streets.length >= 4);
  }
});

test('a hold is taken by standing in it with nobody left there, in any order', () => {
  const s = new QuickFight({ seed: 3 }), order = [2, 0, 1];
  for (const p of s.world.people) if (p !== s.me) p.mind = null;
  for (const n of order) {
    const r = s.g.holds[n], at = r.open[r.open.length >> 1];
    s.me.x = at.x;
    s.me.y = at.y;
    for (let k = 0; k < 60; k++) s.step();
    assert.equal(r.hold.taken, false, 'held while someone there can fight');
    for (const p of s.world.people) if (p !== s.me && p.x > r.x0 && p.x < r.x1 && p.y > r.y0 && p.y < r.y1) p.surrendered = true;
    for (let k = 0; k < 240; k++) s.step();
    assert.equal(r.hold.taken, true, r.name);
  }
  assert.equal(s.over, 'cleared');
});

test('the same seed is the same fight, step for step', () => {
  const a = autoplay({ mode: 'quick', seed: 6, theme: 'home', seconds: 12 }), b = autoplay({ mode: 'quick', seed: 6, theme: 'home', seconds: 12 });
  assert.equal(a.digest, b.digest);
  assert.notEqual(autoplay({ mode: 'quick', seed: 7, theme: 'home', seconds: 12 }).digest, a.digest);
});

test('fights happen, stay finite, and no shot is ever unfair', () => {
  let shots = 0, theirs = 0, dead = 0;
  for (const [seed, theme] of [[1, 'office'], [2, 'cqb'], [3, 'market']]) {
    const unfair = [];
    const r = autoplay({ mode: 'quick', seed, theme, seconds: 60, watch: (s) => {
      for (const e of s.world.events) if (e.kind === 'shot') {
        const p = s.world.person(e.by);
        if (p.team === 'hostile' && !fair(s.world, p)) unfair.push(e.step);
      }
    } });
    assert.ok(r.finite, `${theme}: a place that is no number`);
    assert.deepEqual(unfair, [], `${theme}: fired from outside the picture`);
    shots += r.shots;
    theirs += r.theirs;
    dead += r.dead + (r.over === 'dead' ? 1 : 0);
  }
  assert.ok(shots > 30, `${shots} shots in three minutes`);
  assert.ok(theirs > 5, `they fired ${theirs}`);
  assert.ok(dead > 0, 'nobody was hit at all');
});

test('the sandbox makes what it is asked for', () => {
  for (const [preset, o] of Object.entries(PRESETS)) {
    const s = new Sandbox({ ...o, preset, seed: 5 });
    assert.equal(s.world.people.filter(fighting).length, o.enemies, preset);
    if (o.injury !== 'healthy') assert.ok(s.me.wounds.length > 0, preset);
    for (let k = 0; k < 120; k++) s.step();
    assert.ok(s.world.finite());
  }
  assert.equal(new Sandbox({ ...PRESETS.practice, enemies: 0, seed: 5 }).world.people.length, 1);
});

test('a quick fight is won when its last room is clear', () => {
  const s = new QuickFight({ seed: 9, theme: 'open' });
  s.step();
  assert.equal(s.over, null);
  for (const p of s.world.people) if (p.team === 'hostile') p.state = 'dead';
  for (let k = 0; k < 30; k++) s.step();
  assert.equal(s.over, 'cleared');
});

test('a fight that goes quiet comes to you', () => {
  for (const seed of [1, 4]) {
    const s = new QuickFight({ seed, theme: 'home' });
    s.me.hp = 1e6;
    const near = () => Math.min(...s.world.people.filter(fighting).map((p) => Math.hypot(p.x - s.me.x, p.y - s.me.y)));
    const before = near();
    let fired = false;
    for (let k = 0; k < 75 * 60 && !fired; k++) {
      s.step();
      fired = s.world.shots > 0;
    }
    assert.ok(fired || near() < before - 4, `seed ${seed}: nobody came, ${near().toFixed(1)} m off from ${before.toFixed(1)}`);
  }
});
