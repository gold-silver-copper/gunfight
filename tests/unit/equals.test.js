import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Rng } from '../../src/core/rng.js';
import { addHostile } from '../../src/map/ground.js';
import { against, heard } from '../../src/sim/bots.js';
import { hurt } from '../../src/sim/health.js';
import { def } from '../../src/data/catalogue.js';
import { hold } from '../../src/sim/items.js';
import { makeGun } from '../../src/sim/loadout.js';
import { MAT } from '../../src/sim/materials.js';
import { muster } from '../../src/sim/squads.js';
import { World } from '../../src/sim/world.js';
import { comeIn, district } from '../../src/map/district.js';

const field = () => {
  const w = new World({ w: 60, h: 40, seed: 5 });
  w.ready();
  return { w, rng: new Rng(3) };
};

test('the same hit costs anyone the same, and kills at the same point', () => {
  const { w } = field(), me = w.add({ team: 'player', x: 10, y: 10, player: true }), other = w.add({ team: 'hostile', x: 20, y: 10 });
  for (const p of [me, other]) hurt(w, p, { damage: 30, part: 'torso' });
  assert.ok(me.hp < 100);
  assert.equal(me.hp, other.hp);
  for (const p of [me, other]) {
    p.hp = 31;
    hurt(w, p, { damage: 30, part: 'torso', flat: true });
    assert.notEqual(p.state, 'dead');
    assert.equal(p.state, 'down');
  }
});

test('a noise tells that someone is there, and not who', () => {
  const { w, rng } = field(), me = w.add({ team: 'player', x: 10, y: 20, player: true }), p = addHostile(w, rng, { x: 30, y: 20, kind: 'rifleman' });
  heard(w, p, { kind: 'shot', x: me.x, y: me.y, by: me.id }, 120);
  assert.equal(p.mind.foe.id, null);
  assert.ok(Math.hypot(p.mind.foe.x - me.x, p.mind.foe.y - me.y) < 15);
});

test('two bands fight it out where there is no player', () => {
  const { w, rng } = field(), of = (x, team) => [16, 20, 24].map((y) => Object.assign(addHostile(w, rng, { x, y, kind: 'rifleman', posture: 'free' }), { team, face: x < 30 ? 0 : Math.PI }));
  const all = [...of(20, 'hostile'), ...of(40, 'others')], fired = new Set();
  for (let k = 0; k < 60 * 60; k++) {
    w.step();
    for (const e of w.events) if (e.kind === 'shot') fired.add(w.person(e.by).team);
  }
  assert.deepEqual([...fired].sort(), ['hostile', 'others']);
  assert.ok(all.some((p) => p.wounds.length > 0 || p.state === 'dead'), 'nobody was hit');
});

/** Four of a band that is at peace with the player, close by and looking on. */
function neighbours() {
  const { w, rng } = field(), me = w.add({ team: 'player', x: 14, y: 20, player: true });
  me.hp = 1e6;
  w.peace = ['player', 'others'];
  const squad = [17, 19, 21, 23].map((y) => Object.assign(addHostile(w, rng, { x: 26, y, kind: 'rifleman', posture: 'free', team: 'others' }), { face: Math.PI }));
  muster(w, squad, { reach: 99 });
  const fired = new Set(), run = (s) => { for (let k = 0; k < s * 60; k++) { w.step(); for (const e of w.events) if (e.kind === 'shot') fired.add(e.by); } };
  return { w, me, squad, fired, run };
}

test('a band at peace lets the player be, even when it hears them fire', () => {
  const { w, me, squad, fired, run } = neighbours();
  run(5);
  w.sound(me, 'shot', 1.4, { db: 130 });
  run(10);
  assert.equal(fired.size, 0);
  assert.ok(squad.every((p) => !against(w, p, me)));
});

test('one who is hurt holds it against whoever did it, and so does the squad', () => {
  const { w, me, squad, fired, run } = neighbours();
  run(1);
  hurt(w, squad[0], { damage: 20, part: 'torso', by: me.id, dx: 1, dy: 0 });
  run(10);
  assert.ok(squad.filter((p) => p.state === 'up').every((p) => against(w, p, me)), 'not all of them');
  assert.ok(squad.slice(1).some((p) => fired.has(p.id)), 'nobody took it up');
});

test('a death is held against nobody when whoever did it is not to be seen', () => {
  for (const seen of [true, false]) {
    const { w, me, squad, run } = neighbours();
    if (!seen) Object.assign(me, { x: 14, y: 36 });
    if (!seen) w.vox.box(2, 32, 0, 58, 32.3, 2.7, MAT.concrete);
    hurt(w, squad[0], { damage: 500, part: 'torso', by: me.id });
    run(2);
    assert.equal(squad[0].state, 'dead');
    assert.equal(squad.slice(1).some((p) => against(w, p, me)), seen, seen ? 'they saw and do not mind' : 'they know what they cannot');
  }
});

test('a district has two bands at war, and one of them has nothing against the player', () => {
  for (const seed of [1, 2, 3, 4, 5, 6]) {
    const g = district({ seed }), { world: w } = g;
    assert.ok(comeIn(g), `${seed}: no way in`);
    const others = w.people.filter((p) => p.team === 'others'), theirs = w.people.filter((p) => p.team === 'hostile');
    assert.equal(others.length, 8);
    assert.ok(others.every((p) => !w.clearLine(w.player.x, w.player.y, 1.6, p.x, p.y, 1.6) || Math.hypot(p.x - w.player.x, p.y - w.player.y) > 40), `${seed}: come in before the player's eyes`);
    assert.ok(w.people.length <= 69, `${seed}: ${w.people.length} people`);
    const band = (p) => p.worn.band?.def ?? null, worn = new Set(others.map(band));
    assert.equal(worn.size, 1, `${seed}: ${[...worn]}`);
    assert.ok(!worn.has(null) && !theirs.some((p) => worn.has(band(p))), `${seed}: they cannot be told apart`);
    assert.ok(others.every((p) => !against(w, p, w.player) && against(w, p, theirs[0])));
    assert.ok(theirs.every((p) => against(w, p, w.player) && against(w, p, others[0])));
  }
});

test('the bands of a district find and fight each other while the player only stands at its edge', (t) => {
  let hurtBy = 0;
  for (const seed of [1, 2, 3]) {
    const g = district({ seed }), { world: w } = g, me = w.player, shots = { hostile: 0, others: 0 }, at = { hostile: 0, others: 0 };
    let first = null, atMe = 0, met = null;
    me.hp = 1e6;
    comeIn(g);
    for (let k = 0; k < 120 * 60; k++) {
      w.step();
      for (const e of w.events) {
        const by = w.person(e.by);
        if (e.kind === 'shot') { shots[by.team]++; first ??= w.time; }
        if (e.kind === 'wounded' && e.person === me.id) atMe++;
        else if (e.kind === 'wounded' && by && by.team !== w.person(e.person).team) { at[by.team]++; met ??= w.time; }
      }
    }
    const dead = (team) => w.people.filter((p) => p.team === team && p.state === 'dead').length;
    hurtBy += at.hostile + at.others;
    t.diagnostic(`WAR seed ${seed}: first shot ${first?.toFixed(0) ?? 'never'} s, first hit ${met?.toFixed(0) ?? 'never'} s, shots ${shots.hostile} and ${shots.others}, hits ${at.hostile} and ${at.others}, dead ${dead('hostile')} and ${dead('others')}, hits on the player ${atMe}`);
    assert.ok(met === null || met > 3, `${seed}: they came in under fire`);
  }
  assert.ok(hurtBy > 0, 'they never met');
});

test('a stranger warns an armed one off, and only one who keeps a gun on them makes an enemy', () => {
  const meet = (act) => {
    const w = new World({ w: 60, h: 40, seed: 5 });
    w.ready();
    w.peace = ['player', 'others'];
    const me = w.add({ team: 'player', x: 20, y: 20, player: true }), p = addHostile(w, new Rng(3), { x: 29, y: 20, team: 'others', kind: 'rifleman', posture: 'guard' });
    hold(w, me, makeGun(w, new Rng(1), def('gun.jay40'), 1).gun);
    p.face = Math.PI;
    const said = new Set();
    for (let k = 0; k < 600; k++) {
      act(me, p);
      w.step();
      for (const e of w.events) if (e.kind === 'shout') said.add(e.what);
    }
    return { said, foe: against(w, p, me), shots: w.shots };
  };
  const away = meet((me) => Object.assign(me.intent, { aimX: 20, aimY: 35 }));
  assert.ok(away.said.has('warned') && !away.foe && away.shots === 0);
  const on = meet((me, p) => Object.assign(me.intent, { aimX: p.x, aimY: p.y }));
  assert.ok(on.said.has('aimed'), 'not told to put it down');
  assert.ok(on.foe, 'stared down a barrel for ten seconds and thought nothing of it');
});
