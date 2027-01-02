// The page's mirror of a session against the session itself.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Host } from '../../src/link/host.js';
import { Mirror } from '../../src/link/mirror.js';
import { Teller } from '../../src/link/tell.js';
import { Rng } from '../../src/core/rng.js';
import { hang } from '../../src/sim/doors.js';
import { dropAt } from '../../src/sim/items.js';
import { World } from '../../src/sim/world.js';
import { QuickFight } from '../../src/modes/quick.js';
import { explode } from '../../src/sim/blasts.js';
import { eyeHeight, idle } from '../../src/sim/people.js';

/** A host whose answers are copied, as a thread's are. */
function link() {
  let heard;
  const host = new Host((answer, handed = []) => { heard = structuredClone(answer, { transfer: handed }); });
  host.practice = null;
  const ask = async (what, more = {}) => {
    await host.hear(structuredClone({ id: 1, ask: what, ...more }));
    if (heard.error) throw new Error(heard.error);
    return heard.out;
  };
  return { host, ask };
}
const go = async (ask, m, more = {}) => {
  const { news } = await ask('go', { intents: [{ ...idle(), aimX: m.me.x + 5, aimY: m.me.y, ...more.intent }], watched: !!more.watched });
  for (const n of news) m.take(n);
};

/** Fails unless what the page can see of a world is what there is. */
function alike(m, w, when) {
  const near = (a, b) => Math.abs(a - b) < 1e-3;
  assert.equal(m.world.steps, w.steps, when);
  assert.deepEqual(m.world.people.map((p) => [p.id, p.x, p.y, p.state, p.vis, p.torch]), w.people.map((p) => [p.id, p.x, p.y, p.state, p.vis, p.torch]), when);
  w.people.forEach((p, n) => p.parts.forEach((c, k) => {
    const q = m.world.people[n].parts[k];
    assert.ok(c.a.every((v, j) => near(v, q.a[j])) && c.b.every((v, j) => near(v, q.b[j])), `${when}: part ${k} of ${p.id}`);
  }));
  const things = (world) => [...world.items.list.values()].sort((a, b) => a.id - b.id).map((i) => {
    const { in: on, ...rest } = i.place ?? {};
    return [i.id, i.def, i.n, i.rounds ?? null, i.chamber ?? null, i.uses ?? null, i.wear ?? null, on?.id ?? null, !!on?.worn, rest, i.mag?.id ?? null, Object.values(i.parts ?? {}).map((q) => q.id).sort()];
  });
  assert.deepEqual(things(m.world), things(w), `${when}: things`);
  const held = (p) => [p.hands?.id ?? null, p.slots.map((i) => i?.id ?? null), Object.entries(p.worn).map(([k, i]) => `${k}${i.id}`).sort(), !!p.held];
  assert.deepEqual(m.world.people.map(held), w.people.map(held), `${when}: hands and clothes`);
  assert.deepEqual(m.world.doors.map((d) => [d.id, d.swing, d.gone, d.version]), w.doors.map((d) => [d.id, d.swing, d.gone, d.version]), when);
  assert.deepEqual(m.world.lamps.map((l) => l.on), w.lamps.map((l) => l.on), when);
  assert.deepEqual(m.world.pieces.map((p) => [p.id, p.x, p.q]), w.pieces.map((p) => [p.id, p.x, p.q]), when);
  assert.deepEqual(m.world.thrown.map((t) => t.item.id), w.thrown.map((t) => t.item.id), when);
  let wrong = 0;
  const a = m.world.vox, b = w.vox;
  for (let k = 0; k < b.index.length; k++) {
    if (b.index[k] <= 0) { if (a.index[k] !== b.index[k]) wrong++; continue; }
    for (let i = 0; i < 512; i++) if (a.store[a.index[k] * 512 + i] !== b.store[b.index[k] * 512 + i]) { wrong++; break; }
  }
  assert.equal(wrong, 0, `${when}: bricks`);
  for (const k of ['fine', 'level', 'way']) assert.deepEqual(m.world.nav[k], w.nav[k], `${when}: walking grid, ${k}`);
}

test('the page keeps step with a fight: people, things, doors and matter', async () => {
  for (const [theme, seed] of [['home', 2], ['office', 1], ['warehouse', 2]]) {
    const { host, ask } = link(), m = new Mirror(await ask('begin', { kind: 'quick', options: { seed, theme } }));
    alike(m, host.session.world, `${theme}, before a step`);
    for (let k = 1; k <= 1500 && !m.over; k++) {
      if (k === 300) explode(host.session.world, { x: m.me.x + 6, y: m.me.y, z: 0.3, charge: 0.5, fragments: 200 });
      await go(ask, m, { watched: true });
      if (k % 150 === 0 || k === 310) alike(m, host.session.world, `${theme}, step ${k}`);
    }
  }
});

test('what the keys say is done step for step as it would be without the link', async () => {
  const { host, ask } = link(), options = { seed: 2, theme: 'home' }, m = new Mirror(await ask('begin', { kind: 'quick', options }));
  const plain = new QuickFight(options);
  for (let k = 0; k < 240; k++) {
    const intent = { walkX: k < 90 ? 0 : 1, walkY: k < 90 ? 1 : 0, pace: k % 60 < 30 ? 'walk' : 'run', trigger: k % 40 === 20, act: k === 150 ? { do: 'reload' } : null };
    plain.me.intent = { ...idle(), aimX: m.me.x + 5, aimY: m.me.y, ...intent };
    await go(ask, m, { intent });
    plain.step();
    assert.equal(m.me.x, plain.me.x, `step ${k}`);
  }
  assert.equal(host.session.world.digest(), plain.world.digest());
  assert.ok(m.world.shots > 0);
  assert.ok(m.me.held, 'the gun is held after it is fired');
  alike(m, host.session.world, 'after playing');
});

test('things are moved, split and refused by number', async () => {
  const { host, ask } = link(), m = new Mirror(await ask('begin', { kind: 'quick', options: { seed: 3, theme: 'home' } }));
  const w = host.session.world, loose = m.world.items.ownedBy(m.me).find((i) => i.place.at === 'grid');
  await go(ask, m, { intent: { act: { do: 'move', item: loose.id, to: { at: 'floor' }, quick: true } } });
  for (let k = 0; k < 40; k++) await go(ask, m);
  assert.equal(loose.place.at, 'floor');
  assert.equal(w.items.get(loose.id).place.at, 'floor');
  const bag = m.me.worn.pack ?? m.me.worn.rig;
  await go(ask, m, { intent: { act: { do: 'move', item: loose.id, to: { at: 'on', item: bag.id }, quick: true } } });
  for (let k = 0; k < 40; k++) await go(ask, m);
  assert.equal(loose.place.in, bag);
  const gun = m.me.hands;
  assert.equal((await ask('kit', { what: 'split', item: gun.id })).why, 'nothing to split');
  assert.equal((await ask('kit', { what: 'unload', item: gun.mag?.id ?? gun.id })).why, '');
  // A thing that is no more is not moved, and nothing breaks.
  await go(ask, m, { intent: { act: { do: 'move', item: 999999, to: { at: 'floor' } } } });
  alike(m, w, 'after moving things');
});


test('one who left and came back is known to the page in full, and can be shot at by a door', async () => {
  const { host, ask } = link(), m = new Mirror(await ask('begin', { kind: 'quick', options: { seed: 2, theme: 'home' } })), { world: w, me } = host.session;
  await go(ask, m);
  const p = w.people.find((q) => q !== me), kit = w.items.ownedBy(p), at = w.people.indexOf(p);
  w.people.splice(at, 1);
  for (const i of kit) w.items.list.delete(i.id);
  for (let k = 0; k < 3; k++) await go(ask, m);
  assert.equal(m.world.person(p.id), null);
  w.people.push(p);
  for (const i of kit) w.items.list.set(i.id, i);
  await go(ask, m);
  alike(m, w, 'back again');
  const q = m.world.person(p.id);
  for (const k of ['x', 'y', 'z', 'face', 'crouch', 'team', 'look']) assert.deepEqual(q[k], p[k], `${k} is ${q[k]}`);
  assert.ok(Number.isFinite(q.z + eyeHeight(q)));
  // And should the page ever ask for what is no number, it goes no further.
  await go(ask, m, { intent: { aimZ: NaN, trigger: true } });
  for (let k = 0; k < 60; k++) await go(ask, m, { intent: { aimZ: NaN, trigger: k % 8 < 4 } });
  assert.ok(w.finite());
  assert.ok(Number.isFinite(me.aimP));
});

test('whatever goes, comes back or changes places, the page knows neither more nor less than there is', () => {
  const w = new World({ w: 40, h: 40, seed: 5 }), rng = new Rng(9);
  w.ready();
  w.add({ team: 'player', x: 5, y: 5, player: true });
  const all = { people: [], doors: [], lamps: [], stains: [], stores: [], fuel: [], items: [] };
  for (let k = 0; k < 8; k++) {
    all.people.push(w.add({ team: 'others', x: 8 + k * 2, y: 20 }));
    all.doors.push(hang(w, { x: 3 + k * 3, y: 30, a: 0, length: 1 }));
    w.addLamp(3 + k * 3, 10);
    w.stain(5 + k, 35, 0.3, 'blood');
    const i = w.items.make('med.bandage'), s = w.items.make('container.crate');
    dropAt(w, i, 10 + k, 12);
    s.place = { at: 'fixture', x: 20, y: 4 + k };
    w.stores.push(s);
    all.items.push(i);
    all.stores.push(s);
    all.fuel.push([`f${k}`, { x: k, y: 1, r: 0.4, gone: false }]);
  }
  all.lamps = [...w.lamps];
  all.stains = [...w.stains];
  const t = new Teller(w), tell = () => structuredClone({ facts: {}, news: t.tell() }), page = new Mirror({ ground: t.ground(), ...tell() });
  const some = (list) => rng.shuffle(list.filter(() => rng.chance(0.6)));
  for (let n = 0; n < 60; n++) {
    w.people = [w.player, ...some(all.people)];
    for (const k of ['doors', 'lamps', 'stains', 'stores']) w[k] = some(all[k]);
    w.fuel = new Map(some(all.fuel));
    w.items.list = new Map([...w.stores, ...some(all.items)].map((i) => [i.id, i]));
    for (const p of w.people) if (rng.chance(0.3)) p.x += rng.range(-1, 1);
    for (const d of w.doors) if (rng.chance(0.3)) d.swing = rng.range(-1, 1);
    for (const l of w.lamps) if (rng.chance(0.3)) l.on = !l.on;
    for (const i of all.items) if (rng.chance(0.2)) i.place = { ...i.place, x: rng.range(5, 30) };
    page.take(tell());
    const q = page.world, by = (list, of) => list.map(of).sort((a, b) => (String(a[0]) < String(b[0]) ? -1 : 1));
    assert.deepEqual(q.people.map((p) => [p.id, p.x, p.y, p.z, p.state, p.team, p.face]), w.people.map((p) => [p.id, p.x, p.y, p.z, p.state, p.team, p.face]), `people, ${n}`);
    for (const [k, of] of [['doors', (d) => [d.id, d.x, d.length, d.swing, d.cells.length]], ['lamps', (l) => [l.id, l.x, l.z, l.on]], ['stains', (m) => [m.seed, m.x, m.kind]], ['stores', (i) => [i.id, i.def, i.place.y]]]) assert.deepEqual(by(q[k], of), by(w[k], of), `${k}, ${n}`);
    assert.deepEqual(by([...q.fuel], ([k, f]) => [k, f.x, f.r, f.gone]), by([...w.fuel], ([k, f]) => [k, f.x, f.r, f.gone]), `fuel, ${n}`);
    assert.deepEqual(by([...q.items.list.values()], (i) => [i.id, i.def, i.place.x]), by([...w.items.list.values()], (i) => [i.id, i.def, i.place.x]), `items, ${n}`);
  }
});
