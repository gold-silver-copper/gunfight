// Long fights with a player who cannot die, watching for minds that stop:
//   node tools/soak.mjs [tree] [seconds] [seeds]
// Each half minute is a row; a dead one is told of in full.

import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const [where = '.', seconds = '360', seeds = '1,2,3,7,9'] = process.argv.slice(2);
const tree = pathToFileURL(`${resolve(where)}/`), load = (path) => import(new URL(path, tree));
const { QuickFight } = await load('src/modes/quick.js');
const { adopt, lead } = await load('src/modes/auto.js');
const { fighting } = await load('src/sim/world.js');
const WINDOW = 30 * 60;

let still = 0, all = 0, breaches = 0;
for (const seed of seeds.split(',').map(Number)) {
  const s = new QuickFight({ seed, weather: 'sun' }), { world: w, me } = s, far = (p) => Math.hypot(p.x - me.x, p.y - me.y);
  adopt(s);
  let theirs = 0, was = new Map();
  for (let k = 1; k <= seconds * 60; k++) {
    // Whole again each step, and the holds never all taken, so it goes on. Fear is left to them, so that they still duck.
    Object.assign(me, { hp: 100, wounds: [], shock: 0, stamina: 1, tired: 0, state: 'up' });
    s.over = null;
    lead(s);
    w.view = { x: me.x, y: me.y, hw: 16, hh: 10 };
    s.step();
    for (const e of w.events) {
      if (e.kind === 'shot' && e.by !== me.id) theirs++;
      if (e.what === 'breach') breaches++;
    }
    if (k % WINDOW !== 0) continue;
    const foes = w.people.filter(fighting), up = foes.filter((p) => p.state === 'up'), knows = up.filter((p) => p.mind.foe);
    const moved = up.filter((p) => { const o = was.get(p.id); return o && Math.hypot(p.x - o[0], p.y - o[1]) > 2; }).length;
    const near = knows.filter((p) => far(p) < 40);
    const plans = {};
    for (const q of w.squads ?? []) plans[q.plan] = (plans[q.plan] ?? 0) + 1;
    all++;
    // Known of by several, and hardly anyone stirs or fires.
    const dead = was.size > 0 && knows.length >= 5 && moved * 4 <= knows.length && theirs < 5;
    if (dead) still++;
    console.log(`seed ${seed}  ${String(k / 60).padStart(3)} s  left ${String(foes.length).padStart(2)}  know ${String(knows.length).padStart(2)}  near ${String(near.length).padStart(2)}  moved ${String(moved).padStart(2)}  shots ${String(theirs).padStart(3)}  ${Object.entries(plans).map(([p, n]) => `${p} ${n}`).join(', ')}${dead ? '   STILL' : ''}`);
    if (dead) for (const p of knows.sort((a, b) => far(a) - far(b)).slice(0, 5)) {
      const m = p.mind, q = (w.squads ?? []).find((o) => o.of.includes(p.id));
      console.log(`      ${p.kind} at ${far(p).toFixed(0)} m, ${m.plan}, squad ${q?.plan ?? 'none'}, order ${m.order?.do ?? 'none'}, foe heard of ${(w.time - m.foe.at).toFixed(1)} s ago, seen ${m.foe.seen}, path ${m.path ? m.path.length - m.leg : 'none'}, posture ${m.posture}, stance ${p.intent.stance}, task ${p.task?.kind ?? 'none'}, gun ${p.hands?.def ?? 'none'}`);
    }
    theirs = 0;
    was = new Map(up.map((p) => [p.id, [p.x, p.y]]));
  }
}
console.log(`STILL in ${still} of ${all} half minutes; ${breaches} walls breached`);
if (still > 0) process.exitCode = 1;
