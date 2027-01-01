// What a body does with its weight: lying down, taking hold, shoving.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { apart } from '../../src/core/math.js';
import { Rng } from '../../src/core/rng.js';
import { Lay } from '../../src/map/lay.js';
import { addHostile } from '../../src/map/ground.js';
import { World } from '../../src/sim/world.js';
import { sendAfter } from '../../src/sim/bots.js';
import { explode } from '../../src/sim/blasts.js';
import { hang } from '../../src/sim/doors.js';
import { hurt } from '../../src/sim/health.js';
import { hold, put, room } from '../../src/sim/items.js';
import { strike } from '../../src/sim/matter.js';
import { Nav } from '../../src/sim/nav.js';
import { shove } from '../../src/sim/things.js';
import { RES, VOX } from '../../src/sim/voxels.js';
import { launch } from '../../src/sim/rounds.js';
import { MAT } from '../../src/sim/materials.js';
import { shows } from '../../src/sim/sight.js';
import { wobble } from '../../src/sim/weapon.js';
import { def } from '../../src/data/catalogue.js';
import { Input } from '../../src/ui/input.js';

const run = (w, seconds, each = () => {}) => { for (let k = 0; k < seconds * 60; k++) { w.step(); each(); } };
function field(more = () => {}, size = { w: 30, h: 20 }) {
  const w = new World({ ...size, seed: 4 });
  more(w);
  w.ready();
  const me = w.add({ team: 'player', x: 6, y: 10, player: true });
  Object.assign(me.intent, { aimX: 26, aimY: 10 });
  return { w, me };
}

test('flat on the ground there is less to hit, to see and to hear, and the gun is steadier', () => {
  const set = (stance) => {
    const { w, me } = field((q) => q.vox.box(8, 8, 0, 8.3, 12, 0.7, MAT.sand));
    hold(w, me, w.items.make('gun.maple_m4'));
    me.intent.stance = stance;
    run(w, 2);
    return { w, me };
  };
  const at = (stance) => {
    const { w, me } = set(stance), out = { sways: wobble(me), hit: 0 };
    // A round at every height, each at someone unhurt, from where nothing is in the way.
    for (let z = 0.1; z < 1.9; z += 0.1) {
      const one = set(stance);
      launch(one.w, { id: 99, team: 'hostile' }, 'gun.maple_m4', 'ammo.556_fmj', [1, 10, z], [1, 0, 0], 900);
      run(one.w, 0.05);
      if (one.me.hp < 100) out.hit++;
    }
    const foe = w.add({ team: 'hostile', x: 24, y: 10, face: Math.PI });
    Object.assign(foe.intent, { aimX: 6, aimY: 10 });
    run(w, 0.1);
    out.shown = shows(w, foe, me);
    me.intent.walkX = -1;
    me.intent.pace = 'walk';
    out.db = 0;
    const from = me.x;
    run(w, 1.5, () => { for (const e of w.events) if (e.kind === 'step' && e.by === me.id) out.db = Math.max(out.db, e.db); });
    out.went = from - me.x;
    return out;
  };
  const [stand, crouch, prone] = ['stand', 'crouch', 'prone'].map(at);
  for (const k of ['hit', 'shown', 'db', 'went', 'sways']) assert.ok(prone[k] < stand[k] && prone[k] <= crouch[k], `${k}: ${stand[k]}, ${crouch[k]}, ${prone[k]}`);
  assert.equal(prone.shown, 0);
  assert.ok(prone.went > 0.3, 'they do not crawl');
});

test('getting down and up takes time, and a blast finds less of who lies', () => {
  const { w, me } = field();
  const takes = (stance, there) => { me.intent.stance = stance; let k = 0; while (!there() && k < 300) { w.step(); k++; } return k / 60; };
  const down = takes('prone', () => me.crouch >= 1.6), up = takes('stand', () => me.crouch === 0);
  assert.ok(down > 0.5 && down < 1.2 && up > 0.5 && up < 1.2, `${down} s down, ${up} s up`);
  let stood = 0, lay = 0;
  for (let n = 0; n < 40; n++) for (const flat of [true, false]) {
    const f = new World({ w: 30, h: 20, seed: n });
    f.ready();
    const p = f.add({ team: 'hostile', x: 14, y: 10 });
    p.crouch = flat ? 1.6 : 0;
    explode(f, { x: 8, y: 10, z: 0.3, charge: 0.25, fragments: 800, reach: 15 });
    if (flat) lay += 100 - p.hp;
    else stood += 100 - p.hp;
  }
  assert.ok(lay < stood * 0.6, `${lay} against ${stood}`);
});

test('the crouch key: a tap to a knee and up, held to lie down and to get up', () => {
  const i = new Input(), last = { stance: 'stand' };
  const step = (n = 1) => { for (let k = 0; k < n; k++) { last.stance = i.intent(last, { x: 0, y: 0 }).stance; i.used(); } return last.stance; };
  const press = (key = 'KeyC', id = 'crouch') => { i.pressed.add(id); i.held.add(key); };
  const tap = () => { press(); i.held.delete('KeyC'); return step(2); };
  const long = () => { press(); step(40); i.held.delete('KeyC'); return step(2); };
  assert.equal(tap(), 'crouch');
  assert.equal(tap(), 'stand');
  assert.equal(long(), 'prone');
  assert.equal(tap(), 'crouch');
  assert.equal(long(), 'prone');
  assert.equal(long(), 'stand');
  long();
  press('Space', 'vault');
  const up = i.intent(last, { x: 0, y: 0 });
  assert.ok(up.stance === 'stand' && !up.vault);
});

/** Someone shot dead, and lying still. */
function corpse(w, x, y) {
  const o = w.add({ team: 'hostile', x, y });
  hurt(w, o, { damage: 1000, part: 'torso', dx: 1, dy: 0 });
  run(w, 3);
  return o;
}
const grip = (w, p) => { p.intent.act = { do: 'grip' }; run(w, 0.7); };

test('a body is dragged round a corner with both hands, bleeds on the way, and lies where it is let go', () => {
  const { w, me } = field((q) => q.vox.box(10, 0, 0, 16, 9, 2.7, MAT.concrete));
  const o = corpse(w, 12, 9.7), gun = w.items.make('gun.maple_m4');
  hold(w, me, gun);
  Object.assign(me, { x: o.x - 1, y: 9.7, face: 0 });
  grip(w, me);
  assert.equal(me.grip?.body, o.id);
  assert.equal(me.hands, null, 'the gun is still in hand');
  const marks = w.stains.length, steps = [];
  for (const [walk, there] of [[[-1, 0], () => me.x < 9.3], [[0, -1], () => me.y < 5]]) {
    [me.intent.walkX, me.intent.walkY] = walk;
    let k = 0;
    while (!there() && k++ < 900) {
      const { x, y } = o;
      w.step();
      steps.push(Math.hypot(o.x - x, o.y - y));
      assert.ok(me.grip, `lost at ${o.x.toFixed(1)}, ${o.y.toFixed(1)}`);
    }
    assert.ok(there(), `got to ${me.x.toFixed(1)}, ${me.y.toFixed(1)}`);
  }
  assert.ok(o.x < 10 && o.y < 8 && apart(o, me) < 2.2, `it is at ${o.x.toFixed(1)}, ${o.y.toFixed(1)}`);
  assert.ok(Math.max(...steps) < 0.2, `it jumped ${Math.max(...steps).toFixed(2)} m`);
  for (const q of o.ragdoll.at) assert.equal(w.vox.at(...q), 0, 'a limb is in the wall');
  assert.ok(w.stains.length > marks + 5 && me.tired > 0 && me.stamina < 1);
  Object.assign(me.intent, { walkX: 0, walkY: 0, act: { do: 'grip' } });
  run(w, 2);
  assert.equal(me.grip, null);
  assert.equal(me.hands, gun, 'the gun did not come back to hand');
  const at = { x: o.x, y: o.y };
  me.intent.walkY = -1;
  run(w, 2);
  assert.ok(apart(o, at) < 0.05);
  assert.ok(w.finite());
});

test('a hit makes one let go; nobody drags who is on their feet', () => {
  const { w, me } = field(), o = w.add({ team: 'hostile', x: 6.8, y: 10 });
  grip(w, me);
  assert.equal(me.grip, null);
  o.surrendered = true;
  grip(w, me);
  assert.equal(me.grip?.body, o.id);
  me.intent.walkX = -1;
  run(w, 2);
  assert.ok(apart(o, me) < 1 && o.x < 6, `left behind at ${o.x.toFixed(1)}`);
  hurt(w, me, { damage: 20, part: 'torso' });
  run(w, 0.1);
  assert.equal(me.grip, null);
});

test('a body on the ground stops a round meant for whoever lies behind it', () => {
  const { w } = field(), o = corpse(w, 12, 10), [x, y, z] = o.parts[2].a;
  let struck = false;
  launch(w, { id: 99, team: 'hostile' }, 'gun.maple_m4', 'ammo.9x19_fmj', [x, y - 4, z], [0, 1, 0], 380);
  run(w, 0.1, () => { struck ||= w.events.some((e) => e.kind === 'struckBody' && e.person === o.id); });
  assert.ok(struck);
});

/** Open ground with props laid on it: [name, x, y, turn]. */
function furnished(props, more = () => {}, size = { w: 30, h: 20 }) {
  const L = new Lay(size.w, size.h);
  return field((q) => { L.world = q; more(q); for (const [name, x, y, turn = 0] of props) L.prop(name, x, y, turn, new Rng(1)); }, size);
}
/** How many voxels there are of each matter in all the world. */
function matter(w) {
  const n = new Float64Array(128), v = w.vox;
  for (const slot of v.index) {
    if (slot < 0) n[-slot] += 512;
    else if (slot > 0) for (let i = 0; i < 512; i++) n[v.store[slot * 512 + i]]++;
  }
  return [...n].slice(1);
}
const shape = (w, t) => Buffer.from(w.vox.read(t.x0, t.y0, w.vox.ground, t.x1, t.y1, t.z1));

test('what can be moved is known by its box, and what is built in is not', () => {
  const { w } = furnished([['desk', 10, 10], ['chair', 14, 10, 1], ['drum', 18, 10], ['toilet', 22, 10], ['car', 14, 4]]);
  assert.deepEqual(w.things.map((t) => t.name), ['desk', 'chair', 'drum']);
  for (const t of w.things) {
    const all = w.vox.read(t.x0 - 6, t.y0 - 6, w.vox.ground, t.x1 + 6, t.y1 + 6, t.z1 + 6).reduce((n, m) => n + (m > 0), 0), own = shape(w, t).reduce((n, m) => n + (m > 0), 0);
    assert.equal(own, all, `${t.name} reaches out of its box`);
  }
});

test('a hundred shoves keep every voxel, hole and crack of a desk, and lose none', (t) => {
  const { w } = furnished([['desk', 14, 10]]), [d] = w.things, rng = new Rng(3), took = [];
  strike(w, 13.5, 9.65, 0.4, 900);
  strike(w, 14.2, 10, 0.75, 300);
  run(w, 1);
  const before = matter(w), looks = shape(w, d), used = w.vox.used - w.vox.free.length;
  assert.ok(looks.some((m) => m > 127), 'nothing is cracked');
  for (let k = 0; k < 100; k++) {
    const [dx, dy] = rng.pick([[1, 0], [-1, 0], [0, 1], [0, -1]]), n = rng.int(1, 4), at = performance.now();
    assert.ok(shove(w, d, dx * n, dy * n), `shove ${k}`);
    w.nav.follow();
    took.push(performance.now() - at);
  }
  assert.deepEqual(matter(w), before);
  assert.ok(shape(w, d).equals(looks), 'it has another shape');
  assert.ok(w.vox.used - w.vox.free.length <= used + 60, 'a trail of empty bricks');
  took.sort((a, b) => a - b);
  t.diagnostic(`SHOVE a desk, walking grid and all: half ${took[50].toFixed(2)} ms, p95 ${took[95].toFixed(2)}, worst ${took[99].toFixed(2)}`);
  // The walking grid is what it would be, read afresh.
  const fresh = new Nav(w.vox, w.ground);
  for (const k of ['fine', 'way']) assert.deepEqual(w.nav[k], fresh[k], k);
});

test('a desk is taken hold of, pushed and pulled, and is cover where it is left', (t) => {
  const { w, me } = furnished([['desk', 7.2, 10, 1]]), [d] = w.things, took = [];
  hold(w, me, w.items.make('gun.maple_m4'));
  grip(w, me);
  assert.equal(me.grip?.thing, 0);
  assert.equal(me.hands, null);
  const from = d.x0, gap = d.x0 / RES - me.x, foe = w.add({ team: 'hostile', x: 20, y: 10, face: Math.PI });
  Object.assign(foe.intent, { aimX: 6, aimY: 10 });
  me.intent.walkX = 1;
  for (let k = 0; k < 180; k++) { const at = performance.now(); w.step(); took.push(performance.now() - at); }
  const went = (d.x0 - from) / RES;
  assert.ok(went > 1.5 && went < 4, `pushed ${went.toFixed(1)} m in 3 s`);
  assert.ok(Math.abs(d.x0 / RES - me.x - gap) < 0.05, 'the hands came off it');
  assert.ok(me.stamina < 0.95 && me.tired > 0);
  me.intent.walkX = -1;
  run(w, 1.5);
  assert.ok(d.x0 < from + went * RES - 10, 'not pulled back');
  Object.assign(me.intent, { walkX: 0, act: { do: 'grip' }, stance: 'prone' });
  run(w, 3);
  assert.equal(me.grip, null);
  assert.ok(me.hands);
  assert.equal(shows(w, foe, me), 0, 'they are seen over it');
  assert.equal(w.pieces.length + w.falling.length, 0, 'it fell apart');
  took.sort((a, b) => a - b);
  t.diagnostic(`SHOVE steps of a world with one: half ${took[90].toFixed(2)} ms, p95 ${took[171].toFixed(2)}, worst ${took[179].toFixed(2)}`);
});

test('things in a crate go with it, and so do its place, a drum\'s fuel, and what lies on it', () => {
  const { w } = furnished([['weapons_crate', 10, 10], ['drum', 14, 10]]), [store] = w.stores, thing = w.items.make('med.bandage');
  put(thing, room(w.items, thing, store));
  w.vox.box(9.9, 9.9, 0.55, 10.1, 10.1, 0.65, MAT.brick);
  const before = matter(w), [crate, drum] = w.things, at = { ...store.place }, [tank] = w.fuel.values();
  for (let k = 0; k < 20; k++) assert.ok(shove(w, crate, 0, 1) && shove(w, drum, 0, -1));
  assert.ok(Math.abs(store.place.y - at.y - 20 * VOX) < 1e-9 && store.place.x === at.x);
  assert.deepEqual(w.items.inGrid(store), [thing]);
  assert.ok(Math.abs(tank.y - 10 + 20 * VOX) < 0.02);
  assert.equal(w.vox.at(10, 10 + 20 * VOX, 0.6), MAT.brick);
  assert.deepEqual(matter(w), before);
});

test('nothing is shoved through a wall, a person, a leaf, another thing or over a pit', () => {
  const { w, me } = furnished([['desk', 10, 10], ['chair', 10, 12]], (q) => {
    q.vox.box(11, 8, 0, 11.2, 12, 2.7, MAT.brick);
    q.vox.box(8.4, 9.4, -0.4, 9, 10.6, 0, 0);
  });
  const [d] = w.things, most = (dx, dy) => { let n = 0; while (n < 200 && shove(w, d, dx, dy)) n++; for (let k = 0; k < n; k++) shove(w, d, -dx, -dy); return n; }, before = matter(w);
  const [right, left, up, down] = [most(1, 0), most(-1, 0), most(0, 1), most(0, -1)];
  assert.ok(right > 4 && right < 10, `${right} toward the wall`);
  assert.ok(left > 2 && left < 14, `${left} toward the pit`);
  assert.ok(up > 20 && up < 50, `${up} toward the chair`);
  assert.equal(down, 200);
  Object.assign(me, { x: 10, y: 9 });
  assert.ok(most(0, -1) < 15, 'through someone');
  Object.assign(me, { x: 3, y: 3 });
  hang(w, { x: 9.5, y: 8.8, a: 0, length: 1 });
  assert.ok(most(0, -1) < 28, 'through a leaf');
  assert.deepEqual(matter(w), before);
});

/** A room of concrete with a door in its west side, and one in its east if asked, and something behind the first. */
function barricaded(what, { east = false, x = 11, turn = 1 } = {}) {
  const out = furnished([[what, x, 10, turn]], (q) => {
    for (const [a, b, c, d] of [[10, 6, 16, 6.2], [10, 13.8, 16, 14], [10, 6, 10.2, 14], [15.8, 6, 16, 14]]) q.vox.box(a, b, 0, c, d, 2.7, MAT.concrete);
    for (const at of east ? [10, 15.8] : [10]) {
      q.vox.box(at, 9.5, 0, at + 0.2, 10.5, 2.05, 0);
      hang(q, { x: at + 0.1, y: 9.52, a: Math.PI / 2, length: 0.96 });
    }
  });
  const [t] = out.w.things;
  while (shove(out.w, t, -1, 0));
  out.w.nav.follow();
  return { ...out, t };
}

test('a door with a desk behind it does not open to someone leaning on it, a chair gives way, and nobody goes over or through', () => {
  for (const [what, holds] of [['desk', true], ['chair', false]]) {
    const { w, me } = barricaded(what);
    Object.assign(me, { x: 9, y: 10 });
    Object.assign(me.intent, { walkX: 1, vault: true });
    run(w, 6);
    assert.equal(me.x < 10, holds, `${what}: at ${me.x.toFixed(2)}`);
    if (holds) assert.ok(w.doors[0].held && Math.abs(w.doors[0].swing) < 0.6);
  }
});

test('a door that is kept from opening is kicked down from one spot, whatever holes are in it', () => {
  const { w, me } = field((q) => {
    q.vox.box(10, 6, 0, 10.2, 14, 2.7, MAT.concrete);
    q.vox.box(10, 9.5, 0, 10.2, 10.5, 2.05, 0);
    // A bar across behind it: a foot that goes through the leaf meets nothing over or under that.
    q.vox.box(10.2, 9, 0.6, 10.5, 11, 0.71, MAT.concrete);
    hang(q, { x: 10.1, y: 9.52, a: Math.PI / 2, length: 0.96 });
  });
  me.x = 9.6;
  const [d] = w.doors;
  let kicks = 0, landed = 0;
  const went = [];
  while (!d.gone && kicks < 14) {
    kicks++;
    me.intent.act = { do: 'kick' };
    run(w, 1, () => { landed += w.events.filter((e) => e.kind === 'kick').length; });
    went.push(`${d.lost} at ${d.swing.toFixed(2)}${d.held ? ' held' : ''}`);
  }
  assert.ok(d.gone, `${landed} of ${kicks} kicks landed, of ${d.w * d.h} gone ${went.join(', ')}, from ${me.x.toFixed(2)}, ${me.y.toFixed(2)}`);
  assert.equal(landed, kicks, 'a kick met nothing');
});

test('whoever wants in finds out by pushing, then goes round, or breaks in where there is no other way', (t) => {
  for (const [what, east] of [['desk', true], ['desk', false], ['wardrobe', false]]) {
    const { w, me } = barricaded(what, { east });
    // One who gave up is looked for as before, but never fired on from outside.
    Object.assign(me, { x: 13, y: 10, hp: 1e6, surrendered: true });
    w.sky.fog = 1;
    const p = addHostile(w, new Rng(3), { x: 5, y: 10, kind: 'rifleman', posture: 'free' });
    // Not by blowing it, and not by shooting it down.
    for (const i of w.items.ownedBy(p)) if (def(i.def).kind === 'grenade') w.items.drop(i);
    let found = null, inside = null, still = 0, longest = 0;
    for (let k = 0; k < 60 * 60 && inside === null; k++) {
      if (!p.mind.foe) sendAfter(w, p, me);
      p.mind.aimedAt = Infinity;
      w.step();
      if (Object.keys(p.mind.blocked ?? {}).length > 0) found ??= w.time;
      still = p.speed < 0.1 && !(p.kick > 0) ? still + 1 / 60 : 0;
      longest = Math.max(longest, still);
      if (p.x > 10.4 && p.x < 15.6 && p.y > 6.4 && p.y < 13.6) inside = w.time;
    }
    const by = p.x > 13 ? 'round' : 'through';
    t.diagnostic(`DOOR ${what}, ${east ? 'another way in' : 'no other way'}: found ${found?.toFixed(1)} s, in ${inside?.toFixed(1)} s ${by}, stood ${longest.toFixed(1)} s at most, leaf ${w.doors[0].gone ? 'down' : 'up'}`);
    assert.ok(inside !== null, `${what}: at ${p.x.toFixed(1)}, ${p.y.toFixed(1)}, ${p.mind.plan}, path ${p.mind.path?.length}, blocked ${JSON.stringify(p.mind.blocked)}`);
    assert.ok(found !== null, 'they knew without trying');
    assert.equal(by === 'round', east);
    assert.ok(longest < 15 && inside < 40, `${what}: in only after ${inside.toFixed(0)} s`);
  }
});
