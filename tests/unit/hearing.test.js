import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Rng } from '../../src/core/rng.js';
import { addHostile } from '../../src/map/ground.js';
import { hear, hears } from '../../src/sim/hearing.js';
import { MAT } from '../../src/sim/materials.js';
import { muster } from '../../src/sim/squads.js';
import { World } from '../../src/sim/world.js';

const field = (build = () => {}) => {
  const w = new World({ w: 60, h: 40, seed: 5 });
  build(w);
  w.ready();
  return { w, rng: new Rng(3) };
};

test('the same sound at the same place is heard, or not, alike by the player and by another person', () => {
  const cases = [
    { name: 'near, open air', db: 50, d: 6, want: true },
    { name: 'between 30 and 32 dB', db: 50, d: 9, want: true },
    { name: 'too far in still air', db: 50, d: 12, want: false },
    { name: 'through drywall', db: 80, d: 10, wall: ['drywall', 0.1], want: true },
    { name: 'stopped by concrete', db: 80, d: 10, wall: ['concrete', 0.2], want: false },
    { name: 'loud through concrete', db: 120, d: 10, wall: ['concrete', 0.2], want: true },
    { name: 'covered by outdoor rain', db: 50, d: 6, rain: 1, want: false },
    { name: 'heard indoors over rain', db: 50, d: 6, rain: 1, indoors: true, want: true },
    { name: 'clear ears at 10 m', db: 65, d: 10, deaf: 0, want: true },
    { name: 'ringing ears at 10 m', db: 65, d: 10, deaf: 0.6, want: false },
  ];
  for (const row of cases) {
    const { w, rng } = field((q) => {
      if (row.wall) q.vox.box(15, 0, 0, 15 + row.wall[1], 40, 2.7, MAT[row.wall[0]]);
    });
    w.sky.rain = row.rain ?? 0;
    w.roof.fill(row.indoors ? 1 : 0);
    const me = w.add({ team: 'player', x: 10, y: 20, player: true });
    const other = addHostile(w, rng, { x: 10, y: 20, kind: 'rifleman' });
    const maker = w.add({ team: 'others', x: 10 + row.d, y: 20 });
    me.deaf = other.deaf = row.deaf ?? 0;
    const e = { kind: 'step', x: maker.x, y: maker.y, z: 1, by: maker.id, db: row.db };
    const a = hears(w, me, e), b = hears(w, other, e);
    assert.equal(Boolean(a), row.want, `${row.name}: player`);
    assert.equal(Boolean(b), row.want, `${row.name}: other`);
    if (row.want) {
      assert.equal(a.level, b.level, `${row.name}: level`);
      assert.equal(a.loss, b.loss, `${row.name}: loss`);
      assert.equal(a.d, b.d, `${row.name}: d`);
      assert.equal(a.own, b.own, `${row.name}: own`);
    }
    w.events = [e];
    hear(w);
    assert.equal(w.sounds.some((s) => s.e === e), row.want, `${row.name}: world.sounds`);
    assert.equal(other.mind.foe !== null, row.want, `${row.name}: bot heard`);
  }

  // Beyond the two loudest chips: a third audible break reaches both player and bot.
  const { w, rng } = field((q) => q.vox.box(22, 0, 0, 22.4, 40, 2.7, MAT.concrete));
  const me = w.add({ team: 'player', x: 10, y: 20, player: true });
  const other = addHostile(w, rng, { x: 10, y: 20, kind: 'rifleman' });
  const myShot = { kind: 'shot', x: me.x, y: me.y, z: 1.4, by: me.id, db: 165 };
  const theirShot = { kind: 'shot', x: other.x, y: other.y, z: 1.4, by: other.id, db: 165 };
  assert.deepEqual({ ...hears(w, me, myShot), e: null }, { ...hears(w, other, theirShot), e: null });
  const faint = { kind: 'broke', x: 20, y: 20, z: 1, m: MAT.wood, count: 10 };
  w.events = [
    { kind: 'broke', x: 30, y: 18, z: 1, m: MAT.glass, count: 500 },
    { kind: 'broke', x: 30, y: 22, z: 1, m: MAT.glass, count: 400 },
    faint,
  ];
  hear(w);
  assert.ok(w.sounds.some((s) => s.e === faint), 'player missed third chip');
  assert.ok(other.mind.foe !== null, 'bot missed third chip');
});

test('a sound never yields an id', () => {
  const { w, rng } = field();
  const me = w.add({ team: 'player', x: 10, y: 20, player: true });
  const friend = addHostile(w, rng, { x: 20, y: 20, kind: 'rifleman' });
  const p = addHostile(w, rng, { x: 26, y: 20, kind: 'rifleman' });
  const events = [
    { kind: 'shot', x: me.x, y: me.y, z: 1.4, by: me.id, db: 155 },
    { kind: 'step', x: 22, y: 20, z: 0, by: me.id, db: 55 },
    { kind: 'clink', x: 20, y: 22, z: 0.2, by: me.id, db: 62 },
    { kind: 'door', x: 20, y: 20, z: 1, by: me.id, db: 64 },
    { kind: 'handled', x: 22, y: 20, z: 1.2, by: me.id, what: 'bolt' },
    { kind: 'kick', x: 18, y: 20, z: 1, by: me.id, db: 100 },
    { kind: 'blast', x: 15, y: 20, z: 0.3, by: me.id, db: 185 },
    { kind: 'broke', x: 18, y: 20, z: 1, m: MAT.wood, count: 12 },
    { kind: 'shout', what: 'spotted', words: 'Contact!', x: friend.x, y: friend.y, z: 1.6, by: friend.id, db: 88, toward: Math.PI, team: friend.team, voice: 0 },
  ];
  for (const e of events) {
    p.mind.foe = null;
    p.mind.alertUntil = -1;
    w.events = [e];
    hear(w);
    assert.ok(p.mind.foe !== null, `${e.kind}: unheard`);
    assert.equal(p.mind.foe.id, null, `${e.kind}: yielded id ${p.mind.foe.id}`);
  }
});

test('squads do not hunt their own shots', () => {
  const { w, rng } = field((q) => q.vox.box(24, 0, 0, 24.2, 40, 2.7, MAT.drywall));
  w.sky.fog = 1;
  const me = w.add({ team: 'player', x: 55, y: 35, player: true });
  const shooter = addHostile(w, rng, { x: 18, y: 20, kind: 'rifleman', posture: 'guard' });
  const mates = [16, 20, 24].map((y) => addHostile(w, rng, { x: 30, y, kind: 'rifleman', posture: 'guard' }));
  muster(w, [shooter, ...mates]);
  const otherSquad = [16, 20, 24].map((y) => addHostile(w, rng, { x: 38, y, kind: 'rifleman', posture: 'guard' }));
  muster(w, otherSquad);
  for (let k = 0; k < 180; k++) {
    w.step();
    if (k % 30 === 0) {
      w.events = [
        { kind: 'shot', x: shooter.x, y: shooter.y, z: 1.4, by: shooter.id, db: 165 },
        { kind: 'step', x: shooter.x, y: shooter.y, z: 0, by: shooter.id, db: 60 },
        { kind: 'handled', x: shooter.x, y: shooter.y, z: 1.2, by: shooter.id, what: 'bolt' },
      ];
      hear(w);
    }
  }
  for (const p of [shooter, ...mates, ...otherSquad]) assert.equal(p.mind.foe, null, 'chased own band');
  for (const q of w.squads) assert.equal(q.news, null, 'squad logged own band as news');

  // The same shot from another band is heard, without naming who fired.
  w.events = [{ kind: 'shot', x: shooter.x, y: shooter.y, z: 1.4, by: me.id, db: 165 }];
  hear(w);
  assert.ok(mates.every((p) => p.mind.foe !== null && p.mind.foe.id === null));
});
