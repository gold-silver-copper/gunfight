// What a body does with its weight: lying down, taking hold, shoving.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { World } from '../../src/sim/world.js';
import { explode } from '../../src/sim/blasts.js';
import { hold } from '../../src/sim/items.js';
import { launch } from '../../src/sim/rounds.js';
import { MAT } from '../../src/sim/materials.js';
import { shows } from '../../src/sim/sight.js';
import { wobble } from '../../src/sim/weapon.js';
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

test('flat on the ground there is less to hit, to see and to hear, and the gun is steadier', () => {
  const set = (stance) => {
    const { w, me } = field((q) => q.vox.box(8, 8, 0, 8.3, 12, 0.7, MAT.sand));
    hold(w, me, w.items.make('gun.maple_m4'));
    me.intent.stance = stance;
    run(w, 2);
    return { w, me };
  };
  const at = (stance) => {
    const { w, me } = set(stance), out = { sways: wobble(me), hit: 0 };
    // A round at every height, each at someone unhurt, from where nothing is in the way.
    for (let z = 0.1; z < 1.9; z += 0.1) {
      const one = set(stance);
      launch(one.w, { id: 99, team: 'hostile' }, 'gun.maple_m4', 'ammo.556_fmj', [1, 10, z], [1, 0, 0], 900);
      run(one.w, 0.05);
      if (one.me.hp < 100) out.hit++;
    }
    const foe = w.add({ team: 'hostile', x: 24, y: 10, face: Math.PI });
    Object.assign(foe.intent, { aimX: 6, aimY: 10 });
    run(w, 0.1);
    out.shown = shows(w, foe, me);
    me.intent.walkX = -1;
    me.intent.pace = 'walk';
    out.db = 0;
    const from = me.x;
    run(w, 1.5, () => { for (const e of w.events) if (e.kind === 'step' && e.by === me.id) out.db = Math.max(out.db, e.db); });
    out.went = from - me.x;
    return out;
  };
  const [stand, crouch, prone] = ['stand', 'crouch', 'prone'].map(at);
  for (const k of ['hit', 'shown', 'db', 'went', 'sways']) assert.ok(prone[k] < stand[k] && prone[k] <= crouch[k], `${k}: ${stand[k]}, ${crouch[k]}, ${prone[k]}`);
  assert.equal(prone.shown, 0);
  assert.ok(prone.went > 0.3, 'they do not crawl');
});

test('getting down and up takes time, and a blast finds less of who lies', () => {
  const { w, me } = field();
  const takes = (stance, there) => { me.intent.stance = stance; let k = 0; while (!there() && k < 300) { w.step(); k++; } return k / 60; };
  const down = takes('prone', () => me.crouch >= 1.6), up = takes('stand', () => me.crouch === 0);
  assert.ok(down > 0.5 && down < 1.2 && up > 0.5 && up < 1.2, `${down} s down, ${up} s up`);
  let stood = 0, lay = 0;
  for (let n = 0; n < 40; n++) for (const flat of [true, false]) {
    const f = new World({ w: 30, h: 20, seed: n });
    f.ready();
    const p = f.add({ team: 'hostile', x: 14, y: 10 });
    p.crouch = flat ? 1.6 : 0;
    explode(f, { x: 8, y: 10, z: 0.3, charge: 0.25, fragments: 800, reach: 15 });
    if (flat) lay += 100 - p.hp;
    else stood += 100 - p.hp;
  }
  assert.ok(lay < stood * 0.6, `${lay} against ${stood}`);
});

test('the crouch key: a tap to a knee and up, held to lie down and to get up', () => {
  const i = new Input(), last = { stance: 'stand' };
  const step = (n = 1) => { for (let k = 0; k < n; k++) { last.stance = i.intent(last, { x: 0, y: 0 }).stance; i.used(); } return last.stance; };
  const press = (key = 'KeyC', id = 'crouch') => { i.pressed.add(id); i.held.add(key); };
  const tap = () => { press(); i.held.delete('KeyC'); return step(2); };
  const long = () => { press(); step(40); i.held.delete('KeyC'); return step(2); };
  assert.equal(tap(), 'crouch');
  assert.equal(tap(), 'stand');
  assert.equal(long(), 'prone');
  assert.equal(tap(), 'crouch');
  assert.equal(long(), 'prone');
  assert.equal(long(), 'stand');
  long();
  press('Space', 'vault');
  const up = i.intent(last, { x: 0, y: 0 });
  assert.ok(up.stance === 'stand' && !up.vault);
});
