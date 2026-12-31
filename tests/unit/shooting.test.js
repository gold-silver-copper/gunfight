// How a gun handles: what it does to the hands, and whether it does as it is bid.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Rng } from '../../src/core/rng.js';
import { def } from '../../src/data/catalogue.js';
import { hold, stow, takeRound, wear } from '../../src/sim/items.js';
import { fullFeed, makeGun } from '../../src/sim/loadout.js';
import { World } from '../../src/sim/world.js';

function range(id, mode = null) {
  const w = new World({ w: 60, h: 40, seed: 5 });
  w.ready();
  const me = w.add({ team: 'player', x: 10, y: 20, player: true });
  const { gun } = makeGun(w, new Rng(3), def(id), 1);
  hold(w, me, gun);
  if (mode) gun.mode = def(id).modes.indexOf(mode);
  Object.assign(me.intent, { aimX: 40, aimY: 20 });
  for (let k = 0; k < 60; k++) w.step();
  return { w, me, gun };
}
/** Where each round of a pull held so many steps would cross ten metres, to the left (cm). */
function fired({ w, me }, steps, down = () => true) {
  const at = [];
  for (let k = 0; k < steps; k++) {
    me.intent.trigger = down(k);
    w.step();
    for (const e of w.events) if (e.kind === 'shot') at.push((e.dy / e.dx) * 1000);
  }
  return at;
}

test('a click just before the gun is ready is not lost, and is one shot', () => {
  for (const [id, early] of [['gun.maple_m4', 0.05], ['gun.grouse_pump', 0.1]]) {
    const r = range(id, 'semi'), wait = Math.round((def(id).every - early) * 60);
    assert.equal(fired(r, wait + 40, (k) => k === 0 || k === wait).length, 2, id);
  }
  // Long before, it is.
  const r = range('gun.grouse_pump');
  assert.equal(fired(r, 90, (k) => k === 0 || k === 12).length, 1);
});

test('single shots stay where they are put; a long burst walks, less for one who kneels', (t) => {
  const mean = (list) => list.reduce((a, b) => a + b, 0) / list.length;
  const r = range('gun.maple_m4', 'auto'), stood = fired(r, 100).slice(0, 12);
  const low = range('gun.maple_m4', 'auto');
  low.me.intent.stance = 'crouch';
  for (let k = 0; k < 60; k++) low.w.step();
  const knelt = fired(low, 100).slice(0, 12);
  const one = fired(range('gun.maple_m4', 'semi'), 300, (k) => k % 25 === 0);
  t.diagnostic(`KICK cm at 10 m, auto ${stood.map((v) => v.toFixed(0)).join(' ')} | knelt ${knelt.map((v) => v.toFixed(0)).join(' ')} | singles ${one.map((v) => v.toFixed(0)).join(' ')}`);
  assert.ok(stood.length === 12 && knelt.length === 12);
  assert.ok(Math.abs(mean(one)) < 6 && one.every((v) => Math.abs(v) < 12));
  assert.ok(stood.slice(0, 3).every((v) => Math.abs(v) < 20), 'the first three are not where they were aimed');
  assert.ok(mean(stood.slice(8)) < -12, 'it does not walk');
  assert.ok(Math.abs(mean(knelt.slice(8))) < Math.abs(mean(stood.slice(8))));
});

test('a shot is seen in the gun and the shoulders, and is over before long', (t) => {
  for (const id of ['gun.maple_m4', 'gun.grouse_pump']) {
    const { w, me } = range(id), at = me.hold.muzzle[0];
    me.intent.trigger = true;
    let most = 0, over = 0;
    for (let k = 0; k < 40; k++) {
      w.step();
      me.intent.trigger = false;
      const moved = at - me.hold.muzzle[0];
      most = Math.max(most, moved);
      if (moved > 0.03) over = k;
    }
    t.diagnostic(`KICK ${id} comes back ${(most * 100).toFixed(1)} cm, over in ${(over / 60).toFixed(2)} s`);
    assert.ok(most > 0.09 && most < 0.3, `${id}: ${most.toFixed(3)} m`);
    assert.ok(over >= 6 && over < 20, `${id}: back for ${over} steps`);
  }
});

/** Every round there is, in guns, feeds and heaps. */
const rounds = (w) => [...w.items.list.values()].reduce((n, i) => n + (i.rounds ?? []).reduce((s, [, k]) => s + k, 0) + (i.chamber ? 1 : 0) + (def(i.def).kind === 'ammo' ? i.n : 0), 0);
function changing() {
  const r = range('gun.maple_m4'), { w, me, gun } = r;
  const { feed, ammo } = makeGun(w, new Rng(4), def('gun.maple_m4'), 1);
  assert.ok(wear(me, w.items.make('rig.light')).ok);
  assert.ok(stow(w, me, fullFeed(w, feed, ammo)) && takeRound(gun.mag));
  const step = (n, trigger = false) => { let shots = 0; for (let k = 0; k < n; k++) { me.intent.trigger = trigger; w.step(); shots += w.events.filter((e) => e.kind === 'shot').length; } return shots; };
  me.intent.act = { do: 'reload' };
  step(1);
  assert.equal(me.task?.kind, 'reload');
  return { ...r, step };
}

test('a reload is broken off to fire what is in the gun, and not in its last moment', () => {
  // With the old feed still in, and with one in the chamber only.
  for (const [wait, seated] of [[20, true], [75, false]]) {
    const { w, me, gun, step } = changing(), had = rounds(w);
    step(wait);
    assert.equal(!!gun.mag, seated);
    assert.equal(step(6, true), 1, `after ${wait} steps`);
    assert.equal(me.task, null);
    assert.equal(rounds(w), had - 1);
    if (!seated) assert.equal(step(30, true) + step(1), 0, 'there was only the one');
  }
  const { me, gun, step } = changing();
  step(115);
  assert.equal(step(3, true), 0);
  assert.equal(me.task?.kind, 'reload');
  step(30);
  assert.ok(gun.mag && !me.task);
});

test('a reload broken off with the feed out is gone on with, not begun again', (t) => {
  const takes = (broken) => {
    const { w, me, gun, step } = changing(), had = rounds(w);
    if (broken) {
      step(75);
      me.intent.act = { do: 'kick' };
      step(60);
      assert.ok(!gun.mag && !me.task);
      me.intent.act = { do: 'reload' };
      step(1);
    }
    let n = 0;
    while (me.task && n < 300) { step(1); n++; }
    assert.ok(gun.mag);
    assert.equal(rounds(w), had);
    return n / 60;
  };
  const whole = takes(false), rest = takes(true);
  t.diagnostic(`RELOAD whole ${whole.toFixed(2)} s, gone on with ${rest.toFixed(2)} s`);
  assert.ok(rest < whole * 0.8);
});
