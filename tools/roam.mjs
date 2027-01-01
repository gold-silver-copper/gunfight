// The open land walked by a mind, through the host and the very hand-over a
// page's thread uses, and every number looked at after every step:
//   node tools/roam.mjs [seeds] [seconds] [light]
// Fails on the first thrown error or number that is none, and says where it
// came from. Then what the steps cost, by stage.

import { apart } from '../src/core/math.js';
import { keepLand, openLand } from '../src/land/keep.js';
import { Walk } from '../src/land/walk.js';
import { Host } from '../src/link/host.js';
import { Mirror } from '../src/link/mirror.js';
import { giveMind } from '../src/sim/bots.js';

const [seeds = '1,2,3', seconds = '240', hour = 'any'] = process.argv.slice(2);
const at = (list, q) => [...list].sort((a, b) => a - b)[Math.floor(q * (list.length - 1))] ?? 0, f = (v) => v.toFixed(1).padStart(6);

/** The first number in something that is none, as the way to it. */
function bad(o, way, seen = new Set(), deep = 0) {
  if (typeof o === 'number') return Number.isNaN(o) ? way : null;
  if (!o || typeof o !== 'object' || seen.has(o) || deep > 7) return null;
  seen.add(o);
  if (ArrayBuffer.isView(o)) return o instanceof Float32Array || o instanceof Float64Array ? (o.some(Number.isNaN) ? way : null) : null;
  for (const [k, v] of o instanceof Map ? o : Object.entries(o)) {
    if (k === 'in' || k === 'a' && o.kind && o.posture) continue;
    const found = bad(v, `${way}.${k}`, seen, deep + 1);
    if (found) return found;
  }
  return null;
}
/** What moves of someone, for asking after every stage. */
const QUICK = ['x', 'y', 'z', 'vx', 'vy', 'face', 'aimP', 'aimX', 'aimY', 'speed', 'crouch', 'shoveX', 'shoveY', 'lean', 'hp', 'load', 'swayT', 'stoop', 'settled', 'ready'];
function quick(w) {
  for (const p of w.people) {
    for (const k of QUICK) if (!Number.isFinite(p[k])) return `person ${p.id} ${p.kind} ${p.state} ${k} = ${p[k]}`;
    for (const k of ['p', 'y', 'vp', 'vy', 'back']) if (!Number.isFinite(p.recoil[k])) return `person ${p.id} recoil.${k}`;
    if (!Number.isFinite(p.rock.x + p.rock.y)) return `person ${p.id} rock`;
    for (const k of ['aimX', 'aimY', 'walkX', 'walkY']) if (!Number.isFinite(p.intent[k])) return `person ${p.id} intent.${k}`;
    if (p.intent.aimZ !== null && !Number.isFinite(p.intent.aimZ)) return `person ${p.id} intent.aimZ = ${p.intent.aimZ}, foe ${JSON.stringify(p.mind?.foe)}`;
  }
  for (const r of w.rounds) if (!Number.isFinite(r.x + r.y + r.z + r.vx + r.vy + r.vz)) return `round of ${r.gun} ${r.ammo} ${JSON.stringify(r)}`;
  for (const d of w.doors) if (!Number.isFinite(d.swing + d.speed) || d.cells.length !== d.w * d.h) return `door ${d.id} swing ${d.swing} speed ${d.speed} cells ${d.cells.length} of ${d.w * d.h}`;
  for (const t of w.thrown) if (!Number.isFinite(t.x + t.y + t.z + t.vx + t.vy + t.vz)) return `thrown ${t.item.def}`;
  return null;
}

let wrong = 0;
for (const seed of seeds.split(',').map(Number)) {
  let heard;
  // What is handed over is gone from this side, as it is from a thread's.
  const host = new Host((a, over = []) => { heard = structuredClone(a, { transfer: [...new Set(over)] }); });
  const ask = async (what, more = {}) => { await host.hear({ id: 1, ask: what, ...more }); if (heard.error) throw new Error(heard.error); return heard.out; };
  const first = structuredClone(host.take(new Walk({ seed })));
  let s = host.session, page = new Mirror(first), said = null, stage = '';
  const steps = [], stages = {}, slow = [], people = [];
  let last = 0, cost = {};
  const spy = () => {
    const w = s.world;
    w.source && (host.keeper.due = Infinity);
    giveMind(w, s.me, 'operator', { posture: 'free' });
    s.me.mind.hurry = true;
    w.probe = (name) => {
      const now = performance.now();
      cost[name] = (cost[name] ?? 0) + now - last;
      said ??= (stage = name, quick(w));
      last = performance.now();
    };
    if (hour !== 'any') s.sky.hour = Number(hour);
  };
  spy();
  // From town to town, by road, each next one not yet been to.
  const been = new Set();
  let line = null, d = 0;
  const way = () => {
    const near = s.life.towns.map((t) => [t, apart(s.land.places[t.n], s.me)]).sort((a, b) => a[1] - b[1])[0][0];
    been.add(near.n);
    const r = near.roads.find((q) => !been.has(q.to)) ?? near.roads[been.size % near.roads.length];
    line = r.line;
    d = 0;
  };
  try {
    for (let k = 1; k <= seconds * 60; k++) {
      const { me } = s, w = s.world;
      // So much that nothing kills in one step, which would end it.
      Object.assign(me, { hp: 1e5, wounds: [], shock: 0, stamina: 1, tired: 0, state: 'up' });
      s.over = null;
      if (k % 30 === 1 && !me.mind.foe) {
        if (!line) way();
        let to = line[Math.min(line.length - 1, d)];
        if (apart(to, me) < 12) { d++; if (d >= line.length) way(); to = line[d]; }
        const l = apart(to, me), t = Math.min(1, 25 / l), g = w.nav.near(me.x + (to.x - me.x) * t, me.y + (to.y - me.y) * t, 12);
        if (g) Object.assign(me.mind, { goal: g, home: g, waitAt: 0, posture: 'free' });
      }
      cost = {};
      last = performance.now();
      const began = last;
      const { news } = await ask('go', { intents: [null] });
      const took = news[0].cost;
      page.take(news[0]);
      said ??= (stage = 'the whole step', bad({ people: w.people, rounds: w.rounds, pieces: w.pieces, doors: w.doors.map(({ cells, ...q }) => q) }, 'world'));
      // What the page knows of everyone is what there is to know.
      if (k % 20 === 0) for (const [n, p] of w.people.entries()) {
        const q = page.world.people[n];
        for (const key of ['x', 'y', 'z', 'face', 'state', 'crouch', 'team', 'vis']) if (q?.[key] !== p[key]) said ??= (stage = 'telling the page', `of ${p.id} the page has ${key} = ${q?.[key]}, not ${p[key]}`);
      }
      if (said) { console.log(`seed ${seed} at ${(k / 60).toFixed(1)} s, after ${stage}: NOT A NUMBER: ${said}\n   events ${[...new Set(w.events.map((e) => `${e.kind}${e.by ? ` by ${e.by}` : ''}`))].join(', ')}`); wrong++; break; }
      steps.push(took);
      people.push(w.people.length);
      for (const [n, v] of Object.entries(cost)) (stages[n] ??= []).push(v);
      slow.push({ took, k, n: w.people.length, top: Object.entries(cost).sort((a, b) => b[1] - a[1])[0] });
      slow.sort((a, b) => b.took - a.took).splice(8);
      if (k % 7200 === 0) {
        // Kept and opened again, as when a tab is closed.
        s = openLand(structuredClone(keepLand(s)));
        page = new Mirror(structuredClone(host.take(s)));
        spy();
      }
      if (began < 0) break;
    }
  } catch (e) {
    wrong++;
    console.log(`seed ${seed} at ${(steps.length / 60).toFixed(1)} s THREW ${e.stack}\n   said ${said} after ${stage}`);
    const q = quick(s.world);
    if (q) console.log(`   ${q}`);
  }
  s.end?.();
  console.log(`seed ${seed}: ${(steps.length / 60).toFixed(0)} s, ${s.world.shots} shots, people half ${at(people, 0.5)} most ${at(people, 1)}, towns ${been.size}, doors ${s.world.doors.length}, lamps ${s.world.lamps.length}   STEP half ${f(at(steps, 0.5))} p95 ${f(at(steps, 0.95))} p99 ${f(at(steps, 0.99))} worst ${f(at(steps, 1))} over 16: ${steps.filter((v) => v > 16).length}`);
  const sum = Object.values(stages).flat().reduce((a, b) => a + b, 0);
  for (const [n, v] of Object.entries(stages).sort((a, b) => b[1].reduce((x, y) => x + y, 0) - a[1].reduce((x, y) => x + y, 0)).slice(0, 9)) console.log(`   ${n.padEnd(20)} ${f((100 * v.reduce((x, y) => x + y, 0)) / sum)}%  half ${f(at(v, 0.5))} p99 ${f(at(v, 0.99))} worst ${f(at(v, 1))}`);
  for (const q of slow) console.log(`   slow ${f(q.took)} ms at step ${q.k}, ${q.n} people, most of it ${q.top?.[0]} ${f(q.top?.[1] ?? 0)}`);
}
if (wrong > 0) process.exitCode = 1;
