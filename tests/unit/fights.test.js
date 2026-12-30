import assert from 'node:assert/strict';
import { test } from 'node:test';
import { THEMES } from '../../src/data/themes.js';
import { district } from '../../src/map/district.js';
import { addHostile, quickFight } from '../../src/map/ground.js';
import { QuickFight, PRESETS, Sandbox } from '../../src/modes/quick.js';
import { fair } from '../../src/sim/bots.js';
import { strike } from '../../src/sim/matter.js';
import { hold, put, stow } from '../../src/sim/items.js';
import { hurt } from '../../src/sim/health.js';
import { makeGun } from '../../src/sim/loadout.js';
import { muster, patrolTo } from '../../src/sim/squads.js';
import { explode } from '../../src/sim/blasts.js';
import { def } from '../../src/data/catalogue.js';
import { MAT } from '../../src/sim/materials.js';
import { Rng } from '../../src/core/rng.js';
import { apart } from '../../src/core/math.js';
import { World, fighting } from '../../src/sim/world.js';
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
    assert.ok(foes.length >= 42 && foes.length <= 60, `${seed}: ${foes.length} hostiles`);
    for (const p of foes) {
      assert.ok(w.nav.reached(g.reach, p.x, p.y), `${seed}: someone cannot be reached`);
      assert.ok(!(w.clearLine(me.x, me.y, 1.6, p.x, p.y, 1.6) && w.clearLine(me.x, me.y, 1.6, p.x, p.y, 1)), `${seed}: someone is in sight`);
    }
    assert.equal(g.holds.length, 3);
    for (const a of g.holds) for (const b of g.holds) if (a !== b) assert.ok(Math.hypot(a.hold.x - b.hold.x, a.hold.y - b.hold.y) > 25, `${seed}: holds side by side`);
    assert.ok(g.streets.length >= 4);
  }
});

/** Open ground, a player who only stands there, and a squad of four who can see them. */
function field(more = () => {}) {
  const w = new World({ w: 60, h: 60, seed: 5 });
  more(w);
  w.ready();
  const me = w.add({ team: 'player', x: 30, y: 30, player: true }), rng = new Rng(3);
  me.hp = 1e6;
  const squad = [[12, 28], [12, 30], [12, 32], [10, 30]].map(([x, y]) => addHostile(w, rng, { x, y, kind: 'rifleman', posture: 'free' }));
  for (const p of squad) p.face = 0;
  muster(w, squad, { reach: 99 });
  return { w, me, squad, run: (s, each = () => {}) => { for (let k = 0; k < s * 60; k++) { w.view = { x: me.x, y: me.y, hw: 30, hh: 30 }; w.fallback = { hw: 30, hh: 30 }; w.step(); each(); } } };
}

test('one who sees tells the squad, half pin and half come round the side', () => {
  const { w, me, squad, run } = field((q) => q.vox.box(20, 20, 0, 20.3, 40, 2.7, MAT.concrete));
  const [a] = squad;
  a.mind.foe = { id: me.id, x: me.x, y: me.y, vx: 0, vy: 0, at: w.time, seen: false };
  run(0.5);
  assert.ok(squad.every((p) => p.mind.foe), 'all of them know');
  const orders = squad.map((p) => p.mind.order.do).sort();
  assert.deepEqual(orders, ['flank', 'flank', 'pin', 'pin']);
  // The two who go round stand apart as seen from the player.
  const quarters = new Set();
  run(14, () => { a.mind.foe ??= null; for (const p of squad) if (p.state === 'up' && apart(p, me) < 14) quarters.add(Math.floor(((Math.atan2(p.y - me.y, p.x - me.x) + Math.PI) / Math.PI) * 2) % 4); });
  assert.ok(quarters.size >= 2, `from ${quarters.size} sides`);
});

test('when those near are gone the rest come, and those who stay do not stand frozen', () => {
  const w = new World({ w: 160, h: 30, seed: 5 }), rng = new Rng(3);
  w.ready();
  const me = w.add({ team: 'player', x: 6, y: 15, player: true });
  me.hp = 1e6;
  w.sky.fog = 1;
  const three = (x) => [10, 14, 18].map((y) => addHostile(w, rng, { x, y, kind: 'rifleman', posture: 'guard' }));
  const far = three(80), stay = three(110);
  muster(w, far);
  muster(w, stay, { stays: true });
  const from = new Map([...far, ...stay].map((p) => [p, [p.x, p.y]])), most = new Map();
  for (let k = 0; k < 25 * 60; k++) {
    for (const p of [...far, ...stay]) if (!p.mind.foe?.seen) p.mind.foe = { id: me.id, x: me.x, y: me.y, vx: 0, vy: 0, at: w.time, seen: false, far: true };
    w.step();
    for (const [p, [x, y]] of from) most.set(p, Math.max(most.get(p) ?? 0, Math.hypot(p.x - x, p.y - y)));
  }
  assert.ok(far.some((p) => apart(p, me) < 45), `the nearest is ${Math.min(...far.map((p) => apart(p, me))).toFixed(0)} m off`);
  for (const p of stay) {
    assert.ok(apart(p, me) > 80, 'one that stays has left');
    assert.ok(most.get(p) > 1.5, 'one that stays stood frozen');
  }
});

test('a crowd keeps walking while walls break and few may ask the way', () => {
  const w = new World({ w: 60, h: 60, seed: 5 }), rng = new Rng(3);
  for (let k = 0; k < 6; k++) w.vox.box(8 + k * 8, 6, 0, 8.2 + k * 8, 50, 2.7, MAT.drywall);
  for (let k = 0; k < 6; k++) for (let y = 10; y < 50; y += 8) w.vox.box(8 + k * 8, y, 0, 8.2 + k * 8, y + 1.4, 2.1, 0);
  w.ready();
  const me = w.add({ team: 'player', x: 56, y: 56, player: true });
  me.hp = 1e6;
  w.sky.fog = 1;
  const crowd = Array.from({ length: 44 }, (_, k) => addHostile(w, rng, { x: 2 + (k % 3) * 1.5, y: 4 + Math.floor(k / 3) * 3, kind: 'rifleman', posture: 'free' }));
  const to = (p) => 5 + (p.id % 9) * 5;
  const still = new Map(crowd.map((p) => [p, 0])), at = new Map();
  let worst = 0, who = '';
  for (let k = 0; k < 20 * 60; k++) {
    for (const p of crowd) p.mind.foe = { id: me.id, x: 52, y: to(p), vx: 0, vy: 0, at: w.time, seen: false, far: false };
    // Something breaks every few steps, far from most of them.
    if (k % 5 === 0) strike(w, 8.1 + (k % 6) * 8, 7 + (k % 41), 1.5, 40);
    w.step();
    if (k % 60 !== 59) continue;
    for (const p of crowd) {
      const o = at.get(p) ?? [p.x, p.y], going = Math.hypot(p.x - 52, p.y - to(p)) > 8;
      still.set(p, going && Math.hypot(p.x - o[0], p.y - o[1]) < 0.3 ? still.get(p) + 1 : 0);
      at.set(p, [p.x, p.y]);
      if (still.get(p) > worst) {
        const m = p.mind;
        worst = still.get(p);
        who = `at ${p.x.toFixed(1)}, ${p.y.toFixed(1)} for ${to(p)}: ${m.plan}, path ${m.path ? `${m.leg}/${m.path.length}` : 'none'}, asked ${(w.time - m.pathAt).toFixed(1)} s ago, stuck ${m.stuck.toFixed(1)}, walks ${p.intent.walkX.toFixed(1)} ${p.intent.walkY.toFixed(1)}, ${p.state}, flank ${JSON.stringify(m.flank)}, speed ${p.speed.toFixed(2)}, way ${w.nav.wayAt(p.x, p.y)}`;
      }
    }
  }
  assert.ok(worst <= 4, `someone stood for ${worst} s with somewhere to go: ${who}`);
});

test('nobody out of the picture stands with a grenade they may not throw', () => {
  for (const kind of ['frag', 'smoke']) {
    const { w, me, squad: [p] } = field(), g = w.items.make(`grenade.${kind}`), gun = p.hands;
    w.squads = [];
    w.sky.fog = 1;
    put(gun, { at: 'sling', in: p, n: 0 });
    hold(w, p, g);
    const from = [p.x, p.y];
    for (let k = 0; k < 8 * 60; k++) {
      p.mind.foe = { id: me.id, x: me.x, y: me.y, vx: 0, vy: 0, at: w.time, seen: false, far: false };
      w.view = { x: me.x, y: me.y, hw: 6, hh: 4 };
      w.fallback = { hw: 6, hh: 4 };
      w.step();
    }
    assert.notEqual(p.hands, g, `still holds the ${kind}`);
    assert.ok(Math.hypot(p.x - from[0], p.y - from[1]) > 1, `stood with the ${kind}`);
  }
});

test('a squad opens a thin wall on someone indoors, and is not caught by its own blast; masonry it leaves', () => {
  for (const [m, opens] of [['drywall', true], ['concrete', false]]) {
    // A hut whose one door is on the far side.
    const { w, me, squad, run } = field((q) => {
      for (const [a, b, c, d] of [[26, 26, 26.1, 34], [26, 26, 34, 26.1], [26, 33.9, 34, 34], [33.9, 26, 34, 29], [33.9, 31, 34, 34]]) q.vox.box(a, b, 0, c, d, 2.7, MAT[m]);
      q.surface(26, 26, 34, 34, null, 1);
    });
    for (const p of squad) stow(w, p, w.items.make('grenade.frag'));
    const said = new Set();
    run(16, () => {
      for (const p of squad) if (!p.mind.foe?.seen) p.mind.foe = { id: me.id, x: me.x, y: me.y, vx: 0, vy: 0, at: w.time, seen: false, far: false };
      for (const e of w.events) if (e.kind === 'shout') said.add(e.what);
    });
    assert.equal(said.has('breach'), opens, `${m}: ${[...said]}`);
    const hole = Array.from({ length: 30 }, (_, k) => 26.5 + k * 0.25).some((y) => w.nav.wayAt(26.05, y) === 0 || w.nav.wayAt(y, 26.05) === 0 || w.nav.wayAt(y, 33.95) === 0);
    assert.equal(hole, opens, `${m}: ${hole ? 'opened' : 'still whole'}`);
    assert.ok(squad.every((p) => p.state === 'up'), `${m}: ${squad.map((p) => p.state)}`);
  }
});

test('what is left of a squad takes its orders from the one it joins', () => {
  const { w, me, squad, run } = field(), rng = new Rng(4);
  const others = [40, 43, 46].map((y) => addHostile(w, rng, { x: 14, y, kind: 'rifleman', posture: 'free' }));
  muster(w, others, { reach: 1 });
  w.sky.fog = 1;
  for (const p of squad.slice(1)) p.state = 'dead';
  const [last] = squad, q = w.squads[0];
  const news = () => { for (const s of w.squads) s.news = { id: me.id, x: me.x, y: me.y, at: w.time }; };
  let joined = false, after = 0;
  run(20, () => { news(); joined ||= !q.of.includes(last.id); if (joined && last.mind.order?.do === 'fall') after++; });
  assert.ok(joined, 'never joined');
  assert.ok(after < 60, `still falling back ${(after / 60).toFixed(0)} s after joining`);
});

test('a patrol sent someone\'s way goes there and has to find them', () => {
  const w = new World({ w: 110, h: 40, seed: 5 }), rng = new Rng(3);
  w.ready();
  w.sky.fog = 1;
  const me = w.add({ team: 'player', x: 20, y: 20, player: true });
  const squad = [16, 20, 24].map((y) => addHostile(w, rng, { x: 80, y, kind: 'rifleman', posture: 'guard' }));
  muster(w, squad, { walks: true });
  for (let k = 0; k < 30; k++) w.step();
  patrolTo(w, me);
  assert.ok(squad.every((p) => !p.mind.foe), 'told of someone');
  let nearest = 99;
  for (let k = 0; k < 60 * 60; k++) { w.step(); nearest = Math.min(nearest, ...squad.map((p) => apart(p, me))); }
  assert.ok(nearest < 24, `came no nearer than ${nearest.toFixed(0)} m`);
});

test('all of a patrol sent off get going, whatever rounds they had', () => {
  const w = new World({ w: 110, h: 60, seed: 5 }), rng = new Rng(3);
  w.ready();
  w.sky.fog = 1;
  const me = w.add({ team: 'player', x: 15, y: 30, player: true });
  const beats = [[80, 5], [105, 55], [60, 55]], squad = [26, 30, 34].map((y) => addHostile(w, rng, { x: 85, y, kind: 'rifleman', beat: beats }));
  muster(w, squad);
  for (let k = 0; k < 30; k++) w.step();
  patrolTo(w, me);
  for (let k = 0; k < 35 * 60; k++) w.step();
  for (const p of squad) assert.ok(p.x < 72, `one is still at ${p.x.toFixed(0)}`);
});

test('squads that only hold their ground take nobody\'s turn to press', () => {
  const { w, me, squad, run } = field(), rng = new Rng(4);
  for (const x of [38, 42]) {
    const two = [0, 1].map((k) => addHostile(w, rng, { x, y: 40 + k * 2, kind: 'rifleman', posture: 'guard' }));
    muster(w, two, { reach: 3, stays: true });
  }
  w.sky.fog = 1;
  const orders = new Set();
  run(4, () => { for (const q of w.squads) q.news = { id: me.id, x: me.x, y: me.y, at: w.time }; for (const p of squad) if (p.mind.order) orders.add(p.mind.order.do); });
  assert.ok(orders.has('flank') || orders.has('assault'), `only ${[...orders]}`);
});

test('one sent to open a wall sees it through when the rest lose sight of whoever it is', () => {
  const { w, me, squad: [p], run } = field((q) => q.vox.box(20, 20, 0, 20.1, 40, 2.7, MAT.drywall));
  me.x = 50;
  stow(w, p, w.items.make('grenade.frag'));
  w.sky.fog = 1;
  // Last heard of some seconds ago, so the others begin to search at once.
  const at = w.time - 4;
  w.squads[0].news = { id: me.id, x: 24, y: 30, at };
  p.mind.foe = { id: me.id, x: 24, y: 30, vx: 0, vy: 0, at, seen: false, far: false };
  p.mind.order = { do: 'breach', x: 19.2, y: 30, wall: [20, 30], done: false };
  let said = false;
  run(12, () => { said ||= w.events.some((e) => e.what === 'breach'); });
  assert.ok(said, 'never got to it');
});

test('a call for help can be stopped by hitting whoever makes it, and by nothing less', () => {
  for (const [what, act, comes] of [
    ['left alone', () => {}, true],
    ['shot past', (w, p) => { p.suppressed = 1; }, true],
    ['hit', (w, p) => hurt(w, p, { damage: 8, part: 'torso', dx: 1, dy: 0 }), false],
  ]) {
    const { w, me, squad, run } = field((q) => q.vox.box(20, 0, 0, 20.4, 60, 2.7, MAT.concrete)), rng = new Rng(4);
    const others = [50, 53, 56].map((y) => addHostile(w, rng, { x: 4, y, kind: 'rifleman', posture: 'guard' }));
    muster(w, others);
    const [q, near] = w.squads, heard = [];
    let caller = null, done = false;
    run(5.6, () => {
      for (const p of squad) p.mind.foe = { id: me.id, x: me.x, y: me.y, vx: 0, vy: 0, at: w.time, seen: false, far: false };
      for (const e of w.events) if (e.kind === 'radio' || e.what === 'call') heard.push(e.what ?? (e.done ? 'done' : 'begun'));
      // They hear no shouting, which would bring them without a call.
      if (!heard.includes('done')) { Object.assign(near, { news: null, plan: 'calm' }); for (const p of others) p.mind.foe = null; }
      caller ??= q.calling && w.person(q.calling.by);
      if (caller?.task?.t > 1 && !done) { done = true; act(w, caller); }
    });
    assert.ok(caller, `${what}: nobody called`);
    assert.ok(heard.includes('begun') && heard.includes('call'), `${what}: it could not be heard: ${heard}`);
    assert.equal(heard.includes('done'), comes, `${what}: ${heard}`);
    assert.equal(!!near.news, comes, `${what}: ${comes ? 'nobody was told' : 'they were told all the same'}`);
  }
});

test('something tossed draws a squad to where it lands, and not to whoever tossed it', () => {
  const w = new World({ w: 70, h: 40, seed: 5 }), rng = new Rng(3);
  // A wall between them, which it goes over.
  w.vox.box(26, 0, 0, 26.3, 40, 2.2, MAT.concrete);
  w.ready();
  const me = w.add({ team: 'player', x: 20, y: 20, player: true }), squad = [16, 20, 24].map((y) => addHostile(w, rng, { x: 48, y, kind: 'rifleman', posture: 'guard' }));
  muster(w, squad);
  for (let k = 0; k < 30; k++) w.step();
  const can = w.items.make('med.bandage');
  put(can, null);
  w.thrown.push({ id: w.nextId++, item: can, x: 27, y: 28, z: 2.4, vx: 6, vy: 3, vz: 2, fuse: Infinity, by: me.id, live: false, spin: 0, struck: false, kg: 0.3 });
  let landed = null, told = null;
  for (let k = 0; k < 5 * 60; k++) {
    w.step();
    landed ??= w.events.find((e) => e.kind === 'clink') ?? null;
    told ??= w.squads[0].news;
  }
  assert.ok(landed, 'it made no sound');
  assert.ok(told, 'nobody heard it');
  assert.ok(apart(told, landed) < 6 && apart(told, landed) < apart(told, me), `they think it was at ${told.x.toFixed(0)}, ${told.y.toFixed(0)}; it was at ${landed.x.toFixed(0)}, ${landed.y.toFixed(0)}`);
});

test('a shotgun is racked before it is fired at someone just seen, and there is time to hear it', () => {
  for (const [id, racks] of [['gun.grouse_pump', true], ['gun.maple_m4', false]]) {
    const w = new World({ w: 40, h: 40, seed: 5 }), rng = new Rng(3);
    w.ready();
    const me = w.add({ team: 'player', x: 16, y: 20, player: true }), p = addHostile(w, rng, { x: 23, y: 20, kind: 'rifleman', posture: 'free' });
    me.hp = 1e6;
    w.items.drop(p.hands);
    hold(w, p, makeGun(w, rng, def(id), 1).gun);
    Object.assign(p, { face: Math.PI });
    p.mind.alertUntil = 99;
    let racked = null, fired = null;
    for (let k = 0; k < 8 * 60 && fired === null; k++) {
      w.view = { x: me.x, y: me.y, hw: 16, hh: 10 };
      w.step();
      for (const e of w.events) if (e.by === p.id) {
        if (e.kind === 'handled' && e.db === 74) racked ??= w.time;
        if (e.kind === 'shot') fired = w.time;
      }
    }
    assert.ok(fired !== null, `${id}: never fired`);
    assert.equal(racked !== null, racks, id);
    if (racks) assert.ok(fired - racked > 0.75, `${(fired - racked).toFixed(2)} s from the one to the other`);
  }
});

test('squads that cannot press give up their turn to those who can', () => {
  const { w, me, squad, run } = field(), rng = new Rng(4);
  // Two more squads close by, attacking when all of them go down for good.
  const fallen = [[26, 30], [34, 30]].map(([x, y]) => {
    const two = [0, 1].map((k) => addHostile(w, rng, { x, y: y + k * 2, kind: 'rifleman', posture: 'free' }));
    muster(w, two, { reach: 99 });
    w.squads[w.squads.length - 1].plan = 'assault';
    return two;
  }).flat();
  for (const p of fallen) Object.assign(p, { state: 'down', hp: 15, wounds: [{ part: 'thighL', rate: 0.0001, damage: 1, tied: false, open: true, at: 0 }] });
  const news = () => ({ id: me.id, x: me.x, y: me.y, at: w.time });
  w.sky.fog = 1;
  const orders = new Set();
  run(4, () => { for (const p of fallen) p.hp = 15; for (const q of w.squads) q.news = news(); for (const p of squad) if (p.mind.order) orders.add(p.mind.order.do); });
  assert.ok(orders.has('flank') || orders.has('assault'), `only ${[...orders]}`);
});

test('a squad that has lost someone looks in different places', () => {
  const { w, me, squad, run } = field();
  me.x = 55;
  me.y = 55;
  w.sky.fog = 1;
  w.squads[0].news = { id: me.id, x: 30, y: 30, at: w.time - 5 };
  run(1);
  const at = squad.map((p) => p.mind.order);
  assert.ok(at.every((o) => o.do === 'search'));
  for (const p of at) for (const q of at) if (p !== q) assert.ok(apart(p, q) > 0.5, 'two sent to one place');
});

test('what is left of a squad falls back on another and joins it', () => {
  const { w, me, squad, run } = field();
  const rng = new Rng(8), others = [[8, 8], [9, 8]].map(([x, y]) => addHostile(w, rng, { x, y, kind: 'guard', posture: 'guard' }));
  muster(w, others, { reach: 5 });
  w.sky.fog = 1;
  me.x = 40;
  for (const p of squad.slice(1)) { p.state = 'dead'; p.hp = 0; }
  squad[0].mind.foe = { id: me.id, x: 30, y: 30, vx: 0, vy: 0, at: w.time, seen: false };
  run(0.5);
  assert.equal(squad[0].mind.order.do, 'fall');
  run(12, () => { if (w.squads.length > 1 && squad[0].mind.foe) squad[0].mind.foe.at = w.time; });
  assert.equal(w.squads.length, 1);
  assert.ok(w.squads[0].of.includes(squad[0].id));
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
  assert.equal(s.over, null, 'the last is still to be kept');
  assert.equal(s.stand.r, s.g.holds[order[2]]);
  // Out of it the time stands still; in it, it runs out.
  const { left } = s.stand, { x, y } = s.me;
  Object.assign(s.me, { x: s.g.start.x, y: s.g.start.y, hp: 1e6 });
  for (let k = 0; k < 60; k++) s.step();
  assert.ok(Math.abs(s.stand.left - left) < 0.05, 'kept from afar');
  for (let k = 0; k < 75 * 60 && !s.over; k++) { Object.assign(s.me, { x, y, hp: 1e6, wounds: [], state: 'up' }); s.step(); }
  assert.equal(s.over, 'cleared');
  assert.ok(s.stand.sent >= 2, 'nobody came for it');
  assert.ok(s.stand.from.length < 2 || apart(s.stand.from[0], s.stand.from[1]) > 25, 'they came the same way twice');
});

test('the three key buildings are what they are called, and hold what they should', () => {
  for (let seed = 1; seed <= 24; seed++) {
    const g = district({ seed }), w = g.world, role = (name) => g.holds.find((r) => r.hold.role === name);
    assert.deepEqual(g.holds.map((r) => r.hold.role).sort(), ['aid', 'arms', 'radio']);
    const has = (r) => w.stores.filter((s) => s.place.x > r.x0 && s.place.x < r.x1 && s.place.y > r.y0 && s.place.y < r.y1).flatMap((s) => w.items.ownedBy(s)).map((i) => def(i.def));
    assert.ok(has(role('arms')).filter((d) => d.kind === 'gun' && d.tier > 2).length >= 1, `${seed}: no good gun in the armoury`);
    assert.ok(has(role('aid')).some((d) => d.treats === 'kit'), `${seed}: no kit in the aid post`);
    assert.ok(w.radio.on, `${seed}: no radio`);
    for (const s of w.stores.filter((q) => q.def === 'container.weapons_crate' || q.def === 'container.cabinet')) {
      const r = g.holds.find((q) => s.place.x > q.x0 && s.place.x < q.x1 && s.place.y > q.y0 && s.place.y < q.y1);
      if (!r) continue;
      let near = false;
      for (let a = 0; a < 6.28; a += 0.3) for (const d of [0.5, 0.8, 1.1, 1.4]) near ||= w.nav.reached(g.reach, s.place.x + Math.cos(a) * d, s.place.y + Math.sin(a) * d);
      assert.ok(near, `${seed}: a store in the ${r.title} cannot be got at`);
    }
    const [x, y] = w.radio.points[0], r = role('radio');
    assert.ok(x > r.x0 && x < r.x1 && y > r.y0 && y < r.y1, `${seed}: the radio is somewhere else`);
    assert.ok(w.radio.points.every((p) => w.vox.at(...p) !== 0), `${seed}: the set is not where it is thought to be`);
  }
});

test('while the radio lives a call brings squads from anywhere; blown up, it brings nobody', () => {
  for (const dead of [false, true]) {
    const g = district({ seed: 4 }), w = g.world, [q] = w.squads, me = w.player;
    if (dead) {
      const [x, y, z] = w.radio.points[30];
      explode(w, { x, y, z, charge: 0.4 });
      for (let k = 0; k < 40; k++) w.step();
      assert.equal(w.radio.on, false, 'it came through a blast');
    }
    // One squad fights someone it cannot reach yet; everyone else hears nothing.
    const others = w.squads.filter((o) => o !== q);
    for (let k = 0; k < 12 * 60; k++) {
      me.hp = 1e6;
      const at = w.person(q.of[0]);
      if (at?.mind) q.news = { id: me.id, x: at.x + 12, y: at.y, at: w.time };
      w.step();
    }
    const told = others.filter((o) => o.reach === Infinity).length;
    if (dead) assert.equal(told, 0, `${told} came`);
    else assert.ok(told >= 1, 'nobody came');
  }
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
