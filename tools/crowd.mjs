// How a fight's cost grows with the people in it and the ground under it.

import { Rng } from '../src/core/rng.js';
import { MAT } from '../src/sim/materials.js';
import { World } from '../src/sim/world.js';
import { issue } from '../src/sim/loadout.js';
import { garrison, makeGround } from '../src/map/ground.js';
import { adopt, lead } from '../src/modes/auto.js';
import { Teller } from '../src/link/tell.js';

const at = (list, q) => [...list].sort((a, b) => a - b)[Math.floor(q * (list.length - 1))] ?? 0;
const f = (v) => v.toFixed(2).padStart(6);

for (const people of [16, 16, 40, 80, 120]) {
  const names = ['market', 'office', 'home'], g = makeGround({ seed: 5, names, shape: 'row' }), { world } = g, rng = new Rng(9);
  const me = world.add({ team: 'player', x: g.start.x, y: g.start.y, player: true });
  issue(world, me, 'operator', { rng });
  const put = garrison(g, { rng, counts: names.map(() => Math.ceil(people / 3)) });
  const s = { world, me, kind: 'quick', g }, teller = new Teller(world), steps = [], tells = [], stages = {};
  adopt(s);
  for (let k = 0; k < 60 * 60; k++) {
    // Never dead, so every size is asked for the same minute.
    me.hp = 100;
    me.wounds = [];
    lead(s);
    world.view = { x: me.x, y: me.y, hw: 16, hh: 10 };
    let last = performance.now();
    const t = last;
    world.probe = (name) => { const now = performance.now(); (stages[name] ??= []).push(now - last); last = now; };
    world.step();
    steps.push(performance.now() - t);
    const u = performance.now();
    structuredClone(teller.tell());
    tells.push(performance.now() - u);
  }
  const top = Object.entries(stages).map(([k, v]) => [k, at(v, 0.99)]).sort((a, b) => b[1] - a[1]).slice(0, 4);
  console.log(`${String(put).padStart(3)} hostiles  step half ${f(at(steps, 0.5))}  p99 ${f(at(steps, 0.99))}  worst ${f(at(steps, 1))}  over 8: ${steps.filter((v) => v > 8).length}   told half ${f(at(tells, 0.5))}  p99 ${f(at(tells, 0.99))}   shots ${world.shots}   p99 by stage: ${top.map(([k, v]) => `${k} ${v.toFixed(2)}`).join(', ')}`);
}

for (const [w, h] of [[130, 36], [90, 80], [120, 100], [160, 130]]) {
  const t = performance.now(), world = new World({ w, h, seed: 1 });
  // Houses' worth of walls on a street plan.
  for (let y = 6; y < h - 14; y += 16) for (let x = 6; x < w - 16; x += 18) for (const [a, b, c, d] of [[0, 0, 12, 0.2], [0, 10, 12, 10.2], [0, 0, 0.2, 10], [12, 0, 12.2, 10], [6, 0, 6.1, 7]]) world.vox.box(x + a, y + b, 0, x + c, y + d, 2.7, MAT.brick);
  const laid = performance.now();
  world.ready();
  const read = performance.now(), routes = [];
  for (let k = 0; k < 40; k++) {
    const u = performance.now();
    world.nav.route(3, 3 + (k * h) / 45, w - 3, h - 3 - (k * h) / 45, { most: 200000 });
    routes.push(performance.now() - u);
  }
  console.log(`ground ${w} x ${h} m: laid in ${(laid - t).toFixed(0)} ms, walking grid in ${(read - laid).toFixed(0)} ms, a route across it half ${f(at(routes, 0.5))} worst ${f(at(routes, 1))}, matter ${(world.vox.used * 512 / 1e6).toFixed(1)} MB, index ${(world.vox.index.length * 4 / 1e6).toFixed(1)} MB`);
}
