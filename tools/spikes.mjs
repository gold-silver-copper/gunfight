// Looks for slow steps where they are to be found: houses being wrecked, and
// bots thinking. Another tree of the game can be measured with the same tool:
//   node tools/spikes.mjs [tree]
// Prints one line for each kind of work, times in ms.

import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const tree = pathToFileURL(`${resolve(process.argv[2] ?? '.')}/`);
const load = (path) => import(new URL(path, tree));
const { quickFight } = await load('src/map/ground.js');
const { explode } = await load('src/sim/blasts.js');
const { QuickFight } = await load('src/modes/quick.js');
const { adopt, lead } = await load('src/modes/auto.js');

const THEMES = ['home', 'office', 'cqb', 'warehouse', 'terrace', 'ruin'];
const sorted = (list) => [...list].sort((a, b) => a - b);
const at = (list, q) => sorted(list)[Math.floor(q * (list.length - 1))] ?? 0;
const row = (name, times, more = '') => console.log(`${name.padEnd(26)} steps ${String(times.length).padStart(6)}  p99 ${at(times, 0.99).toFixed(2).padStart(6)}  worst ${at(times, 1).toFixed(2).padStart(6)}  over 4: ${times.filter((t) => t > 4).length}  over 8: ${times.filter((t) => t > 8).length}${more}`);

/** Steps a world on, timing each step and each stage of it. */
function timed(world, steps, each = () => {}) {
  const times = [], stages = {};
  for (let k = 0; k < steps; k++) {
    each(k);
    let last = performance.now();
    const t = last;
    world.probe = (name) => {
      const now = performance.now();
      (stages[name] ??= []).push(now - last);
      last = now;
    };
    world.step();
    times.push(performance.now() - t);
  }
  return { times, stages };
}

/** One fight three times over in a fresh process: how much of a spike is code never run before. */
if (process.argv[3] === 'cold') {
  for (const pass of ['first time', 'again', 'and again']) {
    const s = new QuickFight({ seed: 2, theme: 'office' });
    adopt(s);
    const { times, stages } = timed({ step() { lead(s); s.world.view = { x: s.me.x, y: s.me.y, hw: 16, hh: 10 }; s.step(); }, set probe(f) { s.world.probe = f; } }, 2000);
    row(`office 2, ${pass}`, times, `  minds ${at(stages.minds, 1).toFixed(2)}  hearing ${at(stages.hearing, 1).toFixed(2)}`);
  }
  process.exit(0);
}

const all = { times: [], stages: {} };
for (const theme of THEMES) for (const seed of [1, 2]) {
  const { world, rooms } = quickFight({ seed, theme });
  for (const p of world.people) { p.mind = null; p.hp = 1e9; }
  // Every room in turn, now and then two at once, sometimes before the last has settled.
  const zones = rooms.flatMap((r) => r.zones).filter((z) => z.inside);
  const before = world.vox.edits;
  const { times, stages } = timed(world, zones.length * 40 + 240, (k) => {
    if (k % 40 !== 0 || k / 40 >= zones.length) return;
    const n = k / 40;
    for (const z of n % 3 === 2 ? [zones[n], zones[n - 1]] : [zones[n]]) explode(world, { x: z.r[0] + 0.6, y: (z.r[1] + z.r[3]) / 2, z: 0.3, charge: n % 4 === 3 ? 0.5 : 0.25, fragments: 800, reach: 15 });
  });
  row(`wreck ${theme} ${seed}`, times, `  voxel edits ${world.vox.edits - before}  still falling ${world.falling.length} pieces, ${world.loosened.size ?? world.loosened.length} loosened`);
  all.times.push(...times);
  for (const [k, v] of Object.entries(stages)) (all.stages[k] ??= []).push(...v);
}
row('WRECKING, ALL', all.times);
for (const [k, v] of Object.entries(all.stages)) if (at(v, 1) > 1) row(`  ${k}`, v);

// What a slow step of thinking is spent on: routes are timed from outside.
const minds = [], routes = [], slow = [], single = [];
for (const theme of ['open', 'cqb', 'office', 'home', 'warehouse', 'compound', 'market']) for (const seed of [1, 2, 3]) {
  const s = new QuickFight({ seed, theme });
  adopt(s);
  const { nav } = s.world, route = nav.route;
  let spent = 0, asked = 0;
  nav.route = function (...args) {
    const t = performance.now(), out = route.apply(this, args);
    const took = performance.now() - t;
    single.push(took);
    spent += took;
    asked++;
    return out;
  };
  for (let k = 0; k < 90 * 60 && !s.over; k++) {
    lead(s);
    s.world.view = { x: s.me.x, y: s.me.y, hw: 16, hh: 10 };
    spent = asked = 0;
    const t = performance.now();
    let mind = 0;
    s.world.probe = (name) => { if (name === 'minds') mind = performance.now() - t; };
    s.step();
    if (k < 60) continue;
    minds.push(mind);
    routes.push(spent);
    if (mind > 2) slow.push({ mind, spent, asked });
  }
}
row('minds in fights', minds);
row('  routes in them', routes);
row('  one route', single);
const sum = (list, k) => list.reduce((n, q) => n + q[k], 0);
console.log(`steps of thinking over 2 ms: ${slow.length}, ${((100 * sum(slow, 'spent')) / Math.max(1e-9, sum(slow, 'mind'))).toFixed(0)}% of their time is routes, ${(sum(slow, 'asked') / Math.max(1, slow.length)).toFixed(1)} routes each`);
