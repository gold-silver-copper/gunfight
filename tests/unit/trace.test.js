// What a body does with its weight: lying down, taking hold, shoving.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { apart } from '../../src/core/math.js';
import { Rng } from '../../src/core/rng.js';
import { Lay } from '../../src/map/lay.js';
import { addHostile } from '../../src/map/ground.js';
import { World } from '../../src/sim/world.js';
import { sendAfter } from '../../src/sim/bots.js';
import { explode } from '../../src/sim/blasts.js';
import { hang } from '../../src/sim/doors.js';
import { hurt } from '../../src/sim/health.js';
import { hold, put, room } from '../../src/sim/items.js';
import { strike } from '../../src/sim/matter.js';
import { Nav } from '../../src/sim/nav.js';
import { shove } from '../../src/sim/things.js';
import { RES, VOX } from '../../src/sim/voxels.js';
import { launch } from '../../src/sim/rounds.js';
import { MAT } from '../../src/sim/materials.js';
import { shows } from '../../src/sim/sight.js';
import { wobble } from '../../src/sim/weapon.js';
import { def } from '../../src/data/catalogue.js';
import { Input } from '../../src/ui/input.js';

const run = (w, seconds, each = () => {}) => { for (let k = 0; k < seconds * 60; k++) { w.step(); each(); } };
function field(more = () => {}, size = { w: 30, h: 20 }) {
  const w = new World({ ...size, seed: 4 });
  more(w);
  w.ready();
  const me = w.add({ team: 'player', x: 6, y: 10, player: true });
  Object.assign(me.intent, { aimX: 26, aimY: 10 });
  return { w, me };
}
function furnished(props, more = () => {}, size = { w: 30, h: 20 }) {
  const L = new Lay(size.w, size.h);
  return field((q) => { L.world = q; more(q); for (const [name, x, y, turn = 0] of props) L.prop(name, x, y, turn, new Rng(1)); }, size);
}
function barricaded(what, { east = false, x = 11, turn = 1 } = {}) {
  const out = furnished([[what, x, 10, turn]], (q) => {
    for (const [a, b, c, d] of [[10, 6, 16, 6.2], [10, 13.8, 16, 14], [10, 6, 10.2, 14], [15.8, 6, 16, 14]]) q.vox.box(a, b, 0, c, d, 2.7, MAT.concrete);
    for (const at of east ? [10, 15.8] : [10]) {
      q.vox.box(at, 9.5, 0, at + 0.2, 10.5, 2.05, 0);
      hang(q, { x: at + 0.1, y: 9.52, a: Math.PI / 2, length: 0.96 });
    }
  });
  const [t] = out.w.things;
  while (shove(out.w, t, -1, 0));
  out.w.nav.follow();
  return { ...out, t };
}

test('TRACE a desk behind the only door', (t) => {
  const { w, me, t: desk } = barricaded('desk');
  Object.assign(me, { x: 13, y: 10, hp: 1e6, surrendered: true });
  w.sky.fog = 1;
  const p = addHostile(w, new Rng(3), { x: 5, y: 10, kind: 'rifleman', posture: 'free' });
  for (const i of w.items.ownedBy(p)) if (def(i.def).kind === 'grenade') w.items.drop(i);
  const m = p.mind, d = w.doors[0], f = (v, n = 2) => (v === undefined || v === null ? '-' : v.toFixed(n));
  const map = () => {
    const rows = [];
    for (let y = 11.31; y > 8.7; y -= 0.125) {
      let row = '';
      for (let x = 9.31; x < 12.4; x += 0.125) row += Math.hypot(x - p.x, y - p.y) < 0.08 ? 'P' : '.o#'[w.nav.fineAt(x, y)];
      row += '   ';
      for (let x = 9.31; x < 12.4; x += 0.25) row += '.o#'[w.nav.wayAt(x, y)];
      rows.push(row);
    }
    return rows.join('\n');
  };
  let kicks = 0, landed = 0, vaults = 0, heldKicks = 0, wants = 0;
  for (let k = 1; k <= 60 * 60; k++) {
    if (!m.foe) sendAfter(w, p, me);
    m.aimedAt = Infinity;
    const was = p.kick;
    w.step();
    if (p.kick > was) { kicks++; if (d.held) heldKicks++; }
    if (p.intent.vault) wants++;
    for (const e of w.events) { if (e.kind === 'kick' && e.by === p.id) landed++; if (e.kind === 'vault') vaults++; }
    if (k % 60 === 0 || (k < 900 && k % 20 === 0)) t.diagnostic(`TR ${f(k / 60, 1)} at ${f(p.x)},${f(p.y)} face ${f(p.face)} walk ${f(p.intent.walkX, 1)},${f(p.intent.walkY, 1)} v ${f(p.speed, 1)} | leaf ${f(d.swing)} sp ${f(d.speed, 1)} held ${d.held ?? '-'} stop ${f(d.stop)} behind ${d.behind ?? '-'} lost ${d.lost} gone ${d.gone} | desk ${f(desk.x0 / 32)}-${f(desk.x1 / 32)},${f(desk.y0 / 32)}-${f(desk.y1 / 32)} kg ${f(desk.kg, 0)} | ${m.plan} leg ${m.leg}/${m.path?.length ?? 'x'} next ${m.path?.[m.leg]?.map((v) => f(v)).join() ?? '-'} stuck ${f(m.stuck, 1)} back ${m.backOff > w.time} went ${m.went ? f(w.time - m.went.at, 1) : '-'} shift ${m.shift ? `${f(m.shift.x, 1)},${f(m.shift.y, 1)}` : '-'} task ${p.task?.kind ?? '-'} | kicks ${kicks} landed ${landed} held ${heldKicks} vaults ${vaults} wants ${wants}`);
    if ([4, 10, 20, 40, 60].includes(k / 60)) t.diagnostic(`MAP ${k / 60}\n${map()}`);
  }
});
