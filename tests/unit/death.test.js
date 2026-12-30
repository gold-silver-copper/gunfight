import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LastFight } from '../../src/link/death.js';
import { Host } from '../../src/link/host.js';
import { hurt, vitals } from '../../src/sim/health.js';
import { DT, World } from '../../src/sim/world.js';

function ground() {
  const world = new World({ w: 30, h: 30, seed: 4 });
  world.ready();
  world.add({ team: 'player', x: 15, y: 15, player: true });
  return world;
}

test('only the last six seconds survive a long fight, without changing the world', () => {
  const world = ground(), fight = new LastFight();
  for (let i = 0; i < 40; i++) {
    const p = world.add({ team: 'hostile', x: i % 20, y: 5 });
    p.mind = { order: { do: 'pin' } };
    if (i % 4 === 0) world.squads.push({ id: i, of: [] });
    world.squads.at(-1).of.push(p.id);
  }
  const start = performance.now();
  for (let i = 0; i < 18000; i++) {
    world.steps++;
    world.player.x = i / 1000;
    assert.equal(fight.record(world), undefined);
  }
  console.log(`Recording 40 enemies: ${(performance.now() - start) / world.steps} ms per step`);
  assert.equal(fight.steps.length, 360);
  hurt(world, world.player, { damage: 1000, cause: 'burning fuel' });
  const before = world.digest(), replay = fight.record(world);
  assert.equal(world.digest(), before);
  assert.equal(replay.end, 359);
  assert.ok(replay.tracks[0].path.every((p) => p.x >= 17.64));
  assert.match(replay.sentence, /burning fuel/);
});

test('the host tells nothing of the replay until death, then tells it just once', () => {
  const host = new Host();
  host.begin({ kind: 'quick', options: { seed: 2, theme: 'home' } });
  const { world, me } = host.session;
  const step = () => host.go({ intents: [null], view: { x: me.x, y: me.y, hw: 16, hh: 10 } }).news[0];
  assert.doesNotMatch(JSON.stringify(step()), /"(replay|order|squads|tracks)":/);
  hurt(world, me, { damage: 1000, by: me.id, cause: 'Fragmentation grenade' });
  const { replay } = step().said.facts;
  assert.equal(replay.sentence, 'Your own grenade killed you.');
  assert.equal(replay.killer, null);
  assert.equal(step().said.facts.replay, undefined);
});

test('a shot from the front and a flanker behind must belong to the same squad', () => {
  for (const together of [true, false]) {
    const world = ground(), fight = new LastFight(), me = world.player;
    const front = world.add({ team: 'hostile', x: 25, y: 15 });
    const back = world.add({ team: 'hostile', x: 4, y: 15 });
    front.mind = { order: { do: 'pin' } };
    back.mind = { order: { do: 'flank' } };
    world.squads = together ? [{ id: 1, of: [front.id, back.id] }] : [{ id: 1, of: [front.id] }, { id: 2, of: [back.id] }];
    world.emit({ kind: 'shot', by: front.id, x: 25, y: 15, dx: -1, dy: 0 });
    world.emit({ kind: 'flew', x: 25, y: 15, tx: 20, ty: 15 });
    fight.record(world);
    world.steps++;
    world.events = [{ kind: 'flew', x: 20, y: 15, tx: 15, ty: 15 }];
    back.mind.order.do = 'assault';
    hurt(world, me, { damage: 1000, by: back.id });
    const replay = fight.record(world);
    assert.equal(replay.killer, back.id);
    assert.equal(replay.tracks.length, 3);
    assert.equal(replay.lines.length, 2);
    assert.match(replay.sentence, together ? /front.*flanker.*behind/ : /11 metres away, behind/);
  }
});

test('bleeding out alone is not another shot from the last person to hit you', () => {
  const world = ground(), me = world.player;
  hurt(world, me, { damage: 12, by: 88 });
  me.hp = 0.001;
  world.time = 30;
  vitals(world, me, DT);
  const replay = new LastFight().record(world);
  assert.equal(replay.sentence, 'You bled to death.');
  assert.equal(replay.killer, null);
  assert.equal(replay.tracks.length, 1);
});
