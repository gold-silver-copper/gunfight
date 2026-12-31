// Where the picture looks, from close to and from far off.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { World } from '../../src/sim/world.js';
import { Camera } from '../../src/ui/camera.js';

function looking({ width = 1280, height = 800, dpr = 1 } = {}) {
  Object.assign(globalThis, { innerWidth: width, innerHeight: height });
  const w = new World({ w: 60, h: 40, seed: 4 });
  w.ready();
  const me = w.add({ team: 'player', x: 30, y: 20, player: true }), held = new Set();
  const input = { mouse: { inside: true, x: width / 2, y: height / 2 }, pad: null, wheel: 0, down: (id) => held.has(id) }, camera = new Camera(input);
  camera.dpr = dpr;
  camera.moveTo(me);
  const run = (seconds, each = () => {}) => { for (let k = 0; k < seconds * 60; k++) { camera.aim(w); camera.follow(w, me, 1 / 60, { still: false, zooms: true }); each(); } };
  const at = (x, y) => Object.assign(input.mouse, { x: width / 2 + (x * width) / 2, y: height / 2 - (y * height) / 2 });
  return { w, me, input, held, camera, run, at, across: () => width / camera.ppc };
}

test('the wheel goes from close to as far as there is, evenly, on any screen', (t) => {
  for (const screen of [{}, { width: 1920, height: 1080 }, { width: 1440, height: 900, dpr: 2 }, { width: 2560, height: 1440 }]) {
    const { input, run, across } = looking(screen);
    run(1);
    const opens = across();
    input.wheel = 30;
    let was = opens, jump = 1;
    run(3, () => { jump = Math.max(jump, across() / was); was = across(); });
    const far = across();
    input.wheel = -60;
    run(3);
    t.diagnostic(`SEES ${screen.width ?? 1280}: opens at ${opens.toFixed(0)} m, far ${far.toFixed(0)} m, close ${across().toFixed(0)} m; at most ${((jump - 1) * 100).toFixed(0)}% a frame`);
    assert.ok(far > 125 && far < 135);
    assert.ok(opens > 18 && opens < 32 && across() < opens * 0.6);
    assert.ok(jump < 1.35, 'it jumps');
  }
});

test('toward the edge one sees much further that way, and near the middle it is calm', (t) => {
  const reach = (x, look = false) => {
    const { me, held, camera, run, at, across } = looking();
    if (look) held.add('look');
    at(x, 0);
    run(2);
    return camera.x + across() / 2 - me.x;
  };
  const middle = reach(0), near = reach(0.3), edge = reach(0.97), look = reach(0.97, true);
  t.diagnostic(`SEES ahead: ${middle.toFixed(1)} m from the middle, ${near.toFixed(1)} near it, ${edge.toFixed(1)} at the edge, ${look.toFixed(1)} looking`);
  assert.ok(near - middle < 1.5);
  assert.ok(edge > middle * 1.9 && look > edge * 1.15);
});

test('the pointer is on the ground it looks to be on, from any distance, and walls lean no more from far off', () => {
  const { w, input, camera, run, at } = looking();
  let lean = null;
  for (const wheel of [0, -3, 6, 20]) {
    input.wheel = wheel;
    at(0.6, 0.5);
    run(2);
    const a = camera.aim(w), [x, y] = camera.toScreen(a.x, a.y, 1.38);
    assert.ok(Math.hypot(x - input.mouse.x, y - input.mouse.y) < 6, `${wheel}: ${x.toFixed(0)}, ${y.toFixed(0)}`);
    if (wheel < 0) continue;
    // How far over the top of a wall by the page's edge is drawn from its foot, against what it is from the middle.
    const px = camera.x + 500 / camera.ppc, over = (camera.toScreen(px, camera.y, 2.7)[0] - camera.toScreen(px, camera.y, 0)[0]) / 500;
    lean ??= over;
    assert.ok(over < lean * 1.02);
  }
});
