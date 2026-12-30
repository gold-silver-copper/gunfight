// Films how people move, from the side and from right above, as strips of
// pictures to be looked at: node tools/film.mjs [folder]

import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import { Rng } from '../src/core/rng.js';
import { ITEMS, spec } from '../src/data/catalogue.js';
import { World } from '../src/sim/world.js';
import { hold, stow } from '../src/sim/items.js';
import { issue, makeGun } from '../src/sim/loadout.js';
import { hurt } from '../src/sim/health.js';
import { explode } from '../src/sim/blasts.js';

const out = process.argv[2] ?? 'artifacts/film', CELL = 170, SHOTS = 12, SCALE = 74;
const first = (test) => [...ITEMS.values()].find((d) => d.kind === 'gun' && test(d));
const RIFLE = 'gun.maple_m4', PISTOL = first((d) => d.cls === 'pistol' && d.family)?.id, PUMP = first((d) => d.action === 'pump')?.id, BOLT = first((d) => d.action === 'bolt')?.id;

/** Someone with a kit and one gun, in the open, looking along x. */
function someone(gun) {
  const w = new World({ w: 40, h: 20, seed: 4 }), rng = new Rng(2);
  w.ready();
  const me = w.add({ team: 'player', x: 8, y: 10, player: true });
  issue(w, me, 'operator', { rng });
  me.slots.forEach((i) => i && w.items.drop(i));
  if (me.hands) w.items.drop(me.hands);
  if (gun) {
    const one = makeGun(w, rng, spec({ def: gun }), 0.5), spare = makeGun(w, rng, spec({ def: gun }), 0.5).gun.mag;
    hold(w, me, one.gun);
    stow(w, me, spare ?? w.items.make(one.ammo.id, { n: 8 }), { packFirst: true });
  }
  me.intent.aimX = 30;
  me.intent.aimY = 10;
  for (let k = 0; k < 40; k++) w.step();
  return { w, me };
}

const crc = (() => { const t = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; }); return (b) => { let c = ~0; for (const v of b) c = t[(c ^ v) & 255] ^ (c >>> 8); return ~c >>> 0; }; })();
function png(w, h, rgb) {
  const rows = Buffer.alloc(h * (w * 3 + 1));
  for (let y = 0; y < h; y++) rgb.copy(rows, y * (w * 3 + 1) + 1, y * w * 3, (y + 1) * w * 3);
  const chunk = (name, data) => { const b = Buffer.concat([Buffer.from(name), data]), o = Buffer.alloc(b.length + 8); o.writeUInt32BE(data.length, 0); b.copy(o, 4); o.writeUInt32BE(crc(b), b.length + 4); return o; };
  const head = Buffer.alloc(13); head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head[8] = 8; head[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]);
}

const SKIN = [214, 170, 128], NEAR = [92, 122, 148], FAR = [58, 78, 98], TRUNK = [120, 128, 104], BOOT = [60, 50, 44];
const COLOURS = [SKIN, TRUNK, [98, 104, 86], FAR, FAR, SKIN, NEAR, NEAR, SKIN, FAR, FAR, BOOT, NEAR, NEAR, BOOT];

function film(name, gun, seconds, act) {
  const W = CELL * SHOTS, H = CELL * 2, img = Buffer.alloc(W * H * 3, 226), depth = new Float32Array(W * H).fill(-1e9);
  const { w, me } = someone(gun), steps = Math.round(seconds * 60), marks = Array.from({ length: SHOTS }, (_, n) => Math.round((n * (steps - 1)) / (SHOTS - 1)));
  const draw = (...what) => { for (const above of [false, true]) paint(above, ...what); };
  const paint = (above, n, a, b, r, colour) => {
    // Along x, up, and a look down of some twenty degrees.
    const at = above ? ([x, y, z]) => [(n + 0.5) * CELL + (x - me.x) * SCALE, CELL * 1.5 - (y - me.y) * SCALE, z] : ([x, y, z]) => [(n + 0.5) * CELL + (x - me.x) * SCALE, CELL - 22 - (z * 0.94 + (y - me.y) * 0.34) * SCALE, -(y - me.y) + z * 0.36];
    const p = at(a), q = at(b), many = Math.ceil(Math.hypot(p[0] - q[0], p[1] - q[1]) / 2) + 1, R = r * SCALE;
    for (let k = 0; k <= many; k++) {
      const cx = p[0] + ((q[0] - p[0]) * k) / many, cy = p[1] + ((q[1] - p[1]) * k) / many, cz = p[2] + ((q[2] - p[2]) * k) / many;
      for (let y = Math.max(above ? CELL : 0, Math.floor(cy - R)); y <= Math.min((above ? 2 : 1) * CELL - 1, cy + R); y++) for (let x = Math.max(n * CELL, Math.floor(cx - R)); x <= Math.min((n + 1) * CELL - 1, cx + R); x++) {
        const d2 = (x - cx) ** 2 + (y - cy) ** 2, i = x + W * y;
        if (d2 > R * R) continue;
        const up = Math.sqrt(R * R - d2) / SCALE;
        if (cz + up <= depth[i]) continue;
        depth[i] = cz + up;
        const lit = 0.62 + 0.38 * Math.max(0, (cy - y) / R * 0.6 + (up / r) * 0.6);
        for (let j = 0; j < 3; j++) img[i * 3 + j] = Math.min(255, colour[j] * lit);
      }
    }
  };
  for (let n = 0; n < SHOTS; n++) for (let x = n * CELL; x < (n + 1) * CELL; x++) for (let y = CELL - 24; y < CELL; y++) img.fill(x % CELL === 0 ? 150 : 200, (x + W * y) * 3, (x + W * y) * 3 + 3);
  for (let k = 0, n = 0; k < steps; k++) {
    act(w, me, k / 60);
    w.step();
    while (n < SHOTS && marks[n] <= k) {
      me.parts.forEach((c, i) => draw(n, c.a, c.b, c.r || 0.06, COLOURS[i]));
      if (me.hold && me.held) {
        const { at, dir } = me.hold, to = (f) => at.map((v, i) => v + dir[i] * f);
        draw(n, to(me.held.long ? -0.3 : -0.03), to(me.held.barrel), 0.026, [28, 30, 33]);
      }
      if (me.carry) { const q = me.parts[5].a; draw(n, q, [q[0], q[1], q[2] + 0.1], 0.035, [232, 170, 40]); }
      n++;
    }
  }
  mkdirSync(out, { recursive: true });
  writeFileSync(`${out}/${name}.png`, png(W, H, img));
}

const go = (me, x, pace = 'walk') => { me.intent.walkX = x; me.intent.pace = pace; };
const once = (me, t, at, act) => { if (Math.abs(t - at) < 0.008) me.intent.act = act; };
film('01-walk', RIFLE, 1.1, (w, me) => go(me, 1));
film('02-run-and-stop', RIFLE, 1.6, (w, me, t) => go(me, t < 0.9 ? 1 : 0, 'run'));
film('03-run-no-gun', null, 0.9, (w, me) => go(me, 1, 'run'));
film('04-crouch-and-up', RIFLE, 1.4, (w, me, t) => { me.intent.stance = t < 0.7 ? 'crouch' : 'stand'; });
film('05-crouch-walk', RIFLE, 1.4, (w, me) => { me.intent.stance = 'crouch'; go(me, 1); });
film('06-goes-down', RIFLE, 1.1, (w, me) => { me.state = 'down'; me.hp = 15; });
film('07-crawl', RIFLE, 2.4, (w, me) => { me.state = 'down'; me.hp = 15; go(me, 1); });
film('08-gets-up', RIFLE, 2, (w, me, t) => { me.state = t < 0.8 ? 'down' : 'up'; me.hp = t < 0.8 ? 15 : 90; });
film('09-reload-rifle', RIFLE, 2.8, (w, me, t) => { if (t < 0.01) me.hands.mag.rounds = []; once(me, t, 0.1, { do: 'reload' }); });
if (PISTOL) film('10-reload-pistol', PISTOL, 2.6, (w, me, t) => { if (t < 0.01) me.hands.mag.rounds = []; once(me, t, 0.1, { do: 'reload' }); });
if (PUMP) film('11-shells', PUMP, 1.7, (w, me, t) => { if (t < 0.01) me.hands.rounds = me.hands.rounds.slice(0, 1).map(([a]) => [a, 1]); once(me, t, 0.1, { do: 'reload' }); });
film('12-turn', RIFLE, 1.2, (w, me) => { me.intent.aimX = me.x - 20; me.intent.aimY = me.y + 1; });
film('13-hit', RIFLE, 0.5, (w, me, t) => { if (t < 0.01) hurt(w, me, { damage: 34, part: 'torso', dx: -1, dy: 0 }); });
if (BOLT) film('14-bolt', BOLT, 0.7, (w, me, t) => { me.intent.trigger = t > 0.05 && t < 0.12; });
if (PUMP) film('16-pump', PUMP, 0.7, (w, me, t) => { me.intent.trigger = t > 0.05 && t < 0.12; });
film('17-leg-shot', RIFLE, 1.6, (w, me, t) => { if (t < 0.01) hurt(w, me, { damage: 40, part: 'thighL', dx: -1, dy: 0, bleed: 0 }); });
film('18-blast', RIFLE, 2.4, (w, me, t) => { if (t < 0.01) { me.hp = 1000; explode(w, { x: me.x + 1.8, y: me.y + 0.4, z: 0.3, charge: 0.25 }); } });
film('19-leg-shot-running', RIFLE, 1.6, (w, me, t) => { go(me, 1, 'run'); if (Math.abs(t - 0.5) < 0.008) hurt(w, me, { damage: 40, part: 'thighR', dx: -1, dy: 0, bleed: 0 }); });
film('15-put-away', RIFLE, 1.4, (w, me, t) => once(me, t, 0.1, { do: 'putAway' }));
console.log(`filmed to ${out}; ${PISTOL} ${PUMP} ${BOLT}`);
