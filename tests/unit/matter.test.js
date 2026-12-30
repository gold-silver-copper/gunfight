import assert from 'node:assert/strict';
import { test } from 'node:test';
import { World } from '../../src/sim/world.js';
import { KNOCK, MAT, MATERIALS } from '../../src/sim/materials.js';
import { VOX } from '../../src/sim/voxels.js';
import { strike } from '../../src/sim/matter.js';
import { after, launch } from '../../src/sim/rounds.js';
import { Rng } from '../../src/core/rng.js';
import { PROPS } from '../../src/data/props.js';
import { Lay } from '../../src/map/lay.js';
import { explode, smoky } from '../../src/sim/blasts.js';
import { shows } from '../../src/sim/sight.js';
import { pack, unpack } from '../../src/sim/save.js';
import { def } from '../../src/data/catalogue.js';
import { CARTRIDGES, LOADS } from '../../src/data/guns.js';

/** A bare field with one wall across x = 10, of a material and thickness. */
function field(material = null, thick = 0.2) {
  const w = new World({ w: 24, h: 16, seed: 1 });
  if (material) w.vox.box(10, 2, 0, 10 + thick, 14, 2.7, MAT[material]);
  w.ready();
  return w;
}

test('every material has its own id and a paint keeps its parent\'s strength', () => {
  MATERIALS.slice(1).forEach((m, i) => assert.equal(m.id, i + 1));
  assert.equal(MATERIALS[MAT.rust].strength, MATERIALS[MAT['sheet steel']].strength);
  assert.notEqual(MAT.rust, MAT['sheet steel']);
});

test('voxels keep what is put in them, and boxes agree with single cells', () => {
  const { vox: v } = field();
  v.fill(3, 5, 30, 21, 19, 41, MAT.brick);
  for (const [x, y, z, want] of [[3, 5, 30, MAT.brick], [20, 18, 40, MAT.brick], [21, 18, 40, 0], [2, 5, 30, 0], [10, 10, 41, 0]]) assert.equal(v.raw(x, y, z) & 127, want);
  v.set(10, 10, 35, 0);
  assert.equal(v.raw(10, 10, 35) & 127, 0);
  assert.equal(v.raw(11, 10, 35) & 127, MAT.brick);
});

test('a look stops at brick, passes glass, and measures the way to a wall', () => {
  const brick = field('brick').vox, glass = field('glass', 0.03).vox;
  assert.ok(Math.abs(brick.see(4, 8, 1.5, 1, 0, 0, 20) - 6) < 2 * VOX);
  assert.ok(brick.clear(4, 8, 1.5, 9.5, 8, 1.5));
  assert.ok(!brick.clear(4, 8, 1.5, 12, 8, 1.5));
  assert.ok(glass.clear(4, 8, 1.5, 12, 8, 1.5));
});

test('rays at any angle agree with stepping through the voxels', () => {
  const { vox: v } = field('brick');
  for (let k = 0; k < 60; k++) {
    const a = k * 0.21 + 0.01, dx = Math.cos(a), dy = Math.sin(a);
    const t = v.see(5, 8, 1.1, dx, dy, 0, 14);
    let slow = 0;
    while (slow < 14 && v.at(5 + dx * slow, 8 + dy * slow, 1.1) === 0) slow += 0.002;
    const inside = 5 + dx * slow < v.w && 5 + dx * slow > 0 && 8 + dy * slow > 0 && 8 + dy * slow < v.h;
    if (inside) assert.ok(Math.abs(t - slow) < 0.02, `angle ${a}: ${t} and ${slow}`);
  }
});

test('energy takes voxels for their price and the rest is strain', () => {
  const w = field('drywall', 0.03);
  const price = KNOCK[MAT.drywall];
  assert.equal(strike(w, 10.01, 8, 1.4, price * 0.75).count, 0);
  // Ten voxels' worth takes ten, and one more for the strain already there.
  const cheap = strike(w, 10.01, 8, 1.4, price * 10.5).count;
  assert.ok(cheap === 10 || cheap === 11, `${cheap} voxels of plasterboard`);
  const hard = strike(field('concrete'), 10.01, 8, 1.4, 60);
  assert.equal(hard.count, 0);
});

test('rounds lose more to more matter, and rifles pass what pistols do not', () => {
  const left = (id, m, length) => {
    const a = def(id), c = CARTRIDGES[a.cartridge], l = LOADS[a.load];
    return after(0.5 * a.bullet * a.mps ** 2, a.bullet, Math.PI * (c.mm / 2000) ** 2, l.spread * (c.threat >= 2 ? 1.6 : 1.25), c.threat >= 2 ? 1.3 : 0.75, MAT[m], length);
  };
  let last = Infinity;
  for (let k = 0; k < 10; k++) {
    const e = left('ammo.556_fmj', 'wood', k * 0.04);
    assert.ok(e >= 0 && (e < last || last === 0), `${e} after ${last}`);
    last = e;
  }
  assert.ok(left('ammo.556_fmj', 'drywall', 0.03) > 800);
  assert.equal(left('ammo.556_fmj', 'concrete', 0.2), 0);
  assert.equal(left('ammo.9x19_fmj', 'brick', 0.2), 0);
  assert.ok(left('ammo.556_ap', 'brick', 0.09) > left('ammo.556_fmj', 'brick', 0.09));
});

test('what loses its footing falls and becomes still matter again', () => {
  const w = field();
  w.vox.box(8, 8, 0, 8.2, 8.2, 1.2, MAT.wood);
  w.vox.box(7.6, 7.6, 1.2, 8.6, 8.6, 1.3, MAT.wood);
  w.ready();
  w.vox.box(8, 8, 0.4, 8.2, 8.2, 0.6, 0);
  w.loosen(260, 260, w.vox.ground + 18);
  w.step();
  assert.equal(w.pieces.length, 1);
  assert.equal(w.vox.at(7.8, 7.8, 1.25), 0, 'the top has left its place');
  for (let k = 0; k < 600 && w.pieces.length > 0; k++) w.step();
  assert.equal(w.pieces.length, 0);
  let low = 0;
  for (let x = 6.5; x < 9.7; x += VOX) for (let y = 6.5; y < 9.7; y += VOX) for (let z = 0.02; z < 0.8; z += VOX) if (w.vox.at(x, y, z) === MAT.wood) low++;
  assert.ok(low > 200, `${low} voxels lie on the floor`);
});

test('a rifle round goes through plasterboard and leaves a hole to see through', () => {
  const w = field('drywall', 0.03);
  const by = { id: -1, team: 'player' };
  launch(w, by, 'gun.maple_m4', 'ammo.556_fmj', [6, 8, 1.4], [1, 0, 0], 900);
  w.step();
  assert.ok(w.rounds.length === 0 || w.rounds[0].x > 10.1);
  assert.ok(w.vox.clear(9, 8, 1.4, 11, 8, 1.4));
  assert.ok(!smoky(w, 9, 8, 11, 8));
});

test('nothing is laid hanging in the air: every prop and every site stands by itself', () => {
  const falls = [];
  for (const name of Object.keys(PROPS)) {
    const L = new Lay(24, 16), w = new World({ w: 24, h: 16, seed: 3 });
    L.world = w;
    L.prop(name, 12, 8, 0, new Rng(5));
    w.ready();
    const g = w.vox.ground;
    for (let z = g; z < w.vox.nz; z += 2) for (let y = 128; y < 384; y += 3) for (let x = 250; x < 520; x += 3) if (w.vox.raw(x, y, z)) w.loosen(x, y, z - 1);
    for (let k = 0; k < 400 && (w.loosened.size > 0 || w.asking); k++) w.step();
    if (w.pieces.length > 0) falls.push(name);
  }
  assert.deepEqual(falls, []);
});

test('a grenade by a thin wall opens a way through; brick keeps standing', () => {
  for (const [m, thick, open] of [['drywall', 0.03, true], ['plywood', 0.03, true], ['concrete', 0.2, false]]) {
    const w = field(m, thick);
    explode(w, { x: 9, y: 8, z: 0.2, charge: 0.25, fragments: 800, reach: 15 });
    for (let k = 0; k < 240; k++) w.step();
    const way = w.nav.route(8.5, 8, 11.5, 8, { most: 600 });
    const gap = [];
    for (let z = 2.6; z > 0; z -= 0.125) gap.push(Array.from({ length: 32 }, (_, i) => (w.vox.at(10.01, 6 + i * 0.125, z) ? '#' : '.')).join(''));
    assert.equal(!!way, open, `${m}\n${gap.join('\n')}`);
  }
});

test('a wall cut off at its foot comes down in more than one step, and all of it', () => {
  const w = field('brick');
  w.vox.box(9.9, 1.9, 0.3, 10.4, 14.1, 0.5, 0);
  for (let y = 70; y < 440; y += 8) w.loosen(322, y, w.vox.ground + 15);
  let most = 0, clouds = 0;
  for (let k = 0; k < 900; k++) {
    w.step();
    most = Math.max(most, w.pieces.length);
    clouds = Math.max(clouds, w.smokes.length);
  }
  assert.ok(clouds > 0 && clouds <= 12, `${clouds} clouds`);
  assert.ok(most > 5, `${most} pieces`);
  assert.equal(w.vox.at(10.1, 8, 2.4), 0);
  assert.ok(w.finite());
});

test('what a run of blasts loosens is worked off, not kept', () => {
  const w = field('brick');
  w.vox.box(6, 2, 0, 6.03, 14, 2.7, MAT.plywood);
  w.ready();
  for (const y of [4, 7, 10, 12]) explode(w, { x: 8, y, z: 0.2, charge: 0.25, fragments: 800 });
  for (let k = 0; k < 300; k++) w.step();
  assert.equal(w.loosened.size, 0);
  assert.equal(w.asking, null);
  assert.equal(w.falling.length, 0);
  assert.equal(w.waves.length, 0);
});

test('what stands on one voxel stands, and falls when that goes, however big it is', () => {
  const w = field();
  // A slab on a post of one voxel, over many bricks.
  w.vox.box(6, 4, 1.5, 14, 12, 1.6, MAT.wood);
  const g = w.vox.ground;
  w.vox.fill(320, 256, g, 321, 257, g + 48, MAT.wood);
  w.ready();
  w.loosen(321, 256, g + 47);
  for (let k = 0; k < 30; k++) w.step();
  assert.equal(w.pieces.length + w.falling.length, 0);
  assert.notEqual(w.vox.at(7, 5, 1.55), 0);
  w.vox.set(320, 256, g + 20, 0);
  w.loosen(320, 256, g + 20);
  for (let k = 0; k < 900; k++) w.step();
  assert.equal(w.vox.at(7, 5, 1.55), 0);
  assert.equal(w.falling.length, 0);
});

test('a frag against brick hides two people from one another along the wall for two to three seconds', (t) => {
  const w = field('brick');
  const a = w.add({ team: 'player', player: true, x: 9.5, y: 4 });
  const b = w.add({ team: 'hostile', x: 9.5, y: 12 });
  assert.ok(shows(w, a, b) > 0);
  explode(w, { x: 9.95, y: 8, z: 0.2, charge: 0.25 });
  let hidden = 0;
  for (let k = 0; k < 330; k++) {
    w.step();
    if (k === 30) {
      assert.equal(w.smokes.length, 1);
      assert.equal(w.smokes[0].dust, MAT.brick);
      assert.ok(w.smokes[0].r >= 1.6);
    }
    assert.equal(shows(w, a, b) === 0, shows(w, b, a) === 0);
    if (!shows(w, a, b)) hidden++;
  }
  t.diagnostic(`${hidden} steps hidden`);
  assert.ok(hidden >= 120 && hidden <= 180, `${hidden} steps hidden`);
  assert.equal(w.smokes.length, 0);
  assert.ok(shows(w, a, b) > 0);
});

test('wrecking a house gives the same bounded clouds each time and leaves old smoke alone', () => {
  const old = field();
  old.smokes.push({ x: 1, y: 8, r: 3.6, born: 0, life: 18, seed: 0.25 });
  for (const x of [4, 9, 14, 19]) old.vox.box(x, 1, 0, x + 0.2, 15, 2.7, MAT.concrete);
  const data = pack(old);
  const wreck = () => {
    const w = unpack(data);
    for (const x of [4, 9, 14, 19]) for (const y of [2, 6, 10, 14]) explode(w, { x: x - 0.05, y, z: 0.2, charge: 0.25 });
    for (let i = 0; i < 100; i++) {
      w.step();
      assert.ok(w.smokes.length <= 13);
    }
    assert.deepEqual(w.smokes[0], old.smokes[0]);
    assert.ok(smoky(w, 0, 8, 2, 8));
    assert.equal(w.smokes.length, 13);
    return [w.digest(), w.smokes];
  };
  assert.deepEqual(wreck(), wreck());
});
