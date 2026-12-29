// The page's mirror of a session against the session itself.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Host } from '../../src/link/host.js';
import { Mirror } from '../../src/link/mirror.js';
import { QuickFight } from '../../src/modes/quick.js';
import { explode } from '../../src/sim/blasts.js';
import { idle } from '../../src/sim/people.js';

/** A host whose answers are copied, as a thread's are. */
function link() {
  let heard;
  const host = new Host((answer, handed = []) => { heard = structuredClone(answer, { transfer: handed }); });
  host.practice = null;
  const ask = (what, more = {}) => {
    host.hear(structuredClone({ id: 1, ask: what, ...more }));
    if (heard.error) throw new Error(heard.error);
    return heard.out;
  };
  return { host, ask };
}
const go = (ask, m, more = {}) => {
  const { news } = ask('go', { intents: [{ ...idle(), aimX: m.me.x + 5, aimY: m.me.y, ...more.intent }], view: { x: m.me.x, y: m.me.y, hw: 16, hh: 10 }, fallback: { hw: 16, hh: 10 }, watched: !!more.watched });
  for (const n of news) if (n.ground) m.open(n); else m.take(n);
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

test('the page keeps step with a fight: people, things, doors and matter', () => {
  for (const [theme, seed] of [['home', 2], ['office', 1], ['warehouse', 2]]) {
    const { host, ask } = link(), m = new Mirror(ask('begin', { kind: 'quick', options: { seed, theme } }));
    alike(m, host.session.world, `${theme}, before a step`);
    for (let k = 1; k <= 1500 && !m.over; k++) {
      if (k === 300) explode(host.session.world, { x: m.me.x + 6, y: m.me.y, z: 0.3, charge: 0.5, fragments: 200 });
      go(ask, m, { watched: true });
      if (k % 150 === 0 || k === 310) alike(m, host.session.world, `${theme}, step ${k}`);
    }
    assert.deepEqual(m.lines(), host.session.lines());
  }
});

test('what the keys say is done step for step as it would be without the link', () => {
  const { host, ask } = link(), options = { seed: 2, theme: 'home' }, m = new Mirror(ask('begin', { kind: 'quick', options }));
  const plain = new QuickFight(options);
  for (let k = 0; k < 240; k++) {
    const intent = { walkX: k < 90 ? 0 : 1, walkY: k < 90 ? 1 : 0, pace: k % 60 < 30 ? 'walk' : 'run', trigger: k % 40 === 20, act: k === 150 ? { do: 'reload' } : null };
    plain.me.intent = { ...idle(), aimX: m.me.x + 5, aimY: m.me.y, ...intent };
    plain.world.view = { x: m.me.x, y: m.me.y, hw: 16, hh: 10 };
    plain.world.fallback = { hw: 16, hh: 10 };
    go(ask, m, { intent });
    plain.step();
    assert.equal(m.me.x, plain.me.x, `step ${k}`);
  }
  assert.equal(host.session.world.digest(), plain.world.digest());
  assert.ok(m.world.shots > 0);
  assert.ok(m.me.held, 'the gun is held after it is fired');
  alike(m, host.session.world, 'after playing');
});

test('things are moved, split and refused by number', () => {
  const { host, ask } = link(), m = new Mirror(ask('begin', { kind: 'quick', options: { seed: 3, theme: 'home' } }));
  const w = host.session.world, loose = m.world.items.ownedBy(m.me).find((i) => i.place.at === 'grid');
  go(ask, m, { intent: { act: { do: 'move', item: loose.id, to: { at: 'floor' }, quick: true } } });
  for (let k = 0; k < 40; k++) go(ask, m);
  assert.equal(loose.place.at, 'floor');
  assert.equal(w.items.get(loose.id).place.at, 'floor');
  const bag = m.me.worn.pack ?? m.me.worn.rig;
  go(ask, m, { intent: { act: { do: 'move', item: loose.id, to: { at: 'on', item: bag.id }, quick: true } } });
  for (let k = 0; k < 40; k++) go(ask, m);
  assert.equal(loose.place.in, bag);
  const gun = m.me.hands;
  assert.equal(ask('kit', { what: 'split', item: gun.id }).why, 'nothing to split');
  assert.equal(ask('kit', { what: 'unload', item: gun.mag?.id ?? gun.id }).why, '');
  // A thing that is no more is not moved, and nothing breaks.
  go(ask, m, { intent: { act: { do: 'move', item: 999999, to: { at: 'floor' } } } });
  alike(m, w, 'after moving things');
});

test('a journey is begun, kept, opened and climbed through the link', () => {
  const { host, ask } = link();
  let practice = 1, m;
  for (let seed = 1; ; seed++) {
    m = new Mirror(ask('begin', { kind: 'days', options: { seed, practice } }));
    const n = host.session.road.days.findIndex((d) => d.building);
    if (n < 0) continue;
    practice = n + 1;
    m = new Mirror(ask('begin', { kind: 'days', options: { seed, practice } }));
    break;
  }
  assert.equal(m.begun, false);
  assert.ok(m.card().place);
  for (const n of ask('beginDay').news) m.take(n);
  assert.equal(m.begun, true);
  go(ask, m);
  const { data } = ask('keep');
  // Dead since the page last heard: there is nothing to keep over a good save.
  host.session.over = 'dead';
  assert.throws(() => ask('keep'), /over/);
  const again = new Mirror(ask('open', { data }));
  alike(again, host.session.world, 'opened again');
  const s = host.session, was = again.world;
  s.me.x = s.g.on.x;
  s.me.y = s.g.on.y;
  go(ask, again, { intent: { act: { do: 'interact' } } });
  assert.notEqual(again.world, was);
  assert.equal(again.floor, 1);
  alike(again, host.session.world, 'a storey up');
});
