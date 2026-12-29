// Draws a world as pixels: the plan of its matter, then everything that moves
// as boxes from above, on one small picture that is enlarged by a whole number.

import { clamp, lerp, turn } from '../core/math.js';
import { ITEMS } from '../data/catalogue.js';
import { COUNT, GROUND_COLOURS, MATERIALS } from '../sim/materials.js';
import { RES } from '../sim/voxels.js';
import { boxes, rotate } from '../sim/bodies.js';
import { leafAngle } from '../sim/doors.js';
import { eyeHeight } from '../sim/people.js';
import { outline, outlook } from '../sim/sight.js';
import { Target, program, rgb, texture } from './gl.js';
import { BOX_F, BOX_V, FINAL, FULL, LIGHT_F, LIGHT_V, PUFF_F, PUFF_V, VOXELS, WORLD } from './shaders.js';
import { LOOKS } from './looks.js';
import { Marks } from './marks.js';
import { CUT, Plan } from './plan.js';
import { frame as boneFrame, gun, person, thing, tint } from './figures.js';

const VIEWS = 1024, RAYS = 256, ROWS = 40, BOXES = 9000, PUFFS = 1200;
const LAMPS = { warm: [1, 0.78, 0.5], cool: [0.75, 0.92, 1], red: [1, 0.25, 0.18] };
const flat = (a) => ({ x: [Math.cos(a), Math.sin(a), 0], y: [-Math.sin(a), Math.cos(a), 0], z: [0, 0, 1] });
const mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

export class Renderer {
  constructor(canvas) {
    const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, powerPreference: 'high-performance' });
    if (!gl) throw new Error('This browser has no WebGL2, which the picture needs.');
    this.canvas = canvas;
    this.gl = gl;
    this.seeAll = false;
    this.look = LOOKS[1];
    this.stats = { boxes: 0, painted: 0, lights: 0 };
    /** Where everyone and everything was a step ago, to draw between steps. */
    this.was = new WeakMap();
    this.setup();
  }

  setup() {
    const { gl } = this;
    this.ground = program(gl, FULL, WORLD, 'plan');
    this.voxels = program(gl, FULL, VOXELS, 'voxels');
    this.box = program(gl, BOX_V, BOX_F, 'boxes');
    this.puffs = program(gl, PUFF_V, PUFF_F, 'puffs');
    this.lights = program(gl, LIGHT_V, LIGHT_F, 'lights');
    this.final = program(gl, FULL, FINAL, 'final');
    this.empty = gl.createVertexArray();
    this.boxData = new Float32Array(BOXES * 20);
    this.puffData = new Float32Array(PUFFS * 12);
    this.lightData = new Float32Array(ROWS * 12);
    [this.boxVao, this.boxBuf] = this.instanced(this.boxData, 5);
    [this.puffVao, this.puffBuf] = this.instanced(this.puffData, 3);
    [this.lightVao, this.lightBuf] = this.instanced(this.lightData, 3);
    this.picture = new Target(gl, gl.NEAREST, true);
    this.glow = new Target(gl, gl.LINEAR, false);
    this.view = new Float32Array(VIEWS);
    this.viewTex = texture(gl, gl.TEXTURE_2D);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32F, VIEWS, 1, 0, gl.RED, gl.FLOAT, this.view);
    this.rows = new Float32Array(RAYS * ROWS);
    this.rowTex = texture(gl, gl.TEXTURE_2D);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32F, RAYS, ROWS, 0, gl.RED, gl.FLOAT, this.rows);
    this.palette();
    this.of = null;
  }

  palette() {
    const { gl } = this;
    const data = new Uint8Array(128 * 7 * 4);
    const put = (x, y, c, a = 255) => data.set([c[0] * 255, c[1] * 255, c[2] * 255, a], (x + 128 * y) * 4);
    for (let i = 1; i < COUNT; i++) {
      const m = MATERIALS[i];
      m.colours.forEach((c, k) => put(i, k, rgb(c)));
      put(i, 3, [m.shine, m.glow, m.clear ? 1 : 0], m.pattern);
    }
    GROUND_COLOURS.forEach((g, i) => g.forEach((c, k) => put(i, 4 + k, rgb(c))));
    this.paletteTex = texture(gl, gl.TEXTURE_2D);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 128, 7, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
  }

  /** Draws another way from the next frame on. */
  wear(look) {
    if (look === this.look) return;
    this.look = look;
    this.of = null;
  }

  instanced(data, n) {
    const { gl } = this;
    const vao = gl.createVertexArray(), buf = gl.createBuffer();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, data.byteLength, gl.DYNAMIC_DRAW);
    for (let i = 0; i < n; i++) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, 4, gl.FLOAT, false, n * 16, i * 16);
      gl.vertexAttribDivisor(i, 1);
    }
    gl.bindVertexArray(null);
    return [vao, buf];
  }

  /** Takes on a world: its plan, roofs and marks are sent whole. */
  adopt(world) {
    const { gl } = this;
    for (const t of ['mapTex', 'roofTex', 'marksTex', 'floorTex', 'indexTex', 'brickTex']) if (this[t]) { gl.deleteTexture(this[t]); this[t] = null; }
    this.of = world;
    const v = world.vox;
    if (this.look.voxels) {
      this.plan = null;
      this.indexTex = texture(gl, gl.TEXTURE_3D);
      gl.texStorage3D(gl.TEXTURE_3D, 1, gl.R32I, v.bx, v.by, v.bz);
      this.sendBricks(v);
    } else {
      this.plan = new Plan(world);
      this.mapTex = texture(gl, gl.TEXTURE_2D);
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, this.plan.w, this.plan.h);
      this.sendPart(this.mapTex, this.plan, [0, 0, this.plan.w - 1, this.plan.h - 1]);
    }
    v.dirty.clear();
    this.roofTex = texture(gl, gl.TEXTURE_2D);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.R8UI, world.gw, world.gh);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, world.gw, world.gh, gl.RED_INTEGER, gl.UNSIGNED_BYTE, world.roof);
    this.floorTex = texture(gl, gl.TEXTURE_2D);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.R8UI, world.gw, world.gh);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, world.gw, world.gh, gl.RED_INTEGER, gl.UNSIGNED_BYTE, world.ground);
    this.marks = new Marks(world.w, world.h);
    this.marks.all(world);
    this.marksTex = texture(gl, gl.TEXTURE_2D);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, this.marks.w, this.marks.h);
    this.marks.dirty = [0, 0, this.marks.w - 1, this.marks.h - 1];
    this.lampRows = new Map();
  }

  /** Sends every brick, slab by slab, with room for more. */
  sendBricks(v) {
    const { gl } = this;
    const slabs = Math.ceil((v.used * 1.25 + 2048) / 2048);
    if (!this.brickTex || slabs > this.slabs) {
      if (this.brickTex) gl.deleteTexture(this.brickTex);
      this.slabs = slabs;
      this.brickTex = texture(gl, gl.TEXTURE_3D);
      gl.texStorage3D(gl.TEXTURE_3D, 1, gl.R8UI, 512, 256, slabs * 8);
    }
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.bindTexture(gl.TEXTURE_3D, this.brickTex);
    const slab = new Uint8Array(512 * 256 * 8);
    for (let k = 0; k * 2048 < v.used; k++) {
      slab.fill(0);
      for (let i = 0; i < 2048 && k * 2048 + i < v.used; i++) {
        const base = (k * 2048 + i) * 512, x = (i & 63) * 8, y = (i >> 6) * 8;
        for (let z = 0; z < 8; z++) for (let r = 0; r < 8; r++) {
          const s = base + 8 * (r + 8 * z);
          slab.set(v.store.subarray(s, s + 8), x + 512 * (y + r + 256 * z));
        }
      }
      gl.texSubImage3D(gl.TEXTURE_3D, 0, 0, 0, k * 8, 512, 256, 8, gl.RED_INTEGER, gl.UNSIGNED_BYTE, slab);
    }
    gl.bindTexture(gl.TEXTURE_3D, this.indexTex);
    gl.texSubImage3D(gl.TEXTURE_3D, 0, 0, 0, 0, v.bx, v.by, v.bz, gl.RED_INTEGER, gl.INT, v.index);
  }

  /** Sends the bricks that changed, or all of them when that is quicker. */
  sendSome(v) {
    const { gl } = this;
    if (v.dirty.size > 3000 || v.used > this.slabs * 2048) return this.sendBricks(v);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    const one = new Int32Array(1);
    gl.bindTexture(gl.TEXTURE_3D, this.indexTex);
    for (const b of v.dirty) {
      one[0] = v.index[b];
      gl.texSubImage3D(gl.TEXTURE_3D, 0, b % v.bx, ((b / v.bx) | 0) % v.by, (b / (v.bx * v.by)) | 0, 1, 1, 1, gl.RED_INTEGER, gl.INT, one);
    }
    gl.bindTexture(gl.TEXTURE_3D, this.brickTex);
    for (const b of v.dirty) {
      const s = v.index[b];
      if (s > 0) gl.texSubImage3D(gl.TEXTURE_3D, 0, (s & 63) * 8, ((s >> 6) & 31) * 8, (s >> 11) * 8, 8, 8, 8, gl.RED_INTEGER, gl.UNSIGNED_BYTE, v.store.subarray(s * 512, s * 512 + 512));
    }
  }

  /** Sends one rectangle of a picture kept in memory. */
  sendPart(tex, from, [x0, y0, x1, y1]) {
    const { gl } = this;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_ROW_LENGTH, from.w);
    gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, x0);
    gl.pixelStorei(gl.UNPACK_SKIP_ROWS, y0);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, x0, y0, x1 - x0 + 1, y1 - y0 + 1, gl.RGBA, gl.UNSIGNED_BYTE, from.data);
    gl.pixelStorei(gl.UNPACK_ROW_LENGTH, 0);
    gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, 0);
    gl.pixelStorei(gl.UNPACK_SKIP_ROWS, 0);
  }

  /** Paints and sends what changed since the last frame. */
  follow(world) {
    const { dirty } = world.vox;
    this.stats.painted = dirty.size;
    if (dirty.size > 0) {
      if (this.plan) {
        const part = this.plan.follow(dirty);
        if (part) this.sendPart(this.mapTex, this.plan, part);
      } else this.sendSome(world.vox);
      dirty.clear();
    }
    if (this.marks.dirty) {
      const [x0, y0, x1, y1] = this.marks.dirty;
      if (x1 >= x0 && y1 >= y0) this.sendPart(this.marksTex, this.marks, this.marks.dirty);
      this.marks.dirty = null;
    }
  }

  /** Notes how all stands before a step, so frames can be drawn between. */
  remember(world) {
    for (const p of world.people) {
      let k = this.was.get(p);
      if (!k) this.was.set(p, (k = { q: p.parts.map(() => ({ a: [0, 0, 0], b: [0, 0, 0] })) }));
      p.parts.forEach((c, i) => {
        for (let n = 0; n < 3; n++) { k.q[i].a[n] = c.a[n]; k.q[i].b[n] = c.b[n]; }
      });
      k.x = p.x; k.y = p.y; k.face = p.face;
      k.hold = p.hold ? { at: [...p.hold.at], dir: [...p.hold.dir], yaw: p.hold.yaw } : null;
    }
    for (const list of [world.pieces, world.thrown]) for (const p of list) this.was.set(p, { x: p.x, y: p.y, z: p.z, q: p.q });
  }

  /** A person as they are `t` of the way from the last step to this. */
  between(p, t) {
    const k = this.was.get(p);
    // Someone set down elsewhere is not drawn sliding there.
    if (!k || k.x === undefined || Math.hypot(k.x - p.x, k.y - p.y) > 1) return { x: p.x, y: p.y, q: p.parts, face: p.face, hold: p.hold };
    const out = { x: lerp(k.x, p.x, t), y: lerp(k.y, p.y, t), face: k.face + turn(k.face, p.face) * t, hold: p.hold };
    out.q = p.parts.map((c, i) => ({ a: mix3(k.q[i].a, c.a, t), b: mix3(k.q[i].b, c.b, t) }));
    if (p.hold && k.hold) out.hold = { at: mix3(k.hold.at, p.hold.at, t), dir: mix3(k.hold.dir, p.hold.dir, t), yaw: k.hold.yaw + turn(k.hold.yaw, p.hold.yaw) * t, muzzle: p.hold.muzzle };
    return out;
  }

  put = (at, half, f, colour, more) => {
    const n = this.boxes;
    if (n >= BOXES) return;
    const d = this.boxData, i = n * 20;
    d[i] = at[0]; d[i + 1] = at[1]; d[i + 2] = at[2]; d[i + 3] = more?.glow ?? 0;
    d[i + 4] = half[0]; d[i + 5] = half[1]; d[i + 6] = half[2]; d[i + 7] = more?.alone ?? 0;
    d[i + 8] = f.x[0]; d[i + 9] = f.x[1]; d[i + 10] = f.x[2]; d[i + 11] = more?.pattern ?? 0;
    d[i + 12] = f.z[0]; d[i + 13] = f.z[1]; d[i + 14] = f.z[2]; d[i + 15] = more?.fade ?? 1;
    d[i + 16] = colour[0]; d[i + 17] = colour[1]; d[i + 18] = colour[2]; d[i + 19] = more?.mask ?? 0;
    this.boxes = n + 1;
  };

  /** Everything that moves, as boxes. */
  gather(world, fx, cam, t) {
    this.boxes = 0;
    const me = world.player;
    const near = (x, y, m = 1.5) => Math.abs(x - cam.x) < cam.hw + m && Math.abs(y - cam.y) < cam.hh + m;
    const eased = (p) => {
      const k = this.was.get(p);
      return k ? { x: lerp(k.x, p.x, t), y: lerp(k.y, p.y, t), z: lerp(k.z, p.z, t) } : p;
    };
    for (const p of world.people) {
      if (!near(p.x, p.y, 2)) continue;
      const dead = p.state === 'dead';
      const fade = p === me || this.seeAll || dead ? 1 : p.vis;
      if (fade < 0.05) continue;
      const more = { alone: dead ? -1 : p === me ? 1 : 0, fade, glow: p.quarry && !dead ? 0.5 : 0, mask: 1 };
      const now = this.between(p, t);
      person(world, p, now, this.put, more);
      if (p.held && now.hold && !dead) {
        const item = world.items.get(p.held.item);
        if (item) {
          const h = now.hold, l = Math.hypot(...h.dir) || 1, x = [h.dir[0] / l, h.dir[1] / l, h.dir[2] / l], y = [-Math.sin(h.yaw), Math.cos(h.yaw), 0];
          const f = { x, y, z: [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]] };
          (ITEMS.get(item.def).kind === 'gun' ? gun : thing)(world, item, h.at, f, this.put, more);
        }
      }
    }
    for (const i of world.items.list.values()) {
      const q = i.place;
      if (!q || q.at !== 'floor' || !near(q.x, q.y)) continue;
      const z = world.nav.levelAt(q.x, q.y), more = { alone: -1, glow: i.loose ? 0.35 : 0, mask: 1 };
      if (ITEMS.get(i.def).kind === 'gun') {
        const c = Math.cos(q.a), s = Math.sin(q.a);
        gun(world, i, [q.x, q.y, z + 0.035], { x: [c, s, 0], y: [0, 0, 1], z: [s, -c, 0] }, this.put, more);
      } else thing(world, i, [q.x, q.y, z], flat(q.a), this.put, more);
    }
    for (const d of world.doors) if (!d.gone && near(d.x, d.y, 2)) this.door(d);
    for (const p of world.pieces) {
      if (!near(p.x, p.y, 3)) continue;
      const at = eased(p), f = { x: rotate(p.q, [1, 0, 0]), y: rotate(p.q, [0, 1, 0]), z: rotate(p.q, [0, 0, 1]) };
      for (const b of (p.boxes ??= boxes(p.cells))) {
        const r = rotate(p.q, [b.x, b.y, b.z]);
        this.put([at.x + r[0], at.y + r[1], at.z + r[2]], [b.sx / 2, b.sy / 2, b.sz / 2], f, tint(MATERIALS[b.m & 127].colours[0]), { alone: -1 });
      }
    }
    for (const i of world.thrown) {
      const item = world.items.get(i.item);
      if (!item) continue;
      const at = eased(i), f = boneFrame([Math.cos(i.spin), 0, Math.sin(i.spin)], [0, 0, 0], [0, 1, 0]);
      (ITEMS.get(i.def).kind === 'gun' ? gun : thing)(world, item, [at.x, at.y, at.z], f, this.put, { alone: -1, mask: 1 });
    }
    for (const b of fx.bits) if (near(b.x, b.y, 0)) this.put([b.x, b.y, b.z], [b.size, b.size, b.size], flat(0), b.colour, { alone: -1, glow: b.glow });
    for (const c of fx.cases) if (near(c.x, c.y, 0)) this.put([c.x, c.y, c.z], [c.shell || c.long ? 0.034 : 0.017, 0.017, 0.01], flat(c.a), c.shell ? [0.75, 0.2, 0.15] : [0.93, 0.74, 0.32], { alone: -1, glow: 0.2 });
    for (const l of world.lamps) if (near(l.x, l.y, 0)) this.put([l.x, l.y, Math.min(l.z, this.look.cut + 0.3)], [0.1, 0.04, 0.02], flat(0), l.on ? LAMPS[l.kind] ?? LAMPS.warm : [0.22, 0.22, 0.24], { alone: -1, glow: l.on ? 1 : 0 });
    return this.boxes;
  }

  /** A leaf as runs of what is left of it: holes and all, or cut with the walls. */
  door(d) {
    const { voxels, cut } = this.look, key = `${d.version}/${this.look.name}`;
    if (d.drawn?.key !== key) {
      const list = [], open = new Map(), high = Math.min(d.h, Math.floor(cut * RES));
      for (let k = voxels ? 0 : CUT; k < (voxels ? high : CUT + 1); k++) {
        let from = -1;
        for (let i = 0; i <= d.w; i++) {
          const on = i < d.w && d.cells[i + d.w * k] !== 0;
          if (on && from < 0) from = i;
          if (on || from < 0) continue;
          // A run just like the one under it makes that one taller.
          const same = `${from},${i}`, r = open.get(same);
          if (r && r.k1 === k) r.k1 = k + 1;
          else {
            const run = { a: from, b: i, k0: voxels ? k : 0, k1: k + 1 };
            open.set(same, run);
            list.push(run);
          }
          from = -1;
        }
      }
      d.drawn = { key, list };
    }
    const a = leafAngle(d), c = Math.cos(a), s = Math.sin(a), colour = tint(MATERIALS[d.m].colours[2]);
    for (const r of d.drawn.list) {
      const u = (r.a + r.b) / 2 / RES;
      this.put([d.x + c * u, d.y + s * u, (r.k0 + r.k1) / 2 / RES], [(r.b - r.a) / 2 / RES, 0.034, (r.k1 - r.k0) / 2 / RES], flat(a), colour, { alone: -1, mask: 1 });
    }
  }

  /** The lights in reach of the picture, each with its shadow row. */
  shine(world, fx, cam) {
    let n = 0;
    const d = this.lightData;
    const add = (x, y, reach, colour, power, angle, half, fill) => {
      if (n >= ROWS || Math.abs(x - cam.x) > cam.hw + reach || Math.abs(y - cam.y) > cam.hh + reach) return;
      fill(this.rows.subarray(n * RAYS, (n + 1) * RAYS));
      const i = n * 12;
      d[i] = x; d[i + 1] = y; d[i + 2] = reach; d[i + 3] = n;
      d[i + 4] = colour[0] * power; d[i + 5] = colour[1] * power; d[i + 6] = colour[2] * power; d[i + 7] = 1;
      d[i + 8] = angle; d[i + 9] = half; d[i + 10] = 0; d[i + 11] = 0;
      n++;
    };
    const cast = (x, y, z, reach) => (row) => outline(world, x, y, z, reach, row);
    for (const p of world.people) {
      if (!p.torch || p.state === 'dead' || (p !== world.player && p.vis < 0.05 && Math.hypot(p.x - cam.x, p.y - cam.y) > cam.hw + 12)) continue;
      const c = Math.cos(p.face), s = Math.sin(p.face);
      add(p.x + c * 0.25, p.y + s * 0.25, 19, [1, 0.96, 0.84], 1.5, p.face, 0.42, cast(p.x + c * 0.25, p.y + s * 0.25, 1.25, 19));
    }
    for (const l of fx.lights) add(l.x, l.y, l.reach, l.colour, (fx.calm ? 0.45 : 1.7) * (1 - l.age / l.life), 0, 9, cast(l.x, l.y, l.z, l.reach));
    let budget = 5;
    const lamps = world.lamps.filter((l) => l.on).sort((a, b) => Math.hypot(a.x - cam.x, a.y - cam.y) - Math.hypot(b.x - cam.x, b.y - cam.y));
    const day = world.sky.daylight;
    for (const l of lamps.slice(0, 30)) {
      const reach = 7.5;
      if (Math.abs(l.x - cam.x) > cam.hw + reach || Math.abs(l.y - cam.y) > cam.hh + reach) continue;
      let row = this.lampRows.get(l.id);
      if (!row || (row.version !== world.sightVersion && budget > 0)) {
        if (row) budget--;
        else this.lampRows.set(l.id, (row = { data: new Float32Array(RAYS) }));
        row.version = world.sightVersion;
        outline(world, l.x, l.y, 1.95, reach, row.data);
      }
      add(l.x, l.y, reach, LAMPS[l.kind] ?? LAMPS.warm, lerp(0.75, 0.08, day) * l.power, 0, 9, (out) => out.set(row.data));
    }
    return n;
  }

  smoke(world, fx) {
    const d = this.puffData;
    let n = 0;
    const add = (x, y, z, size, c, a, glow, seed, long = 0, angle = 0) => {
      if (n >= PUFFS) return;
      d.set([x, y, z, size, c[0], c[1], c[2], a, glow, long > 0 ? angle : seed, long, 0], n * 12);
      n++;
    };
    for (const s of world.smokes) {
      const age = world.time - s.born;
      const r = s.r * (0.28 + 0.72 * Math.sqrt(Math.min(1, age / 2.4)));
      const k = Math.min(1, age / 1.4) * Math.min(1, (s.life - age) / 5) * 0.62;
      const c = s.dark ? [0.1, 0.095, 0.09] : [0.8, 0.81, 0.8];
      for (let i = 0; i < 26; i++) {
        const a = i * 2.399963 + s.seed * 6, q = Math.sqrt((i + 0.5) / 26) * r * 0.86;
        add(s.x + Math.cos(a) * q + Math.sin(world.time * 0.5 + i) * 0.14, s.y + Math.sin(a) * q + Math.cos(world.time * 0.4 + i) * 0.14, 0.7 + (i % 5) * 0.3, r * 0.42, c, k, 0, s.seed + i * 0.13);
      }
    }
    for (const p of fx.puffs) add(p.x, p.y, p.z, p.size, p.colour, p.alpha * (1 - p.age / p.life), p.glow, p.seed);
    // A laser: a thread of light, and a dot where it lands.
    for (const p of world.people) {
      if (!p.held?.f?.laser || !p.hold || p.state === 'dead' || (p !== world.player && p.vis < 0.5)) continue;
      const m = p.hold.muzzle, a = p.hold.yaw, dx = Math.cos(a), dy = Math.sin(a);
      const far = world.seeFar(m[0], m[1], m[2], dx, dy, 0, 26);
      add(m[0] + (dx * far) / 2, m[1] + (dy * far) / 2, m[2], 0.012, [1, 0.1, 0.08], 0.2, 1, 0, far / 2, a);
      add(m[0] + dx * (far - 0.02), m[1] + dy * (far - 0.02), m[2], 0.05, [1, 0.16, 0.1], 0.95, 1, 0.5);
    }
    for (const s of fx.streaks) add(s.x, s.y, s.z, s.w, s.colour, 1 - s.age / s.life, 1, 0, s.l, s.a);
    return n;
  }

  /** The camera, the light and what is seen, for whichever shader is in use. */
  common({ at }, world, cam, sun) {
    const { gl } = this, s = world.sky, me = world.player;
    gl.uniform2f(at.uCam, cam.x, cam.y);
    gl.uniform2f(at.uHalf, cam.hw, cam.hh);
    gl.uniform2i(at.uOrigin, cam.ox, cam.oy);
    gl.uniform2f(at.uMid, cam.mx, cam.my);
    gl.uniform1f(at.uHigh, this.look.high);
    gl.uniform1f(at.uArt, cam.art);
    gl.uniform1f(at.uSoft, this.look.soft ? 1 : 0);
    gl.uniform1i(at.uLight, 3);
    gl.uniform1i(at.uView, 4);
    gl.uniform1i(at.uRoof, 1);
    gl.uniform2f(at.uEye, this.eye[0], this.eye[1]);
    const sight = world.mySight ?? { near: 12, range: 60 };
    gl.uniform4f(at.uSight, me ? Math.atan2(me.aimY - me.y, me.aimX - me.x) : 0, 1.05, sight.near, Math.min(120, sight.range));
    gl.uniform1f(at.uSeeAll, this.seeAll || !me ? 1 : 0);
    gl.uniform3fv(at.uSun, sun.sun);
    gl.uniform3fv(at.uSky, sun.sky);
    gl.uniform3fv(at.uIndoor, sun.indoor);
    gl.uniform4f(at.uFog, sun.sky[0] * 0.95, sun.sky[1] * 0.97, sun.sky[2], s.fog * 0.16 + s.snow * 0.02);
  }

  /** The day's light as plain multipliers of a colour. */
  daylight(s) {
    const d = s.daylight, clear = 1 - s.cloud, low = clamp((0.75 - d) * 1.6, 0, 1);
    const k = lerp(0.2, 0.92, d ** 0.6) - 0.24 * d * clear, sun = 0.5 * d ** 0.6 * clear;
    const angle = s.angle ?? 2.25, high = lerp(0.42, 1.15, d);
    return {
      sky: [k * lerp(0.98, 0.84, low), k * lerp(1, 0.92, low), k * lerp(1.04, 1.14, low)],
      sun: d > 0.12 ? [sun * lerp(1, 1.35, low), sun * lerp(0.97, 0.94, low), sun * lerp(0.86, 0.5, low)] : [0, 0, 0],
      dir: [Math.cos(angle) * Math.cos(high), Math.sin(angle) * Math.cos(high), Math.sin(high)],
      shade: [Math.cos(angle), Math.sin(angle), d > 0.12 && clear > 0.3 ? Math.tan(high) : 0],
      indoor: [0.98, 1, 1.03].map((c) => c * (s.indoors ? lerp(0.24, 0.6, d) : lerp(0.16, 0.74, d ** 0.7))),
    };
  }

  /**
   * Draws one frame. `cam` is { x, y, px }: the middle of the picture and the
   * screen pixels to a voxel. `t` is how far this is between two steps.
   */
  draw(world, fx, cam, hurt = {}, time = 0, t = 1) {
    const { gl, canvas } = this;
    if (gl.isContextLost()) return;
    if (this.of !== world) this.adopt(world);
    this.follow(world);
    // The picture stands on the ground's own grid, a pixel over on each side.
    const { look } = this, art = look.art || cam.px * RES, px = (cam.px * RES) / art;
    const left = cam.x * art - canvas.width / px / 2, low = cam.y * art - canvas.height / px / 2;
    const ox = Math.floor(left), oy = Math.floor(low);
    const w = Math.ceil(canvas.width / px) + 2, h = Math.ceil(canvas.height / px) + 2;
    this.picture.size(w, h);
    const less = look.art ? 1 : 2;
    this.glow.size(w >> less, h >> less);
    const c = { ox, oy, art, mx: cam.x, my: cam.y, x: (ox + w / 2) / art, y: (oy + h / 2) / art, hw: w / art / 2, hh: h / art / 2 };
    const me = world.player;
    if (me) {
      const now = this.between(me, t), lean = me.lean * 0.42;
      this.eye = [now.x + Math.sin(now.face) * lean, now.y - Math.cos(now.face) * lean];
      if (!this.seeAll) outlook(world, this.eye[0], this.eye[1], me.z + eyeHeight(me), Math.hypot(c.hw, c.hh) + Math.hypot(c.x - me.x, c.y - me.y) + 1, this.view);
    } else this.eye = [c.x, c.y];
    const sun = this.daylight(world.sky);
    const lights = this.shine(world, fx, c);
    this.gather(world, fx, c, t);
    const puffs = this.smoke(world, fx);
    this.stats.boxes = this.boxes;
    this.stats.lights = lights;

    gl.bindTexture(gl.TEXTURE_2D, this.viewTex);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, VIEWS, 1, gl.RED, gl.FLOAT, this.view);
    gl.bindTexture(gl.TEXTURE_2D, this.rowTex);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, RAYS, ROWS, gl.RED, gl.FLOAT, this.rows);
    [this.mapTex, this.roofTex, this.marksTex, null, this.viewTex, this.rowTex, this.indexTex, this.brickTex, this.paletteTex, this.floorTex].forEach((tex, i) => {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(i === 6 || i === 7 ? gl.TEXTURE_3D : gl.TEXTURE_2D, tex ?? null);
    });

    // Lights, added up into a small buffer.
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.glow.fbo);
    gl.viewport(0, 0, this.glow.w, this.glow.h);
    gl.disable(gl.DEPTH_TEST);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    if (lights > 0) {
      gl.useProgram(this.lights.p);
      gl.uniform2f(this.lights.at.uCam, c.x, c.y);
      gl.uniform2f(this.lights.at.uHalf, c.hw, c.hh);
      gl.uniform1i(this.lights.at.uRows, 5);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      this.send(this.lightBuf, this.lightData, lights * 12);
      gl.bindVertexArray(this.lightVao);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, lights);
      gl.disable(gl.BLEND);
    }
    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, this.glow.tex);

    gl.bindFramebuffer(gl.FRAMEBUFFER, this.picture.fbo);
    gl.viewport(0, 0, w, h);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.clearDepth(1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const g = look.voxels ? this.voxels : this.ground;
    gl.useProgram(g.p);
    this.common(g, world, c, sun);
    gl.uniform1i(g.at.uMarks, 2);
    gl.uniform2f(g.at.uExtent, world.w, world.h);
    gl.uniform1f(g.at.uWet, world.sky.rain);
    gl.uniform1f(g.at.uSnow, world.sky.snow);
    gl.uniform1f(g.at.uTime, time % 1000);
    if (look.voxels) {
      ['uIndex', 'uBricks', 'uPalette', 'uFloor'].forEach((n, i) => gl.uniform1i(g.at[n], 6 + i));
      gl.uniform3i(g.at.uSize, world.vox.nx, world.vox.ny, world.vox.nz);
      gl.uniform1i(g.at.uBase, world.vox.ground);
      gl.uniform3fv(g.at.uSunDir, sun.dir);
      gl.uniform1f(g.at.uCut, look.cut);
    } else {
      gl.uniform1i(g.at.uMap, 0);
      gl.uniform1f(g.at.uBase, world.vox.ground);
      gl.uniform1f(g.at.uTop, this.plan.top);
      gl.uniform3fv(g.at.uShade, sun.shade);
    }
    gl.bindVertexArray(this.empty);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (this.boxes > 0) {
      gl.useProgram(this.box.p);
      this.common(this.box, world, c, sun);
      this.send(this.boxBuf, this.boxData, this.boxes * 20);
      gl.bindVertexArray(this.boxVao);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 36, this.boxes);
    }
    if (puffs > 0) {
      gl.useProgram(this.puffs.p);
      this.common(this.puffs, world, c, sun);
      this.send(this.puffBuf, this.puffData, puffs * 12);
      gl.bindVertexArray(this.puffVao);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, puffs);
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.disable(gl.DEPTH_TEST);
    const f = this.final, s = world.sky, open = me ? !world.roofed(me.x, me.y) && !s.indoors : true;
    gl.useProgram(f.p);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.picture.tex);
    gl.uniform1i(f.at.uPicture, 0);
    gl.uniform3f(f.at.uPlace, (left - ox) * px, (low - oy) * px, px);
    gl.uniform2i(f.at.uOrigin, ox, oy);
    gl.uniform1f(f.at.uLine, look.line ? 1 : 0);
    gl.uniform1f(f.at.uLevels, look.levels);
    gl.uniform4f(f.at.uGrade, 1.06, s.warmth, s.green, 0);
    gl.uniform4f(f.at.uHurt, hurt.shock ?? 0, hurt.pulse ?? 0, hurt.contrast ? 1.25 : 1, fx.calm ? 0 : fx.flash * 0.35);
    gl.uniform4f(f.at.uAir, open ? s.rain : 0, open ? s.snow : 0, 0, 0);
    gl.uniform1f(f.at.uTime, time % 1000);
    gl.uniform2f(f.at.uPixels, canvas.width, canvas.height);
    gl.bindVertexArray(this.empty);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);
  }

  send(buf, data, n) {
    const { gl } = this;
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, data, 0, n);
  }
}
