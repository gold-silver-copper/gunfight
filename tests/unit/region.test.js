import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { test } from 'node:test';
import { serialize } from 'node:v8';
import { Mirror } from '../../src/link/mirror.js';
import { Teller } from '../../src/link/tell.js';
import { begin } from '../../src/sim/weapon.js';
import { after, STORES } from '../../src/sim/body.js';
import { Region, rest } from '../../src/region/clock.js';
import { committed, keepRegion, openRegion } from '../../src/region/keep.js';
import { Roam } from '../../src/region/play.js';
import { leave } from '../../src/region/road.js';
import { bands, holder, sleep, wake } from '../../src/region/district.js';
import { open, shut } from '../../src/region/matter.js';
import { LIMIT, settle } from '../../src/region/settle.js';
import { CRACK, Voxels } from '../../src/sim/voxels.js';
import { explode } from '../../src/sim/blasts.js';
import { rouse } from '../../src/sim/squads.js';
import { pack, unpack } from '../../src/sim/save.js';
import { die } from '../../src/sim/health.js';
import { combine, dropAt, wear } from '../../src/sim/items.js';
import { MAT } from '../../src/sim/materials.js';

const district = (n) => ({ n, seed: 30 + n, people: Array.from({ length: 60 }, (_, k) => ({ id: 10000 + 100 * n + k, team: 'others', state: 'up' })) });
const census = (d) => [holder(d), ...d.people.map((p) => [p.id, p.team, p.state])];

test('a district wakes as it slept, with the dead, their things and a breach', (t) => {
  const d = district(0), w = wake(d, 0);
  const [p, q] = w.people;
  q.mind.grudges = new Set([p.id]);
  q.name = 'Hazel';
  q.task = { kind: 'radio', t: 0.5, time: 2 };
  q.lean = 1;
  q.mind.foe = { id: p.id, at: 0 };
  die(w, p);
  const bag = w.items.make('pack.small');
  dropAt(w, bag, 2, 3);
  w.vox.box(3, 2, 0, 3.2, 5, 2, MAT.concrete);
  w.vox.box(3, 3, 0.5, 3.2, 4, 1.5, 0);
  const before = census(d), digest = w.digest(), start = performance.now();
  sleep(d, w);
  const slept = performance.now(), size = serialize(d).length, then = performance.now();
  const again = wake(d, 0);
  t.diagnostic(`sleep ${(slept - start).toFixed(1)} ms, wake ${(performance.now() - then).toFixed(1)} ms, packed ${size} bytes`);
  assert.equal(again.digest(), digest);
  sleep(d, again);
  const later = wake(d, 3600);
  assert.equal(later.time, 3600);
  assert.deepEqual(census(d), before);
  assert.deepEqual(later.person(q.id).mind.grudges, q.mind.grudges);
  assert.equal(later.person(q.id).task, null);
  assert.equal(later.person(q.id).lean, 0);
  assert.equal(later.person(q.id).mind.foe, null);
  assert.equal(later.holder, 'others');
  assert.equal(later.person(q.id).name, q.name);
  assert.deepEqual(later.person(q.id).look, q.look);
  assert.deepEqual(later.person(p.id).ragdoll, p.ragdoll);
  assert.deepEqual(later.items.get(bag.id).place, bag.place);
  assert.equal(later.vox.at(3.1, 3.5, 1), 0);
  assert.equal(later.vox.at(3.1, 3.5, 1.8), MAT.concrete);
});

const week = 7 * 24 * 3600;
const ids = (r) => r.everyone.map((p) => p.id).sort((a, b) => a - b);

test('one week by events is the same in one go as in short visits', () => {
  const a = new Region(44), b = new Region(44);
  a.advance(week);
  for (let t = 1; t < week; t += 13) b.advance(t);
  b.advance(week);
  assert.deepEqual(a, b);
  assert.ok(a.everyone.some((p) => p.state === 'dead'));
  assert.ok(a.places.every((d) => d.stores >= 0 && d.stores <= d.fields * 86400));
});

test('the living and dead, on roads and in districts, account for everyone', () => {
  for (let seed = 0; seed < 50; seed++) {
    const r = new Region(seed), before = ids(r);
    for (const at of [120, 360, 3600, week]) {
      r.advance(at);
      assert.deepEqual(ids(r), before.concat(r.outsiders.map((o) => o.id)));
      assert.ok(r.places.every((d) => d.people.filter((p) => p.state !== 'dead').length <= 68));
    }
  }
});

test('a packed traveller keeps every nested item and every grudge across grounds', () => {
  const r = new Region(51), a = r.places.find((d) => d.people.length === 50), b = r.places[a.roads[0].to];
  const from = wake(a, 0), to = wake(b, 0);
  const items = (...worlds) => worlds.flatMap((w) => [...w.items.list.keys()]).sort((x, y) => x - y);
  const p = from.people.find((q) => q.hands?.mag);
  for (const [slot, def, contents] of [['carrier', 'carrier.heavy', 'plate.ceramic'], ['pack', 'pack.small', 'med.bandage']]) {
    if (p.worn[slot]) dropAt(from, p.worn[slot], p.x, p.y);
    const outer = from.items.make(def);
    assert.ok(wear(p, outer).ok);
    assert.ok(combine(from, p, from.items.make(contents), outer).ok);
  }
  const before = items(from, to);
  assert.equal(new Set(before).size, before.length);
  const kit = from.items.ownedBy(p).map((i) => i.id);
  p.mind.grudges = new Set([to.people[0].id]);
  sleep(a, from);
  sleep(b, to);
  b.people.push(leave(a, a.people.find((q) => q.id === p.id)));
  const w = wake(b, 120), met = w.person(p.id);
  assert.deepEqual(items(a.kept, w), before);
  assert.deepEqual(w.items.ownedBy(met).map((i) => i.id), kit);
  assert.equal(met.hands.mag.place.in, met.hands);
  assert.equal(met.hands.mag.id, p.hands.mag.id);
  assert.deepEqual(met.mind.grudges, p.mind.grudges);
  assert.equal(wake(a, 120).person(p.id), null);
});

test('same seed and walks, same people and ground, including what was left behind', () => {
  const loop = () => {
    const s = new Roam({ seed: 22 }), me = s.me, before = ids(s.region);
    const kit = s.world.items.ownedBy(me).map((i) => i.id);
    const bag = s.world.items.make('pack.small');
    dropAt(s.world, bag, 2, 3);
    let time = 0;
    const home = s.here.n, first = s.here.roads[0].to;
    const second = s.here.roads.find((q) => s.region.places[first].roads.some((r) => r.to === q.to)).to;
    for (const n of [first, second, home]) {
      const road = s.g.gates.find((q) => q.to === n);
      time += road.seconds;
      s.walk(road);
      assert.equal(s.me, me);
      assert.equal(s.world.time, time);
      assert.deepEqual(s.world.sky, s.region.sky.read(time));
      assert.deepEqual(ids(s.region), before);
      assert.deepEqual(s.world.items.ownedBy(me).map((i) => i.id), kit);
    }
    assert.ok(s.region.places[3].at > 0);
    assert.deepEqual(s.world.items.get(bag.id).place, bag.place);
    return [s.world.digest(), ...s.region.places.map(census)];
  };
  assert.deepEqual(loop(), loop());
});

test('the next life is someone already here, with the last body still on the ground', () => {
  const s = new Roam({ seed: 8 }), old = s.me, before = ids(s.region), next = s.here.people[1];
  s.here.people[0].wounds.push({ open: true, rate: 0.1, part: 'torso' });
  next.mind.grudges = new Set([old.id]);
  s.world.sky = s.region.sky.read((24 - s.region.sky.hour) * 3600);
  die(s.world, old);
  s.step();
  assert.equal(s.over, 'dead');
  s.another();
  assert.equal(s.me, next);
  const was = next.torch;
  begin(s.world, next, { do: 'torch' });
  assert.notEqual(next.torch, was);
  assert.equal(s.me.team, 'others');
  assert.deepEqual(s.me.grudges, new Set([old.id]));
  assert.equal(s.world.person(old.id), old);
  assert.equal(old.state, 'dead');
  assert.deepEqual(ids(s.region), before);
});

/** Compare content, not slot allocation. A change of sign changes the rules for a blast. */
function sameMatter(a, b) {
  assert.equal(a.index.length, b.index.length);
  for (let n = 0; n < a.index.length; n++) {
    const i = a.index[n], j = b.index[n];
    if (i <= 0 || j <= 0) {
      if (i !== j) assert.fail(`brick ${n}: ${i} to ${j}`);
    } else for (let k = 0; k < 512; k++) {
      if (a.store[i * 512 + k] !== b.store[j * 512 + k]) assert.fail(`brick ${n}, cell ${k}`);
    }
  }
}

test('an empty index, uniform bricks, cracks, repeated patterns and freed slots', () => {
  const v = new Voxels(2, 2, MAT.earth);
  v.index.fill(0);
  sameMatter(v, open(shut(v)));
  v.set(0, 0, 0, MAT.wood);
  v.set(8, 0, 0, CRACK | MAT.wood);
  v.set(16, 0, 0, CRACK | MAT.wood);
  v.fill(0, 0, 0, 8, 8, 8, MAT.concrete);
  assert.ok(v.free.length);
  const back = open(shut(v));
  sameMatter(v, back);
  assert.notEqual(back.index[1], back.index[2]);
});

function measure(t, d, w, label) {
  const raw = pack(w), bytes = serialize(raw).length;
  const parts = [raw.vox.store.byteLength, raw.vox.index.byteLength, raw.ground.byteLength + raw.roof.byteLength, serialize(raw.doors).length];
  t.diagnostic(`${label} raw bytes ${bytes}: store, index, ground+roof, doors, rest: ${parts.join(', ')}, ${bytes - parts.reduce((a, b) => a + b)}`);
  const start = performance.now();
  const digest = unpack(raw).digest();
  const plain = performance.now() - start;
  const before = performance.now();
  sleep(d, w);
  const slept = performance.now() - before, size = serialize(d).length;
  const { vox, ground, roof } = d.kept, then = performance.now();
  const back = wake(d, w.time);
  t.diagnostic(`${label}: ${w.people.length} people, ${w.vox.edits} edits, sleep ${slept.toFixed(1)} ms, wake ${(performance.now() - then).toFixed(1)} ms (raw ${plain.toFixed(1)}), packed ${size} bytes (patterns ${vox.store.byteLength}, index ${vox.index.byteLength}, surfaces ${ground.byteLength + roof.byteLength})`);
  assert.ok(size <= 12000000, `sleeping district takes ${size} bytes`);
  assert.equal(back.digest(), digest);
  assert.deepEqual(back.ground, w.ground);
  assert.deepEqual(back.roof, w.roof);
  sameMatter(w.vox, back.vox);
  return back;
}

test('a full district before fighting and after the walls fall', (t) => {
  const d = district(0), w = measure(t, d, wake(d, 0), 'untouched');
  for (const r of w.rooms) {
    const at = r.open.find((q) => q.inside) ?? r.open[0];
    explode(w, { x: at.x, y: at.y, z: 1, charge: 2, fragments: 800 });
  }
  const step = w.steps;
  settle(w);
  assert.ok(w.steps - step < LIMIT);
  assert.equal(w.pieces.length + w.falling.length + w.waves.length, 0);
  measure(t, d, w, 'breached');
});

test('a full district keeps a party waiting, then admits the same people', () => {
  const r = new Region(8), before = ids(r);
  const a = r.places.find((d) => d.people.length === 50), b = r.places.find((d) => d.people.length === 42);
  r.queue = [];
  a.people.push(...b.people.splice(0, 18));
  for (const p of a.people) p.team = 'yellow';
  const party = b.people.splice(0, 4);
  r.after(1, 'come', a.n, party);
  r.advance(1);
  assert.equal(a.people.length, 68);
  assert.deepEqual(ids(r), before);
  b.people.push(...a.people.splice(0, 4));
  r.advance(121);
  assert.ok(party.every((p) => a.people.includes(p)));
  assert.deepEqual(ids(r), before);
});

test('what someone returning to Ford finds after an hour and a day', (t) => {
  const live = (p) => p.state !== 'dead';
  for (const seed of [8, 22, 51, 90]) {
    const r = new Region(seed), d = r.places[0], start = ids(r);
    let visits = 0;
    for (const hours of [0, 1, 24]) {
      const until = hours * 3600;
      while (r.queue[0]?.at <= until) {
        const at = r.queue[0].at;
        const due = r.queue.filter((e) => e.at === at && e.n === d.n && e.party.length);
        r.advance(at);
        visits += due.filter((e) => e.party.some((p) => d.people.includes(p))).length;
      }
      r.advance(until);
      const living = d.people.filter(live).length, dead = d.people.length - living;
      t.diagnostic(`Ford seed ${seed} at ${hours}h: ${bands[holder(d)] ?? 'unheld'}, living ${living}, dead ${dead}, band visits ${visits}; region living ${r.everyone.filter(live).length}, on roads ${r.queue.flatMap((e) => e.party).length}`);
      assert.deepEqual(ids(r), start.concat(r.outsiders.map((o) => o.id)));
    }
  }
});

test('four weeks of bands crossing the region', (t) => {
  const observations = [1, 24, 168, 672].map((hours) => ({ hours, living: 0, dead: 0, outside: 0, lost: 0, holders: { red: 0, white: 0, yellow: 0, unheld: 0 } }));
  for (let seed = 0; seed < 20; seed++) {
    const r = new Region(seed), held = r.places.map(holder), counts = [];
    let traffic = 0, changes = 0, dead = 0;
    for (const obs of observations) {
      const until = obs.hours * 3600;
      while (r.time < until) {
        const at = Math.min(until, r.queue[0].at);
        traffic += (at - r.time) * r.queue.filter((e) => e.party.length).length;
        const touched = new Set(r.queue.filter((e) => e.at === at && e.n !== undefined).map((e) => e.n));
        r.advance(at);
        for (const n of touched) {
          const now = holder(r.places[n]);
          if (now && now !== held[n]) {
            changes++;
            held[n] = now;
          }
        }
      }
      const up = r.everyone.filter((p) => p.state !== 'dead').length;
      counts.push(up);
      dead = r.everyone.length - up;
      obs.living += up;
      obs.dead += dead;
      obs.outside += r.outsiders.length;
      const teams = r.places.map(holder);
      for (const team of teams) obs.holders[bands[team]?.split('.')[1] ?? 'unheld']++;
      if (!up || new Set(teams.filter(Boolean)).size <= 1) obs.lost++;
    }
    t.diagnostic(`seed ${seed}: alive 1h/1d/1w/4w ${counts.join('/')}, deaths/day ${(dead / 28).toFixed(2)}, arrivals/day ${(r.outsiders.length / 28).toFixed(2)}, changes/week ${(changes / 4).toFixed(2)}, parties on roads ${(traffic / r.time).toFixed(2)}`);
  }
  for (const { hours, living, dead, outside, lost, holders } of observations) {
    t.diagnostic(`${hours}h, 20 regions: living ${living}, dead ${dead}, newcomers ${outside}, holders ${JSON.stringify(holders)}, empty or one band ${lost}`);
    if (hours === 168) assert.ok(lost <= 3);
  }
});

test('an awake march orders a walk, and only those who reach the gate go', () => {
  const s = new Roam({ seed: 77 }), r = s.region, d = s.here, w = s.world;
  const before = ids(r);
  assert.equal(w.holder, 'others');
  r.march(d, w);
  const { ids: ordered, road } = d.moving;
  const first = w.person(ordered[0]), [x, y] = first.mind.goal;
  assert.ok(s.g.gates.some((q) => q.to === road.to && q.x === x && q.y === y));
  assert.ok(!ordered.includes(s.me.id));
  Object.assign(first, { x, y });
  r.advance(1, d, w);
  assert.equal(w.person(first.id), null);
  assert.ok(r.queue.some((e) => e.party.includes(first)));
  assert.deepEqual(ids(r), before);
});

test('the sign warns of fatal bleeding before leaving', () => {
  const s = new Roam({ seed: 8 });
  assert.doesNotMatch(s.prompt(), /BLEED OUT/);
  s.me.wounds.push({ open: true, rate: 1, part: 'torso' });
  assert.match(s.prompt(), /BLEED OUT/);
  s.walk(s.at());
  assert.equal(s.me.state, 'dead');
});

test('the orders of a captured post go only to its new band', () => {
  const w = { squads: ['hostile', 'yellow'].map((team) => ({ of: [team], reach: 10 })), time: 0, person: (team) => ({ team }), holder: 'yellow' };
  rouse(w, { x: 2, y: 3 });
  assert.equal(w.squads[0].reach, 10);
  assert.equal(w.squads[1].reach, Infinity);
  delete w.holder;
  rouse(w, { x: 2, y: 3 });
  assert.equal(w.squads[0].reach, Infinity);
});

test('a small friendly party brings stores and news home without changing either garrison', () => {
  const r = new Region(14), a = r.places.find((d) => d.people.length === 5), road = a.roads[0], b = r.places[road.to];
  r.queue = [];
  a.stores = 0;
  const team = holder(b);
  for (const p of a.people) p.team = team;
  const before = ids(r), party = a.people.slice(0, 2);
  r.send(a, road, party);
  r.advance(road.seconds);
  assert.equal(road.report.team, team);
  assert.equal(road.report.up, b.people.length);
  assert.equal(a.people.length, 3);
  r.advance(road.seconds * 2);
  assert.equal(a.people.length, 5);
  assert.ok(a.stores >= 7200);
  assert.deepEqual(ids(r), before);
});

test('the first deals of bands and strengths over a thousand seeds', (t) => {
  const counts = new Region(0).places.map(({ name }) => ({ name, teams: { hostile: 0, others: 0, yellow: 0 }, sizes: { 5: 0, 22: 0, 28: 0, 34: 0, 42: 0, 50: 0 } }));
  for (let seed = 0; seed < 1000; seed++) {
    for (const d of new Region(seed).places) {
      counts[d.n].teams[holder(d)]++;
      counts[d.n].sizes[d.people.length]++;
    }
  }
  for (const row of counts) t.diagnostic(`first deals ${JSON.stringify(row)}`);
  for (const { name, teams, sizes } of counts) {
    for (const bins of [teams, sizes]) {
      const p = 1 / Object.keys(bins).length;
      for (const [key, n] of Object.entries(bins)) assert.ok(Math.abs(n - 1000 * p) < 4 * Math.sqrt(1000 * p * (1 - p)), `${name} ${key}: ${n}`);
    }
  }
});

test('the same sun moves while standing still and a front takes half an hour', () => {
  const hours = Array.from({ length: 512 }, (_, seed) => new Region(seed).sky.hour);
  assert.equal(new Set(hours).size, 24);
  const s = new Roam({ seed: hours.indexOf(8) }), r = s.region, w = s.world, teller = new Teller(w);
  const news = () => ({ said: { facts: {} }, news: teller.tell() });
  const page = new Mirror({ ground: teller.ground(), news: news() });
  const morning = w.sky;
  assert.ok(morning.daylight > 0.2);
  r.advance(4, s.here, w);
  assert.equal(news().news.sky, null);
  r.advance(5, s.here, w);
  page.take(news());
  assert.ok(w.sky.daylight > morning.daylight);
  assert.deepEqual(page.world.sky, w.sky);
  assert.equal(news().news.sky, null);
  r.queue = r.queue.filter((e) => e.what === 'weather');
  const at = r.queue[0].at;
  r.advance(at, s.here, w);
  const { sky } = r;
  assert.notEqual(sky.from, sky.to);
  assert.equal(sky.read(at).name, sky.from.name);
  assert.equal(sky.read(at + 1800).name, sky.to.name);
  assert.equal(sky.read(14 * 3600).daylight, 0.05);
  assert.equal(sky.read(24 * 3600).angle, morning.angle);
});

test('rest on the road uses the same body stores and bleeding hurts', () => {
  const p = { state: 'up', hp: 90, suppressed: 1, tired: 0.8, shock: 0.3, stamina: 0.2, limbs: { lung: 0.1 }, wounds: [] };
  const expected = after(p, 120);
  rest(p, 120);
  for (const k of STORES) assert.equal(p[k], expected[k]);
  const quiet = after(p, 10);
  p.wounds.push({ open: true, rate: 0.5 });
  rest(p, 10);
  assert.equal(p.hp, 85);
  assert.ok(p.shock > quiet.shock && p.tired > quiet.tired);
});

test('the holder removes old bodies only out of sight and leaves their kit', () => {
  const s = new Roam({ seed: 8 }), r = s.region, d = s.here, w = s.world;
  const p = w.people.find((q) => q !== s.me && q.hands?.mag), gun = p.hands, mag = gun.mag;
  const items = w.items.ownedBy(p).map((i) => i.id);
  const worn = Object.values(p.worn).find(Boolean);
  die(w, p);
  r.queue = [];
  r.after(86400, 'day');
  r.advance(3 * 86400, d, w);
  assert.equal(w.person(p.id), p);
  assert.equal(r.burials.length, 0);
  sleep(d, w);
  r.advance(4 * 86400);
  assert.deepEqual(r.burials, [{ id: p.id, team: p.team, diedAt: 0, state: 'dead', by: 'others', at: 4 * 86400, n: d.n }]);
  const back = wake(d, r.time);
  assert.equal(back.person(p.id), null);
  for (const id of items) assert.ok(back.items.get(id));
  assert.equal(back.items.get(worn.id).place.at, 'floor');
  assert.equal(back.items.get(gun.id).mag, back.items.get(mag.id));
  assert.ok([...back.items.list.values()].every((i) => i.place?.in?.id !== p.id));
});

test('four hours on the map, or until somebody comes for the sleeper', () => {
  const s = new Roam({ seed: 22 }), r = s.region, w = s.world, p = s.me;
  assert.ok(p.held && s.canRest);
  const enemy = w.people[0];
  enemy.mind.grudges = new Set([p.id]);
  enemy.mind.foe = { id: p.id };
  assert.equal(s.canRest, false);
  enemy.mind.foe = { id: null };
  assert.equal(s.canRest, false);
  enemy.mind.foe = null;
  enemy.mind.alertUntil = w.time + 1;
  assert.equal(s.canRest, false);
  enemy.mind.alertUntil = w.time;
  assert.equal(s.canRest, true);
  enemy.mind.grudges.clear();
  const road = s.here.roads[0];
  r.queue = r.queue.filter((e) => e.what === 'weather');
  r.after(3600, 'come', s.here.n, [{ team: 'hostile', id: r.next++, state: 'up', from: road.to }]);
  p.tired = 1;
  p.wounds.push({ open: true, rate: 0.001, part: 'armL' });
  assert.equal(s.waitHere(), 'Rest interrupted');
  assert.equal(w.time, 3600);
  assert.equal(p.hp, 96.4);
  assert.ok(p.tired < 0.4);
  const intruder = w.people.at(-1);
  assert.equal(intruder.team, 'hostile');
  intruder.mind.foe = { id: p.id };
  assert.equal(s.canRest, false);
  die(w, intruder);
  p.wounds[0].open = false;
  assert.equal(s.waitHere(), 'Rested four hours');
  assert.equal(w.time, 5 * 3600);
  assert.ok(p.tired < 0.01);
  assert.deepEqual(w.sky, r.sky.read(w.time));
});

test('only changed grounds are written, and a partial or dead save cannot revive anybody', (t) => {
  const s = new Roam({ seed: 22 });
  s.walk(s.at());
  const start = performance.now(), first = keepRegion(s, 'one'), packed = performance.now();
  assert.equal(first.grounds.length, 2);
  committed(s, first.state);
  const again = keepRegion(s, 'two');
  assert.equal(again.grounds.length, 0);
  t.diagnostic(`two grounds: pack ${(packed - start).toFixed(1)} ms, unchanged ${(performance.now() - packed).toFixed(1)} ms, state ${serialize(again.state).length} bytes`);
  const asleep = s.region.places.find((d) => d.kept);
  const back = openRegion(again.state, first.grounds);
  const old = back.region.places[asleep.n];
  assert.equal(old.kept.people[0], old.people.find((p) => p.id === old.kept.people[0].id));
  assert.deepEqual(back.chart, s.chart);
  assert.equal(back.world.digest(), s.world.digest());
  assert.throws(() => openRegion(again.state, first.grounds.slice(1)), /incomplete/);
  assert.throws(() => openRegion({ ...again.state, format: 0 }, first.grounds), /another version/);
  s.world.vox.box(3, 3, 1, 4, 4, 2, MAT.concrete);
  die(s.world, s.me);
  s.step();
  const dead = keepRegion(s, 'three');
  assert.equal(dead.grounds.length, 1);
  assert.throws(() => openRegion(dead.state, first.grounds), /incomplete/);
  const reopened = openRegion(dead.state, [...dead.grounds, ...first.grounds]);
  assert.equal(reopened.over, 'dead');
  assert.equal(reopened.me.id, s.me.id);
  assert.equal(reopened.me.state, 'dead');
});

// One hour of actual steps in a quiet district. Elsewhere the clock keeps
// playing out events, including the return of the garrison on the next day.
function future(s) {
  const r = s.region, initial = s.world.digest(), samples = [];
  for (let k = 0; k < 216000; k++) {
    if (k % 600 === 0) s.me.intent.walkX = k % 1200 === 0 ? 1 : -1;
    s.step();
    if (k % 3600 === 0) samples.push(s.world.digest());
  }
  return { initial, samples, end: s.world.digest(), time: r.time, dice: r.rng.s, sky: s.world.sky, queue: r.queue.map((e) => [e.at, e.what, e.n, e.party.map((p) => p.id)]), places: r.places.map((d) => d.people.map((p) => [p.id, p.state])) };
}

test('a fresh process opens the region and plays the same next hour', () => {
  const s = new Roam({ seed: 8 }), r = s.region, d = s.here;
  const party = d.people.filter((p) => p !== s.me);
  for (const p of party) leave(d, p, s.world);
  r.after(86400, 'come', d.n, party);
  // No traffic into the quiet district, without changing the other five.
  for (const o of r.places) o.roads = o.roads.filter((road) => road.to !== d.n);
  const input = serialize(keepRegion(s, 'hour'));
  const script = `import { readFileSync } from 'node:fs';
    import { deserialize } from 'node:v8';
    import { openRegion } from '../../src/region/keep.js';
    const { state, grounds } = deserialize(readFileSync(0));
    console.log(JSON.stringify((${future})(openRegion(state, grounds))));`;
  const result = execFileSync(process.execPath, ['--input-type=module', '-e', script], { cwd: new URL('.', import.meta.url), input });
  assert.deepEqual(JSON.parse(result), JSON.parse(JSON.stringify(future(s))));
});
