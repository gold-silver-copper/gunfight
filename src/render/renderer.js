// Draws a world as pixels: its matter by rays, then everything that moves
// as boxes from above, on one small picture that is enlarged by a whole number.

import { apart, clamp, lerp, turn } from '../core/math.js';
import { spec } from '../data/catalogue.js';
import { COUNT, GROUND_COLOURS, MATERIALS } from '../sim/materials.js';
import { RES } from '../sim/voxels.js';
import { boxes, rotate } from '../sim/bodies.js';
import { drift, spread, thickness } from '../sim/blasts.js';
import { along, leafAngle, sideOf } from '../sim/doors.js';
import { eyeHeight } from '../sim/people.js';
import { BEAM, HALF_BEAM, LAMPLIGHT, outline, outlook, torchAt, torchesFor } from '../sim/sight.js';
import { Target, program, rgb, texture } from './gl.js';
import { BOX_F, BOX_V, FINAL, FULL, LIGHT_F, LIGHT_V, PUFF_F, PUFF_V, voxels } from './shaders.js';
import { Marks, PATCH } from './marks.js';
import { fresh, frame as boneFrame, gun, person, thing, tint } from './figures.js';

const CLEAN = new Uint8Array(PATCH * PATCH * 4);
const VIEWS = 1024, RAYS = 256, ROWS = 40, BOXES = 9000, PUFFS = 1200;
/** Torches drawn at once. */
const TORCHES = 12;
/** The texture unit each sampler reads. */
const UNITS = { uPicture: 0, uRoof: 1, uMarks: 2, uLight: 3, uView: 4, uRows: 5, uIndex: 6, uBricks: 7, uPalette: 8, uFloor: 9 };
/** How high the eye hangs over the ground (m): the lower, the more things lean. */
export const HIGH = 24;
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
    this.stats = { boxes: 0, painted: 0, lights: 0 };
    /** Where everyone and everything was a step ago, to draw between steps. */
    this.was = new WeakMap();
    this.setup();
  }

  setup() {
    const { gl } = this;
    this.grids = new Map();
    this.final = program(gl, FULL, FINAL, 'final', UNITS);
    this.empty = gl.createVertexArray();
    this.solids = this.instanced(program(gl, BOX_V, BOX_F, 'boxes', UNITS), BOXES, 5, 36);
    this.puffs = this.instanced(program(gl, PUFF_V, PUFF_F, 'puffs', UNITS), PUFFS, 3, 6);
    this.lights = this.instanced(program(gl, LIGHT_V, LIGHT_F, 'lights', UNITS), ROWS, 3, 6);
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

  /** A shape of `corners` points drawn up to `most` times, `n` vectors saying how each. */
  instanced(shader, most, n, corners) {
    const { gl } = this, data = new Float32Array(most * n * 4);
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
    return {
      data,
      draw(count, values) {
        if (count === 0) return;
        shader.use(values);
        gl.bindBuffer(gl.ARRAY_BUFFER, buf);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, data, 0, count * n * 4);
        gl.bindVertexArray(vao);
        gl.drawArraysInstanced(gl.TRIANGLES, 0, corners, count);
      },
    };
  }

  /** Runs a program over the whole of what is drawn to. */
  fill(shader, values) {
    const { gl } = this;
    shader.use(values);
    gl.bindVertexArray(this.empty);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  /** Takes on a world: its matter, roofs and marks are sent whole. */
  adopt(world) {
    const { gl } = this;
    for (const t of ['roofTex', 'marksTex', 'floorTex', 'indexTex', 'brickTex']) if (this[t]) { gl.deleteTexture(this[t]); this[t] = null; }
    this.of = world;
    world.paint = [];
    const v = world.vox;
    if (Math.max(v.bx, v.by) > gl.getParameter(gl.MAX_3D_TEXTURE_SIZE)) throw new RangeError('Ground exceeds the 3D texture limit');
    const grid = !v.partial ? 'FIXED' : v.mx >= 0 && v.my >= 0 ? 'MASKED' : 'WRAPPED';
    if (!this.grids.has(grid)) this.grids.set(grid, program(gl, FULL, voxels(grid), 'voxels', UNITS));
    this.voxels = this.grids.get(grid);
    this.indexTex = texture(gl, gl.TEXTURE_3D);
    gl.texStorage3D(gl.TEXTURE_3D, 1, gl.R32I, v.bx, v.by, v.bz);
    this.sendBricks(v);
    v.dirty.clear();
    this.roofTex = texture(gl, gl.TEXTURE_2D);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.R8UI, world.gw, world.gh);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, world.gw, world.gh, gl.RED_INTEGER, gl.UNSIGNED_BYTE, world.roof);
    this.floorTex = texture(gl, gl.TEXTURE_2D);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.R8UI, world.gw, world.gh);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, world.gw, world.gh, gl.RED_INTEGER, gl.UNSIGNED_BYTE, world.ground);
    this.marks = new Marks(world);
    this.marks.all(world);
    this.marksTex = texture(gl, gl.TEXTURE_2D);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, this.marks.w, this.marks.h);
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

  /** A strip arrives in short boxes, each contiguous in the ring. */
  sendBox(world, { x, y, w, h, slots }) {
    const { gl } = this, v = world.vox;
    const at = v.brickAt(x, y, 0);
    x = at % v.bx; y = Math.floor(at / v.bx);
    gl.bindTexture(gl.TEXTURE_3D, this.indexTex);
    gl.pixelStorei(gl.UNPACK_ROW_LENGTH, v.bx);
    gl.pixelStorei(gl.UNPACK_IMAGE_HEIGHT, v.by);
    gl.texSubImage3D(gl.TEXTURE_3D, 0, x, y, 0, w, h, v.bz, gl.RED_INTEGER, gl.INT, v.index, x + y * v.bx);
    gl.pixelStorei(gl.UNPACK_IMAGE_HEIGHT, 0);
    gl.pixelStorei(gl.UNPACK_ROW_LENGTH, world.gw);
    for (const [tex, data] of [[this.floorTex, world.ground], [this.roofTex, world.roof]]) {
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, x * 2, y * 2, w * 2, h * 2, gl.RED_INTEGER, gl.UNSIGNED_BYTE, data, (x + y * world.gw) * 2);
    }
    gl.pixelStorei(gl.UNPACK_ROW_LENGTH, 0);
    gl.bindTexture(gl.TEXTURE_3D, this.brickTex);
    for (const s of slots) gl.texSubImage3D(gl.TEXTURE_3D, 0, (s & 63) * 8, ((s >> 6) & 31) * 8, (s >> 11) * 8, 8, 8, 8, gl.RED_INTEGER, gl.UNSIGNED_BYTE, v.store, s * 512);
    this.marks.clear(x, y, w, h);
  }

  sendMarks() {
    const { gl, marks } = this;
    gl.bindTexture(gl.TEXTURE_2D, this.marksTex);
    gl.pixelStorei(gl.UNPACK_ROW_LENGTH, PATCH);
    for (const page of marks.dirty) {
      const x = page % marks.w, y = Math.floor(page / marks.w);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, x, y, Math.min(PATCH, marks.w - x), Math.min(PATCH, marks.h - y), gl.RGBA, gl.UNSIGNED_BYTE, marks.pages.get(page) ?? CLEAN);
    }
    gl.pixelStorei(gl.UNPACK_ROW_LENGTH, 0);
    marks.dirty.clear();
  }

  /** Paints and sends what changed since the last frame. */
  follow(world) {
    const { dirty } = world.vox;
    this.stats.painted = dirty.size;
    if (world.paint.length) {
      if (world.vox.used > this.slabs * 2048) this.sendBricks(world.vox);
      for (const box of world.paint) {
        if (box.marks) for (const mark of box.marks) this.marks.paint(mark);
        else this.sendBox(world, box);
      }
      world.paint.length = 0;
    }
    if (dirty.size > 0) {
      this.sendSome(world.vox);
      dirty.clear();
    }
    if (this.marks.dirty.size) this.sendMarks();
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
      k.hold = p.hold ? { at: [...p.hold.at], dir: [...p.hold.dir], turn: p.hold.turn, roll: p.hold.roll } : null;
    }
    for (const list of [world.pieces, world.thrown]) for (const p of list) this.was.set(p, { x: p.x, y: p.y, z: p.z, q: p.q });
  }

  /** A person as they are `t` of the way from the last step to this. */
  between(p, t) {
    const k = this.was.get(p);
    // Someone set down elsewhere is not drawn sliding there.
    if (!k || k.x === undefined || apart(k, p) > 1) return { x: p.x, y: p.y, q: p.parts, face: p.face, hold: p.hold };
    const out = { x: lerp(k.x, p.x, t), y: lerp(k.y, p.y, t), face: k.face + turn(k.face, p.face) * t, hold: p.hold };
    out.q = p.parts.map((c, i) => ({ a: mix3(k.q[i].a, c.a, t), b: mix3(k.q[i].b, c.b, t) }));
    if (p.hold && k.hold) out.hold = { at: mix3(k.hold.at, p.hold.at, t), dir: mix3(k.hold.dir, p.hold.dir, t), turn: k.hold.turn + turn(k.hold.turn, p.hold.turn) * t, roll: lerp(k.hold.roll, p.hold.roll, t), muzzle: p.hold.muzzle };
    return out;
  }

  put = (at, half, f, colour, more) => {
    const n = this.boxes;
    if (n >= BOXES) return;
    const { data: d } = this.solids, i = n * 20;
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
      const more = { alone: dead ? -1 : p === me ? 1 : 0, fade, mask: 1 };
      const now = this.between(p, t);
      person(p, now, this.put, more);
      if (p.held && now.hold && !dead) {
        const h = now.hold, l = Math.hypot(...h.dir) || 1, x = [h.dir[0] / l, h.dir[1] / l, h.dir[2] / l], y = [-Math.sin(h.turn), Math.cos(h.turn), 0];
        const z = [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]], c = Math.cos(h.roll), s = Math.sin(h.roll);
        const f = { x, y: y.map((v, i) => v * c + z[i] * s), z: z.map((v, i) => v * c - y[i] * s) };
        this.item(p.hands, h.at, f, more);
        if (p.carry) fresh(p.carry, now.q[5].a, f, this.put, more);
      }
    }
    for (const i of world.items.list.values()) {
      const q = i.place;
      if (!q || q.at !== 'floor' || !near(q.x, q.y)) continue;
      const z = world.nav.levelAt(q.x, q.y), more = { alone: -1, glow: i.loose ? 0.35 : 0, mask: 1 };
      // A gun lies on its side.
      const c = Math.cos(q.a), s = Math.sin(q.a), isGun = spec(i).kind === 'gun';
      this.item(i, [q.x, q.y, isGun ? z + 0.035 : z], isGun ? { x: [c, s, 0], y: [0, 0, 1], z: [s, -c, 0] } : flat(q.a), more);
    }
    for (const d of world.doors) if (!d.gone && near(d.x, d.y, 2)) this.door(d, world.player);
    for (const p of world.pieces) {
      if (!near(p.x, p.y, 3)) continue;
      const at = eased(p), f = { x: rotate(p.q, [1, 0, 0]), y: rotate(p.q, [0, 1, 0]), z: rotate(p.q, [0, 0, 1]) };
      for (const b of (p.boxes ??= boxes(p.cells))) {
        const r = rotate(p.q, [b.x, b.y, b.z]);
        this.put([at.x + r[0], at.y + r[1], at.z + r[2]], [b.sx / 2, b.sy / 2, b.sz / 2], f, tint(MATERIALS[b.m & 127].colours[0]), { alone: -1 });
      }
    }
    for (const i of world.thrown) {
      const at = eased(i), f = boneFrame([Math.cos(i.spin), 0, Math.sin(i.spin)], [0, 0, 0], [0, 1, 0]);
      this.item(i.item, [at.x, at.y, at.z], f, { alone: -1, mask: 1 });
    }
    for (const b of fx.bits) if (near(b.x, b.y, 0)) this.put([b.x, b.y, b.z], [b.size, b.size, b.size], flat(0), b.colour, { alone: -1, glow: b.glow });
    for (const c of fx.cases) if (near(c.x, c.y, 0)) this.put([c.x, c.y, c.z], [c.shell || c.long ? 0.034 : 0.017, 0.017, 0.01], flat(c.a), c.shell ? [0.75, 0.2, 0.15] : [0.93, 0.74, 0.32], { alone: -1, glow: 0.2 });
    for (const l of world.lamps) if (near(l.x, l.y, 0)) this.put([l.x, l.y, l.z], [0.1, 0.04, 0.02], flat(0), l.on ? LAMPS[l.kind] ?? LAMPS.warm : [0.22, 0.22, 0.24], { alone: -1, glow: l.on ? 1 : 0 });
    return this.boxes;
  }

  item(i, at, f, more) {
    (spec(i).kind === 'gun' ? gun : thing)(i, at, f, this.put, more);
  }

  /** A leaf as runs of what is left of it, holes and all. */
  door(d, viewer) {
    if (d.drawn?.version !== d.version) {
      const list = [], open = new Map();
      for (let k = 0; k < d.h; k++) {
        let from = -1;
        for (let i = 0; i <= d.w; i++) {
          const on = i < d.w && d.cells[i + d.w * k] !== 0;
          if (on && from < 0) from = i;
          if (on || from < 0) continue;
          // A run just like the one under it makes that one taller.
          const same = `${from},${i}`, r = open.get(same);
          if (r && r.k1 === k) r.k1 = k + 1;
          else {
            const run = { a: from, b: i, k0: k, k1: k + 1 };
            open.set(same, run);
            list.push(run);
          }
          from = -1;
        }
      }
      d.drawn = { version: d.version, list };
    }
    const a = leafAngle(d), c = Math.cos(a), s = Math.sin(a), colour = tint(MATERIALS[d.m].colours[2]);
    for (const r of d.drawn.list) {
      const u = (r.a + r.b) / 2 / RES;
      this.put([d.x + c * u, d.y + s * u, (r.k0 + r.k1) / 2 / RES], [(r.b - r.a) / 2 / RES, 0.034, (r.k1 - r.k0) / 2 / RES], flat(a), colour, { alone: -1, mask: 1 });
    }
    if (!d.grenade || !viewer || sideOf(d, viewer) !== d.grenade.place.side) return;
    const middle = along(d, 0.5), side = d.grenade.place.side;
    const x = middle.x - s * side * 0.13, y = middle.y + c * side * 0.13;
    const more = { alone: -1, mask: 1, glow: 0.8 };
    this.put([x, y, 1.15], [0.09, 0.085, 0.11], flat(a), tint(spec(d.grenade).colour), more);
    this.put([x, y, 1.27], [0.085, 0.055, 0.02], flat(a), [1, 0.59, 0.1], more);
    this.put([x - c * 0.08, y - s * 0.08, 1.3], [0.04, 0.035, 0.015], flat(a), [1, 1, 0.86], more);
  }

  /** The lights in reach of the picture, each with its shadow row. */
  shine(world, fx, cam) {
    let n = 0;
    const { data: d } = this.lights;
    const add = (x, y, reach, colour, power, angle, half, fill) => {
      if (n >= ROWS || Math.abs(x - cam.x) > cam.hw + reach || Math.abs(y - cam.y) > cam.hh + reach) return;
      fill(this.rows.subarray(n * RAYS, (n + 1) * RAYS));
      const i = n * 12;
      d[i] = x; d[i + 1] = y; d[i + 2] = reach; d[i + 3] = n;
      d[i + 4] = colour[0] * power; d[i + 5] = colour[1] * power; d[i + 6] = colour[2] * power; d[i + 7] = 1;
      d[i + 8] = angle; d[i + 9] = half; d[i + 10] = 0; d[i + 11] = 0;
      n++;
    };
    const cast = (x, y, z, reach, facing, half) => (row) => outline(world, x, y, z, reach, row, facing, half);
    const beam = (p) => {
      const { x, y, z } = torchAt(p);
      // A little wider than it is drawn, for its soft edge.
      add(x, y, BEAM, [1, 0.96, 0.84], 1.5, p.face, HALF_BEAM, cast(x, y, z, BEAM, p.face, HALF_BEAM + 0.1));
    };
    const { on, others } = torchesFor(world, cam, TORCHES), me = world.player;
    // What lights the player comes before all else: lamps, then torches. Of a great many on them at once the nearest will do.
    this.lamps(world, me ? world.lamps.filter((l) => l.on && apart(l, me) < 7) : [], cam, add);
    for (const p of on.slice(0, ROWS / 2)) beam(p);
    for (const l of fx.lights) add(l.x, l.y, l.reach, l.colour, (fx.calm ? 0.45 : 1.7) * (1 - l.age / l.life), 0, 9, cast(l.x, l.y, l.z, l.reach));
    this.lamps(world, world.lamps.filter((l) => l.on && !(me && apart(l, me) < 7)).sort((a, b) => apart(a, cam) - apart(b, cam)).slice(0, 30), cam, add);
    // A crowd's torches come last, and not all of them: they would leave no room for anything else.
    for (const p of others) beam(p);
    return n;
  }

  /** Lamps, each with the shadows kept for it, worked out afresh a few at a time. */
  lamps(world, lamps, cam, add) {
    const day = world.sky.daylight;
    let budget = 5;
    for (const l of lamps) {
      const reach = 7.5;
      if (Math.abs(l.x - cam.x) > cam.hw + reach || Math.abs(l.y - cam.y) > cam.hh + reach) continue;
      let row = this.lampRows.get(l.id);
      if (!row || (row.version !== world.sightVersion && budget > 0)) {
        if (row) budget--;
        else this.lampRows.set(l.id, (row = { data: new Float32Array(RAYS) }));
        row.version = world.sightVersion;
        outline(world, l.x, l.y, LAMPLIGHT, reach, row.data);
      }
      add(l.x, l.y, reach, LAMPS[l.kind] ?? LAMPS.warm, lerp(0.75, 0.08, day) * l.power, 0, 9, (out) => out.set(row.data));
    }
  }

  smoke(world, fx) {
    const { data: d } = this.puffs;
    let n = 0;
    const add = (x, y, z, size, c, a, glow, seed, long = 0, angle = 0) => {
      if (n >= PUFFS) return;
      d.set([x, y, z, size, c[0], c[1], c[2], a, glow, long > 0 ? angle : seed, long, 0], n * 12);
      n++;
    };
    for (const s of world.smokes) {
      const age = world.time - s.born;
      const r = spread(s, age);
      const k = thickness(s, age);
      if (s.dust) {
        const colours = MATERIALS[s.dust].colours.map((hex) => mix3(tint(hex), [0.95, 0.87, 0.74], 0.34));
        const x = s.x + drift(s, age);
        // Small sunlit curls over a darker centre. The outer ones thin first.
        for (let i = 0; i < 36; i++) {
          const a = i * 2.399963 + s.seed * 6, edge = Math.sqrt(i / 36);
          const q = r * edge * (0.87 + 0.13 * Math.sin(i * 7 + age));
          const size = r * (0.52 - 0.28 * edge + 0.09 * Math.cos(i * 4));
          const z = 0.55 + (i % 5) * 0.29 + age * 0.1;
          add(x + Math.cos(a) * q, s.y + Math.sin(a) * q, z, size, colours[i % 3], k * (0.96 - 0.49 * edge), 0, s.seed);
        }
        continue;
      }
      const c = s.dark ? [0.1, 0.095, 0.09] : [0.8, 0.81, 0.8];
      for (let i = 0; i < 26; i++) {
        const a = i * 2.399963 + s.seed * 6, q = Math.sqrt((i + 0.5) / 26) * r * 0.86;
        add(s.x + Math.cos(a) * q + Math.sin(world.time * 0.5 + i) * 0.14, s.y + Math.sin(a) * q + Math.cos(world.time * 0.4 + i) * 0.14, 0.7 + (i % 5) * 0.3, r * 0.42, c, k * 0.62, 0, s.seed + i * 0.13);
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

  /** The camera, the light and what is seen: what every pass but the last asks. */
  common(world, cam, sun) {
    const s = world.sky, me = world.player, sight = world.mySight ?? { near: 12, range: 60 };
    return {
      uLow: [world.vox.x0, world.vox.y0], uLimit: [world.vox.x1, world.vox.y1],
      uSpan: [world.vox.bx, world.vox.by], uBlock: [Math.floor(world.x / world.w) * world.vox.bx, Math.floor(world.y / world.h) * world.vox.by],
      uCam: [cam.x, cam.y], uHalf: [cam.hw, cam.hh], uOrigin: [cam.ox, cam.oy], uMid: [cam.mx, cam.my], uHigh: cam.high, uFine: cam.fine, uEye: this.eye,
      uSight: [me ? Math.atan2(me.aimY - me.y, me.aimX - me.x) : 0, 1.05, sight.near, sight.range], uSeeAll: this.seeAll || !me ? 1 : 0,
      uSun: sun.sun, uSky: sun.sky, uIndoor: sun.indoor, uFog: [sun.sky[0] * 0.95, sun.sky[1] * 0.97, sun.sky[2], s.fog * 0.16 + s.snow * 0.02],
    };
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
      indoor: [0.98, 1, 1.03].map((c) => c * (s.indoors ? lerp(0.24, 0.6, d) : lerp(0.16, 0.74, d ** 0.7))),
    };
  }

  /**
   * Draws one frame. `cam` is { x, y, px, high, dpr }: the middle of the picture,
   * the screen pixels to a voxel, how high the eye is, and the screen's pixels to the page's. `t` is how far this is between two steps.
   */
  draw(world, fx, cam, contrast = false, time = 0, t = 1) {
    const { gl, canvas } = this;
    if (gl.isContextLost()) return;
    if (this.of !== world) this.adopt(world);
    this.follow(world);
    // The picture stands on the ground's own grid, a pixel over on each side.
    // Its pixels are whole ones of the screen, as near to a voxel as that goes; so many of them make a metre.
    const px = Math.max(cam.dpr > 1.5 ? 2 : 1, Math.ceil(cam.px - 0.25)), fine = (RES * cam.px) / px;
    const left = cam.x * fine - canvas.width / px / 2, low = cam.y * fine - canvas.height / px / 2;
    const ox = Math.floor(left), oy = Math.floor(low);
    const w = Math.ceil(canvas.width / px) + 2, h = Math.ceil(canvas.height / px) + 2;
    this.picture.size(w, h);
    this.glow.size(w >> 1, h >> 1);
    const c = { ox, oy, fine, high: cam.high, mx: cam.x, my: cam.y, x: (ox + w / 2) / fine, y: (oy + h / 2) / fine, hw: w / fine / 2, hh: h / fine / 2 };
    const me = world.player;
    if (me) {
      const now = this.between(me, t), lean = me.lean * 0.42;
      this.eye = [now.x + Math.sin(now.face) * lean, now.y - Math.cos(now.face) * lean];
      if (!this.seeAll) outlook(world, this.eye[0], this.eye[1], me.z + eyeHeight(me), Math.hypot(c.hw, c.hh) + apart(c, me) + 1, this.view);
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
    [null, this.roofTex, this.marksTex, null, this.viewTex, this.rowTex, this.indexTex, this.brickTex, this.paletteTex, this.floorTex].forEach((tex, i) => {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(i === 6 || i === 7 ? gl.TEXTURE_3D : gl.TEXTURE_2D, tex ?? null);
    });

    // Lights, added up into a small buffer.
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.glow.fbo);
    gl.viewport(0, 0, this.glow.w, this.glow.h);
    gl.disable(gl.DEPTH_TEST);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    const shared = this.common(world, c, sun);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    this.lights.draw(lights, shared);
    gl.disable(gl.BLEND);
    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, this.glow.tex);

    gl.bindFramebuffer(gl.FRAMEBUFFER, this.picture.fbo);
    gl.viewport(0, 0, w, h);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.clearDepth(1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const { sky: s, vox } = world;
    this.fill(this.voxels, { ...shared, uWet: s.rain, uSnow: s.snow, uTime: time % 1000, uHeight: vox.nz, uBase: vox.ground, uSunDir: sun.dir });
    this.solids.draw(this.boxes, shared);
    this.puffs.draw(puffs, shared);

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.disable(gl.DEPTH_TEST);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.picture.tex);
    const open = me && (world.roofed(me.x, me.y) || s.indoors) ? 0 : 1;
    this.fill(this.final, {
      uPlace: [(left - ox) * px, (low - oy) * px, px], uGrade: [1.06, s.warmth, s.green, contrast ? 1.25 : 1], uAir: [open * s.rain, open * s.snow, 0, 0], uTime: time % 1000,
    });
    gl.bindVertexArray(null);
  }
}
