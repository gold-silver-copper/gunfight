import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Rng } from '../../src/core/rng.js';
import { def } from '../../src/data/catalogue.js';
import { Host } from '../../src/link/host.js';
import { Mirror } from '../../src/link/mirror.js';
import { addHostile } from '../../src/map/ground.js';
import { hurt } from '../../src/sim/health.js';
import { hold, put, stow, wear } from '../../src/sim/items.js';
import { makeGun } from '../../src/sim/loadout.js';
import { idle } from '../../src/sim/people.js';
import { gunCheck, magFeel } from '../../src/sim/weapon.js';
import { World } from '../../src/sim/world.js';

function room() {
  const w = new World({ w: 40, h: 20, seed: 4 });
  w.ready();
  const me = w.add({ team: 'player', x: 6, y: 10, player: true });
  me.intent.aimX = 26;
  me.intent.aimY = 10;
  return { w, me, rng: new Rng(2) };
}

function arm(w, me, id = 'gun.maple_m4') {
  const { gun, ammo, feed } = makeGun(w, new Rng(2), def(id), 0.5);
  gun.parts = {};
  hold(w, me, gun);
  return { gun, ammo, feed };
}

test('the words for given loads match weight and countable guns give numbers', () => {
  const cases = [
    [0, 30, 'empty'], [1, 30, 'nearly empty'], [4, 30, 'nearly empty'],
    [5, 30, 'light'], [11, 30, 'light'],
    [12, 30, 'about half'], [22, 30, 'about half'],
    [23, 30, 'nearly full'], [29, 30, 'nearly full'], [30, 30, 'full'],
    [0, 8, 'empty'], [1, 8, 'nearly empty'], [2, 8, 'light'], [4, 8, 'about half'], [6, 8, 'nearly full'], [8, 8, 'full'],
    [1, 5, 'nearly empty'], [2, 5, 'about half'], [4, 5, 'nearly full'], [5, 5, 'full'],
  ];
  for (const [n, max, want] of cases) assert.equal(magFeel(n, max), want, `${n}/${max}`);

  const { w, me } = room();
  const { gun, ammo, feed } = arm(w, me, 'gun.maple_m4');
  gun.mag.rounds = [[ammo.id, Math.floor(feed.rounds / 2)]];
  gun.chamber = ammo.id;
  assert.deepEqual(gunCheck(gun), { countable: false, hasFeed: true, feel: 'about half', chamber: true, belt: false });
  gun.chamber = null;
  assert.equal(gunCheck(gun).chamber, false);
  const mag = gun.mag;
  put(mag, null);
  assert.deepEqual(gunCheck(gun), { countable: false, hasFeed: false, feel: null, chamber: false, belt: false });

  const rev = arm(w, me, 'gun.magpie357');
  rev.gun.rounds = [[rev.ammo.id, 4]];
  assert.deepEqual(gunCheck(rev.gun), { countable: true, n: 4, max: 6, hasFeed: true, feel: 'about half', chamber: null, belt: false });

  const brk = arm(w, me, 'gun.coot');
  brk.gun.rounds = [[brk.ammo.id, 1]];
  assert.deepEqual(gunCheck(brk.gun), { countable: true, n: 1, max: 2, hasFeed: true, feel: 'about half', chamber: null, belt: false });
});

test('a check takes its time, is slower with a hurt arm, is broken off by firing, and is heard by someone near', () => {
  const { w, me, rng } = room();
  const { gun, ammo, feed } = arm(w, me, 'gun.maple_m4');
  gun.mag.rounds = [[ammo.id, feed.rounds]];
  gun.chamber = ammo.id;

  const runCheck = () => {
    me.intent.act = { do: 'check' };
    for (let k = 1; k <= 140; k++) {
      w.step();
      const got = w.events.find((e) => e.kind === 'checked' && e.person === me.id);
      if (got) return { steps: k, got };
    }
    return null;
  };

  const whole = runCheck();
  assert.ok(whole && whole.steps >= 45 && whole.steps <= 52, `took ${whole?.steps} steps`);
  assert.equal(whole.got.feel, 'full');
  assert.equal(whole.got.chamber, true);

  // A hurt arm slows checking through slowness(p).
  me.limbs.armL = 0.8;
  const hurtArm = runCheck();
  assert.ok(hurtArm && hurtArm.steps > whole.steps * 1.4, `hurt ${hurtArm?.steps} vs whole ${whole.steps}`);
  me.limbs.armL = 0;

  // Firing breaks off a check before it finishes.
  me.intent.act = { do: 'check' };
  let fired = false, checked = false;
  for (let k = 0; k < 20; k++) {
    w.step();
    checked ||= w.events.some((e) => e.kind === 'checked' && e.person === me.id);
  }
  assert.equal(checked, false);
  assert.equal(me.task?.kind, 'check');
  me.intent.trigger = true;
  w.step();
  fired ||= w.events.some((e) => e.kind === 'shot' && e.by === me.id);
  checked ||= w.events.some((e) => e.kind === 'checked' && e.person === me.id);
  me.intent.trigger = false;
  for (let k = 0; k < 60; k++) {
    w.step();
    checked ||= w.events.some((e) => e.kind === 'checked' && e.person === me.id);
  }
  assert.equal(fired, true, 'did not fire');
  assert.equal(checked, false, 'check finished after firing');

  // Another act also breaks off a check.
  const modeWas = gun.mode;
  me.intent.act = { do: 'check' };
  for (let k = 0; k < 15; k++) w.step();
  me.intent.act = { do: 'mode' };
  for (let k = 0; k < 60; k++) {
    w.step();
    checked ||= w.events.some((e) => e.kind === 'checked' && e.person === me.id);
  }
  assert.notEqual(gun.mode, modeWas, 'mode did not switch');
  assert.equal(checked, false, 'check finished after another act');

  // A reload shows the spare taken by the same words.
  wear(me, w.items.make('rig.light'));
  const spare = w.items.make(feed.id);
  spare.rounds = [[ammo.id, Math.floor(feed.rounds / 2)]];
  stow(w, me, spare);
  gun.mag.rounds = [];
  me.intent.act = { do: 'reload' };
  let reloaded = null;
  for (let k = 0; k < 180 && !reloaded; k++) {
    w.step();
    reloaded = w.events.find((e) => e.kind === 'checked' && e.person === me.id && e.reload) ?? null;
  }
  assert.ok(reloaded, 'reload emitted no words');
  assert.equal(reloaded.feel, 'about half');

  // Checking makes a small handled sound that someone near hears and someone far does not.
  const quiet = room();
  quiet.w.sky.fog = 1;
  arm(quiet.w, quiet.me, 'gun.maple_m4');
  const near = addHostile(quiet.w, rng, { x: 10, y: 10, kind: 'rifleman', posture: 'guard' });
  const far = addHostile(quiet.w, rng, { x: 26, y: 10, kind: 'rifleman', posture: 'guard' });
  quiet.me.intent.act = { do: 'check' };
  for (let k = 0; k < 10; k++) quiet.w.step();
  assert.ok(near.mind.foe !== null && near.mind.foe.id === null, 'near bot did not hear check');
  assert.equal(far.mind.foe, null, 'far bot heard a quiet check');
});

test('a look over yourself finds every wound, is broken off by firing or running, and bandaging leaks nothing on a tap', () => {
  const { w, me } = room();
  arm(w, me, 'gun.maple_m4');
  hurt(w, me, { damage: 10, part: 'handL', flat: true });
  me.hp = 100;
  hurt(w, me, { damage: 30, part: 'thighL', flat: true });
  me.hp = 100;
  hurt(w, me, { damage: 50, part: 'torso', flat: true });
  me.wounds.push({ part: 'shinR', rate: 0.4, damage: 20, tied: true, open: true, at: 0 });
  me.wounds.push({ part: 'forearmR', rate: 0.2, damage: 15, tied: false, open: false, at: 0 });
  me.hp = 100;
  me.shock = 0;
  me.suppressed = 0;
  me.tired = 0;
  me.limbs = { armL: 0, armR: 0, legL: 0, legR: 0, lung: 0 };

  me.intent.act = { do: 'inspect' };
  let seen = null;
  for (let k = 1; k <= 60; k++) {
    w.step();
    seen ??= w.events.find((e) => e.kind === 'inspected' && e.person === me.id) ?? null;
  }
  assert.equal(seen, null, 'inspect finished too soon');
  assert.equal(me.task?.kind, 'inspect');
  for (let k = 1; k <= 100 && !seen; k++) {
    w.step();
    seen = w.events.find((e) => e.kind === 'inspected' && e.person === me.id) ?? null;
  }
  assert.ok(seen, 'inspect never finished');
  assert.deepEqual(seen.wounds, [
    { part: 'torso', open: true, tied: false, state: 'pouring' },
    { part: 'thighL', open: true, tied: false, state: 'bad' },
    { part: 'handL', open: true, tied: false, state: 'a graze' },
    { part: 'shinR', open: false, tied: true, state: 'tied off' },
    { part: 'forearmR', open: false, tied: false, state: 'dressed' },
  ]);

  // Running breaks off a look.
  me.intent.act = { do: 'inspect' };
  for (let k = 0; k < 30; k++) w.step();
  me.intent.pace = 'run';
  me.intent.walkX = 1;
  w.step();
  assert.equal(me.task, null, 'running did not break off inspect');
  me.intent.pace = 'walk';
  me.intent.walkX = 0;
  let after = false;
  for (let k = 0; k < 150; k++) {
    w.step();
    after ||= w.events.some((e) => e.kind === 'inspected');
  }
  assert.equal(after, false);

  // Firing breaks off a look.
  me.intent.act = { do: 'inspect' };
  for (let k = 0; k < 30; k++) w.step();
  me.intent.trigger = true;
  w.step();
  assert.equal(me.task, null, 'firing did not break off inspect');
  me.intent.trigger = false;

  // Tapping a bandage when clean gives no instant answer; holding for 2 s finds nothing to treat.
  const clean = room();
  wear(clean.me, clean.w.items.make('rig.light'));
  const bandage = clean.w.items.make('med.bandage');
  stow(clean.w, clean.me, bandage);
  clean.me.quick[0] = 'med.bandage';
  clean.me.intent.act = { do: 'slot', n: 3 };
  clean.me.intent.useHeld = true;
  clean.w.step();
  assert.equal(clean.w.notes.length, 0, 'bandage leaked on first step');
  assert.equal(clean.me.task?.kind, 'treat');
  clean.me.intent.useHeld = false;
  clean.w.step();
  assert.equal(clean.me.task, null);
  assert.equal(clean.w.notes.length, 0, 'released early and still got an answer');

  clean.me.intent.act = { do: 'slot', n: 3 };
  clean.me.intent.useHeld = true;
  for (let k = 0; k < 140; k++) clean.w.step();
  assert.ok(clean.w.notes.some((n) => n.text.includes('NOTHING TO TREAT')), 'holding did not report nothing to treat');
  assert.equal(bandage.uses, def('med.bandage').uses, 'bandage was used up');
});

test('nothing reaches the page\'s facts before it was learned', async () => {
  let out;
  const host = new Host((a) => { out = structuredClone(a); });
  host.practice = null;
  const ask = async (what, more = {}) => {
    await host.hear(structuredClone({ id: 1, ask: what, ...more }));
    if (out.error) throw new Error(out.error);
    return out.out;
  };
  const m = new Mirror(await ask('begin', { kind: 'quick', options: { seed: 2, theme: 'home' } }));
  for (const p of host.session.world.people) if (p !== host.session.me) p.mind = null;
  const step = async (intent = {}) => {
    const { news } = await ask('go', { intents: [{ ...idle(), aimX: m.me.x + 5, aimY: m.me.y, ...intent }] });
    for (const n of news) m.take(n);
    return news;
  };

  // Before any check or look: nothing learned is sent.
  for (let k = 0; k < 40; k++) {
    for (const n of await step()) {
      assert.equal(n.facts.checked, undefined);
      assert.equal(n.facts.inspected, undefined);
      assert.ok(!n.news.events.some((e) => e.kind === 'checked' || e.kind === 'inspected'));
    }
  }

  // Mid-check: nothing yet; once finished: arrives on that step.
  let gotCheck = null;
  for (let k = 0; k < 25; k++) {
    for (const n of await step(k === 0 ? { act: { do: 'check' } } : {})) {
      gotCheck ??= n.news.events.find((e) => e.kind === 'checked') ?? null;
    }
  }
  assert.equal(gotCheck, null, 'check arrived before finishing');
  for (let k = 0; k < 40 && !gotCheck; k++) {
    for (const n of await step()) gotCheck ??= n.news.events.find((e) => e.kind === 'checked') ?? null;
  }
  assert.ok(gotCheck, 'check never arrived');

  // Mid-inspect broken off by running: never arrives.
  let gotInspect = null;
  for (let k = 0; k < 30; k++) {
    for (const n of await step(k === 0 ? { act: { do: 'inspect' } } : {})) {
      gotInspect ??= n.news.events.find((e) => e.kind === 'inspected') ?? null;
    }
  }
  assert.equal(gotInspect, null);
  await step({ pace: 'run', walkX: 1 });
  for (let k = 0; k < 140; k++) {
    for (const n of await step()) gotInspect ??= n.news.events.find((e) => e.kind === 'inspected') ?? null;
  }
  assert.equal(gotInspect, null, 'broken inspect arrived');

  // Completed inspect arrives.
  for (let k = 0; k < 150 && !gotInspect; k++) {
    for (const n of await step(k === 0 ? { act: { do: 'inspect' } } : {})) {
      gotInspect ??= n.news.events.find((e) => e.kind === 'inspected') ?? null;
    }
  }
  assert.ok(gotInspect, 'completed inspect never arrived');
});
