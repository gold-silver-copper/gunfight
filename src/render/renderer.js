// Draws a world: the light buffer, the matter by rays, boxes and puffs over
// it, then one pass that grades and enlarges the picture.

import { clamp, lerp } from '../core/math.js';
import { ITEMS } from '../data/catalogue.js';
import { COUNT, GROUND_COLOURS, MATERIALS } from '../sim/materials.js';
import { RES, TOP } from '../sim/voxels.js';
import { boxes, rotate } from '../sim/bodies.js';
import { leafAngle } from '../sim/doors.js';
import { eyeHeight } from '../sim/people.js';
import { outline } from '../sim/sight.js';
import { Target, program, rgb, texture } from './gl.js';
import { BLOOM, BOX_F, BOX_V, FINAL, FULL, LIGHT_F, LIGHT_V, PUFF_F, PUFF_V, SHADE_F, SHADE_V, WORLD } from './shaders.js';
import { Marks, PER_M } from './marks.js';
import { frame as boneFrame, gun, person, thing, tint } from './figures.js';

const VIEWS = 1024, RAYS = 256, ROWS = 40, BOXES = 24000, PUFFS = 1200;
/** How high over the ground the camera hangs (m). */
export const HIGH = 24;
const LAMPS = { warm: [1, 0.72, 0.42], cool: [0.72, 0.9, 1], red: [1, 0.25, 0.18] };

export class Renderer {
  constructor(canvas) {
    const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, powerPreference: 'high-performance', preserveDrawingBuffer: false });
    if (!gl) throw new Error('This browser has no WebGL2, which the picture needs.');
    this.canvas = canvas;
    this.gl = gl;
    /** 0 plain, 1 sun shadows, 2 long ones and bloom, 3 shaded corners too. */
    this.quality = 3;
    this.scale = 1;
    this.seeAll = false;
    this.stats = { boxes: 0, bricks: 0, lights: 0 };
    this.setup();
  }

  setup() {
    const { gl } = this;
    this.world3 = program(gl, FULL, WORLD, 'world');
    this.box = program(gl, BOX_V, BOX_F, 'boxes');
    this.puffs = program(gl, PUFF_V, PUFF_F, 'puffs');
    this.lights = program(gl, LIGHT_V, LIGHT_F, 'lights');
    this.shade = program(gl, SHADE_V, SHADE_F, 'shadows');
    this.bloom = program(gl, FULL, BLOOM, 'bloom');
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
    this.haze = [new Target(gl, gl.LINEAR, false), new Target(gl, gl.LINEAR, false)];
    this.view = new Float32Array(VIEWS);
    this.viewTex = texture(gl, gl.TEXTURE_2D);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32F, VIEWS, 1, 0, gl.RED, gl.FLOAT, this.view);
    this.rows = new Float32Array(RAYS * ROWS);
    this.rowTex = texture(gl, gl.TEXTURE_2D);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32F, RAYS, ROWS, 0, gl.RED, gl.FLOAT, this.rows);
    this.palette();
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

  palette() {
    const { gl } = this;
    const data = new Uint8Array(128 * 7 * 4);
    const put = (x, y, c, a = 255) => data.set([c[0] * 255, c[1] * 255, c[2] * 255, a], (x + 128 * y) * 4);
    for (let i = 1; i < COUNT; i++) {
      const m = MATERIALS[i];
      m.colours.forEach((c, k) => put(i, k, rgb(c).map((v) => v ** 1.35)));
      put(i, 3, [m.shine, m.glow, m.clear ? 1 : 0], m.pattern);
    }
    GROUND_COLOURS.forEach((g, i) => g.forEach((c, k) => put(i, 4 + k, rgb(c).map((v) => v ** 1.35))));
    this.paletteTex = texture(gl, gl.TEXTURE_2D);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 128, 7, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
  }

  /** Takes on a world: its matter, ground and marks are sent whole. */
  adopt(world) {
    const { gl } = this;
    for (const t of ['indexTex', 'brickTex', 'groundTex', 'marksTex', 'nearTex']) if (this[t]) gl.deleteTexture(this[t]);
    this.of = world;
    const v = world.vox;
    this.indexTex = texture(gl, gl.TEXTURE_3D);
    gl.texStorage3D(gl.TEXTURE_3D, 1, gl.R32I, v.bx, v.by, v.bz);
    this.brickTex = null;
    this.sendBricks(v);
    v.dirty.clear();
    this.groundTex = texture(gl, gl.TEXTURE_2D);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RG8UI, world.gw, world.gh);
    this.groundSeen = -1;
    this.marks = new Marks(world.w, world.h);
    this.marks.all(world);
    this.marksTex = texture(gl, gl.TEXTURE_2D);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, this.marks.w, this.marks.h);
    this.marks.dirty = [0, 0, this.marks.w - 1, this.marks.h - 1];
    this.nearTex = texture(gl, gl.TEXTURE_2D, gl.LINEAR);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.R8, world.nav.fw, world.nav.fh);
    this.nearSeen = -1;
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

  /** Sends what changed since the last frame. */
  follow(world) {
    const { gl } = this, v = world.vox;
    this.stats.bricks = v.dirty.size;
    if (v.dirty.size > 3000 || v.used > this.slabs * 2048) this.sendBricks(v);
    else if (v.dirty.size > 0) {
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      const one = new Int32Array(1);
      for (const b of v.dirty) {
        const s = v.index[b];
        one[0] = s;
        gl.bindTexture(gl.TEXTURE_3D, this.indexTex);
        gl.texSubImage3D(gl.TEXTURE_3D, 0, b % v.bx, ((b / v.bx) | 0) % v.by, (b / (v.bx * v.by)) | 0, 1, 1, 1, gl.RED_INTEGER, gl.INT, one);
        if (s <= 0) continue;
        gl.bindTexture(gl.TEXTURE_3D, this.brickTex);
        gl.texSubImage3D(gl.TEXTURE_3D, 0, (s & 63) * 8, ((s >> 6) & 31) * 8, (s >> 11) * 8, 8, 8, 8, gl.RED_INTEGER, gl.UNSIGNED_BYTE, v.store.subarray(s * 512, s * 512 + 512));
      }
    }
    v.dirty.clear();
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    if (this.groundSeen !== world.groundVersion) {
      this.groundSeen = world.groundVersion;
      const both = new Uint8Array(world.ground.length * 2);
      for (let i = 0; i < world.ground.length; i++) { both[i * 2] = world.ground[i]; both[i * 2 + 1] = world.roof[i]; }
      gl.bindTexture(gl.TEXTURE_2D, this.groundTex);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, world.gw, world.gh, gl.RG_INTEGER, gl.UNSIGNED_BYTE, both);
    }
    const m = this.marks;
    if (m.dirty) {
      const [x0, y0, x1, y1] = m.dirty, w = x1 - x0 + 1, h = y1 - y0 + 1;
      if (w > 0 && h > 0) {
        gl.bindTexture(gl.TEXTURE_2D, this.marksTex);
        gl.pixelStorei(gl.UNPACK_ROW_LENGTH, m.w);
        gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, x0);
        gl.pixelStorei(gl.UNPACK_SKIP_ROWS, y0);
        gl.texSubImage2D(gl.TEXTURE_2D, 0, x0, y0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, m.data);
        gl.pixelStorei(gl.UNPACK_ROW_LENGTH, 0);
        gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, 0);
        gl.pixelStorei(gl.UNPACK_SKIP_ROWS, 0);
      }
      m.dirty = null;
    }
    if (this.nearSeen !== world.nav.version) {
      this.nearSeen = world.nav.version;
      this.sendNear(world.nav);
    }
  }

  /** How closed in each place is: the soft dark at the foot of things. */
  sendNear(nav) {
    const { fw, fh, fine } = nav;
    const a = new Float32Array(fw * fh), b = new Uint8Array(fw * fh);
    for (let y = 0; y < fh; y++) for (let x = 1; x < fw - 1; x++) {
      const i = x + fw * y;
      a[i] = (fine[i - 1] > 0 ? 1 : 0) + (fine[i] > 0 ? 1.4 : 0) + (fine[i + 1] > 0 ? 1 : 0);
    }
    for (let y = 1; y < fh - 1; y++) for (let x = 0; x < fw; x++) {
      const i = x + fw * y;
      b[i] = Math.min(255, (a[i - fw] + a[i] * 1.4 + a[i + fw]) * 28);
    }
    const { gl } = this;
    gl.bindTexture(gl.TEXTURE_2D, this.nearTex);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, fw, fh, gl.RED, gl.UNSIGNED_BYTE, b);
  }

  put = (at, half, f, colour, more) => {
    const n = this.boxes;
    if (n >= BOXES) return;
    const d = this.boxData, i = n * 20;
    d[i] = at[0]; d[i + 1] = at[1]; d[i + 2] = at[2]; d[i + 3] = more?.glow ?? 0;
    d[i + 4] = half[0]; d[i + 5] = half[1]; d[i + 6] = half[2]; d[i + 7] = more?.alone ?? 0;
    d[i + 8] = f.x[0]; d[i + 9] = f.x[1]; d[i + 10] = f.x[2]; d[i + 11] = more?.pattern ?? 0;
    d[i + 12] = f.z[0]; d[i + 13] = f.z[1]; d[i + 14] = f.z[2]; d[i + 15] = more?.fade ?? 1;
    d[i + 16] = 1.22 * colour[0] ** 1.35; d[i + 17] = 1.22 * colour[1] ** 1.35; d[i + 18] = 1.22 * colour[2] ** 1.35; d[i + 19] = 1;
    this.boxes = n + 1;
  };

  /** Everything that moves, as boxes. */
  gather(world, fx, cam) {
    this.boxes = 0;
    const me = world.player;
    const near = (x, y, m = 1.5) => Math.abs(x - cam.x) < cam.hw + m && Math.abs(y - cam.y) < cam.hh + m;
    const flat = (a) => ({ x: [Math.cos(a), Math.sin(a), 0], y: [-Math.sin(a), Math.cos(a), 0], z: [0, 0, 1] });
    for (const p of world.people) {
      if (!near(p.x, p.y, 2)) continue;
      const dead = p.state === 'dead';
      const fade = p === me || this.seeAll || dead ? 1 : p.vis;
      if (fade < 0.02) continue;
      // The dead lie in the world, so sight decides pixel by pixel.
      const more = { alone: dead ? -1 : p === me ? 1 : 0, fade, glow: p.quarry && !dead ? 0.1 : 0 };
      person(world, p, this.put, more);
      if (p.held && p.hold && !dead) {
        const item = world.items.get(p.held.item);
        if (item) {
          const h = p.hold, x = h.dir, y = [-Math.sin(h.yaw), Math.cos(h.yaw), 0];
          const f = { x, y, z: [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]] };
          (ITEMS.get(item.def).kind === 'gun' ? gun : thing)(world, item, h.at, f, this.put, more);
        }
      }
      // A slung gun shows across the back.
      for (const n of [0, 1]) {
        const item = p.slots[n] && !p.ragdoll ? world.items.get(p.slots[n]) : null;
        if (!item) continue;
        const c = Math.cos(p.face), s = Math.sin(p.face), t = p.parts[1].b;
        const back = p.worn.pack ? 0.33 : 0.17;
        gun(world, item, [t[0] - c * back - s * 0.12, t[1] - s * back + c * 0.12, t[2] - 0.12 - n * 0.05], { x: [s * 0.8, -c * 0.8, 0.6], y: [c, s, 0], z: [-s * 0.6, c * 0.6, 0.8] }, this.put, more);
      }
    }
    for (const i of world.items.list.values()) {
      const q = i.place;
      if (!q || q.at !== 'floor' || !near(q.x, q.y)) continue;
      const d = ITEMS.get(i.def), z = world.nav.levelAt(q.x, q.y);
      const more = { alone: -1, glow: i.loose ? 0.06 : 0 };
      if (d.kind === 'gun') {
        const c = Math.cos(q.a), s = Math.sin(q.a);
        gun(world, i, [q.x, q.y, z + 0.035], { x: [c, s, 0], y: [0, 0, 1], z: [s, -c, 0] }, this.put, more);
      } else thing(world, i, [q.x, q.y, z], flat(q.a), this.put, more);
    }
    for (const d of world.doors) {
      if (d.gone || !near(d.x, d.y, 2)) continue;
      this.door(d);
    }
    for (const p of world.pieces) {
      if (!near(p.x, p.y, 3)) continue;
      const f = { x: rotate(p.q, [1, 0, 0]), y: rotate(p.q, [0, 1, 0]), z: rotate(p.q, [0, 0, 1]) };
      for (const b of (p.boxes ??= boxes(p.cells))) {
        const r = rotate(p.q, [b.x, b.y, b.z]);
        this.put([p.x + r[0], p.y + r[1], p.z + r[2]], [b.sx / 2, b.sy / 2, b.sz / 2], f, tint(MATERIALS[b.m & 127].colours[(Math.round(b.y * RES) & 3) === 0 ? 1 : 0]), { alone: -1 });
      }
    }
    for (const t of world.thrown) {
      const item = world.items.get(t.item);
      if (!item) continue;
      const f = boneFrame([Math.cos(t.spin), 0, Math.sin(t.spin)], [0, 0, 0], [0, 1, 0]);
      (ITEMS.get(t.def).kind === 'gun' ? gun : thing)(world, item, [t.x, t.y, t.z], f, this.put, { alone: -1 });
    }
    for (const b of fx.bits) if (near(b.x, b.y, 0)) this.put([b.x, b.y, b.z], [b.size, b.size, b.size * 0.7], flat(b.a), b.colour, { alone: -1, glow: b.glow });
    for (const c of fx.cases) if (near(c.x, c.y, 0)) this.put([c.x, c.y, c.z], [c.shell ? 0.03 : c.long ? 0.022 : 0.012, c.shell ? 0.01 : 0.006, 0.006], flat(c.a), c.shell ? [0.62, 0.16, 0.12] : [0.8, 0.62, 0.26], { alone: -1, glow: 0.05 });
    // Lamps hang where they are, lit or broken.
    for (const l of world.lamps) if (near(l.x, l.y, 0)) this.put([l.x, l.y, l.z], [0.13, 0.05, 0.02], flat(0), l.on ? LAMPS[l.kind] ?? LAMPS.warm : [0.16, 0.16, 0.17], { alone: -1, glow: l.on ? 1.1 : 0 });
    return this.boxes;
  }

  /** A leaf as runs of its remaining cells. */
  door(d) {
    if (d.drawn?.version !== d.version) {
      const list = [];
      for (let k = 0; k < d.h; k += 1) {
        let from = -1;
        for (let i = 0; i <= d.w; i++) {
          const on = i < d.w && d.cells[i + d.w * k] !== 0;
          if (on && from < 0) from = i;
          if (!on && from >= 0) {
            const last = list[list.length - 1];
            if (last && last.a === from && last.b === i && last.k1 === k) last.k1 = k + 1;
            else list.push({ a: from, b: i, k0: k, k1: k + 1 });
            from = -1;
          }
        }
      }
      d.drawn = { version: d.version, list };
    }
    const a = leafAngle(d), c = Math.cos(a), s = Math.sin(a);
    const f = { x: [c, s, 0], y: [-s, c, 0], z: [0, 0, 1] };
    const colour = tint(MATERIALS[d.m].colours[0]);
    for (const r of d.drawn.list) {
      const u = (r.a + r.b) / 2 / RES;
      this.put([d.x + c * u, d.y + s * u, (r.k0 + r.k1) / 2 / RES], [(r.b - r.a) / 2 / RES, d.thick / 2, (r.k1 - r.k0) / 2 / RES], f, colour, { alone: -1, pattern: 0 });
    }
    if (d.lost < d.w * d.h * 0.1) {
      const u = d.length - 0.09;
      for (const side of [-1, 1]) this.put([d.x + c * u - s * side * 0.04, d.y + s * u + c * side * 0.04, 1], [0.035, 0.022, 0.015], f, [0.6, 0.58, 0.5], { alone: -1 });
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
      add(l.x, l.y, reach, LAMPS[l.kind] ?? LAMPS.warm, lerp(0.95, 0.24, day) * l.power, 0, 9, (out) => out.set(row.data));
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
    for (const t of world.rounds) {
      const [x, y, z] = t.trail;
      const l = Math.hypot(t.x - x, t.y - y);
      if (l < 0.4) continue;
      const long = Math.min(l / 2, t.tracer ? 2.6 : 1.3), a = Math.atan2(t.y - y, t.x - x);
      add(t.x - Math.cos(a) * long, t.y - Math.sin(a) * long, (t.z + z) / 2, t.tracer ? 0.03 : 0.016, t.tracer ? [1, 0.6, 0.25] : [1, 0.93, 0.76], t.tracer ? 0.95 : 0.5, 1, 0, long, a);
    }
    return n;
  }

  /** The camera, the light and what is seen, for whichever shader is in use. */
  common({ at }, world, cam, sun) {
    const { gl } = this;
    const s = world.sky, me = world.player;
    gl.uniform2f(at.uCam, cam.x, cam.y);
    gl.uniform1f(at.uHigh, HIGH);
    gl.uniform2f(at.uHalf, cam.hw, cam.hh);
    gl.uniform1i(at.uLight, 5);
    gl.uniform1i(at.uView, 6);
    const [ex, ey] = this.eye;
    gl.uniform3f(at.uEye, ex, ey, 1.6);
    const sight = world.mySight ?? { near: 12, range: 60 };
    const look = me ? Math.atan2(me.aimY - me.y, me.aimX - me.x) : 0;
    gl.uniform4f(at.uSight, look, 1.05, sight.near, Math.min(120, sight.range));
    gl.uniform1f(at.uSeeAll, this.seeAll || !me ? 1 : 0);
    gl.uniform3fv(at.uSunDir, sun.dir);
    gl.uniform3fv(at.uSun, sun.sun);
    gl.uniform3fv(at.uSky, sun.sky);
    gl.uniform3fv(at.uIndoor, sun.indoor);
    gl.uniform4f(at.uFog, sun.sky[0] * 0.92, sun.sky[1] * 0.94, sun.sky[2] * 0.96, s.fog * 0.16 + s.snow * 0.03 + s.rain * 0.008);
  }

  daylight(s) {
    const d = s.daylight, clear = 1 - s.cloud;
    const low = clamp(1 - d, 0, 1);
    const angle = s.angle ?? 2.25;
    const high = lerp(0.42, 1.15, d);
    const dir = [Math.cos(angle) * Math.cos(high), Math.sin(angle) * Math.cos(high), Math.sin(high)];
    const amb = lerp(0.04, 0.62, d ** 0.55) * lerp(1.42, 0.96, clear);
    const sky = [amb * lerp(0.86, 1, d), amb * lerp(0.94, 1, d), amb * lerp(1.25, 1.02, d)];
    const k = 1.05 * d ** 0.8 * clear;
    const sun = [k * lerp(1.15, 1, 1 - low), k * lerp(0.7, 0.93, 1 - low), k * lerp(0.42, 0.8, 1 - low)];
    const ind = s.indoors ? lerp(0.05, 0.4, d) : lerp(0.025, 0.36, d ** 0.7);
    return { dir, sky, sun, indoor: [ind * 0.98, ind, ind * 1.04] };
  }

  /**
   * Draws one frame. `cam` is { x, y, ppm }: the middle and the picture's
   * pixels a metre at the ground. `hurt` is { shock, pulse, contrast }.
   */
  draw(world, fx, cam, hurt = {}, time = 0) {
    const { gl } = this;
    if (gl.isContextLost()) return;
    if (this.of !== world) this.adopt(world);
    this.follow(world);
    const w = Math.max(8, Math.ceil(this.canvas.width / this.scale)), h = Math.max(8, Math.ceil(this.canvas.height / this.scale));
    this.picture.size(w, h);
    this.glow.size(Math.max(8, w >> 2), Math.max(8, h >> 2));
    const c = { x: cam.x, y: cam.y, hw: (w * this.scale) / cam.ppm / 2, hh: (h * this.scale) / cam.ppm / 2 };
    const me = world.player;
    const lean = me ? me.lean * 0.42 : 0;
    this.eye = me ? [me.x + Math.sin(me.face) * lean, me.y - Math.cos(me.face) * lean] : [c.x, c.y];
    if (me && !this.seeAll) outline(world, this.eye[0], this.eye[1], me.z + eyeHeight(me), Math.hypot(c.hw, c.hh) + Math.hypot(cam.x - me.x, cam.y - me.y) + 1, this.view);
    const sun = this.daylight(world.sky);
    const lights = this.shine(world, fx, c);
    this.gather(world, fx, c);
    const puffs = this.smoke(world, fx);
    this.stats.boxes = this.boxes;
    this.stats.lights = lights;

    gl.bindTexture(gl.TEXTURE_2D, this.viewTex);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, VIEWS, 1, gl.RED, gl.FLOAT, this.view);
    gl.bindTexture(gl.TEXTURE_2D, this.rowTex);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, RAYS, ROWS, gl.RED, gl.FLOAT, this.rows);
    const units = [[gl.TEXTURE_3D, this.indexTex], [gl.TEXTURE_3D, this.brickTex], [gl.TEXTURE_2D, this.paletteTex], [gl.TEXTURE_2D, this.groundTex], [gl.TEXTURE_2D, this.marksTex], [gl.TEXTURE_2D, null], [gl.TEXTURE_2D, this.viewTex], [gl.TEXTURE_2D, this.nearTex], [gl.TEXTURE_2D, this.rowTex]];
    units.forEach(([target, tex], i) => {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(target, tex);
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
      gl.uniform1i(this.lights.at.uRows, 8);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      this.send(this.lightBuf, this.lightData, lights * 12);
      gl.bindVertexArray(this.lightVao);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, lights);
      gl.disable(gl.BLEND);
    }
    gl.activeTexture(gl.TEXTURE5);
    gl.bindTexture(gl.TEXTURE_2D, this.glow.tex);

    // The matter, a ray a pixel.
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.picture.fbo);
    gl.viewport(0, 0, w, h);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.clearDepth(1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const wp = this.world3;
    gl.useProgram(wp.p);
    this.common(wp, world, c, sun);
    ['uIndex', 'uBricks', 'uPalette', 'uGround', 'uMarks'].forEach((n, i) => gl.uniform1i(wp.at[n], i));
    gl.uniform1i(wp.at.uNear, 7);
    gl.uniform3i(wp.at.uSize, world.vox.nx, world.vox.ny, world.vox.nz);
    gl.uniform1i(wp.at.uBase, world.vox.ground);
    gl.uniform1i(wp.at.uQuality, this.quality);
    gl.uniform1f(wp.at.uTime, time % 1000);
    gl.uniform1f(wp.at.uWet, world.sky.rain);
    gl.uniform1f(wp.at.uSnow, world.sky.snow);
    gl.uniform2f(wp.at.uExtent, world.w, world.h);
    gl.bindVertexArray(this.empty);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    if (this.boxes > 0) {
      this.send(this.boxBuf, this.boxData, this.boxes * 20);
      const strong = sun.sun[0] + sun.sun[1] + sun.sun[2], all = strong + sun.sky[0] + sun.sky[1] + sun.sky[2];
      if (this.quality > 0 && strong > 0.12) {
        const sh = this.shade;
        gl.useProgram(sh.p);
        gl.uniform2f(sh.at.uCam, c.x, c.y);
        gl.uniform1f(sh.at.uHigh, HIGH);
        gl.uniform2f(sh.at.uHalf, c.hw, c.hh);
        gl.uniform3fv(sh.at.uSunDir, sun.dir);
        gl.uniform1f(sh.at.uDeep, Math.min(0.72, (strong * sun.dir[2]) / all));
        ['uIndex', 'uBricks', 'uPalette', 'uGround'].forEach((n, i) => gl.uniform1i(sh.at[n], i));
        gl.uniform3i(sh.at.uSize, world.vox.nx, world.vox.ny, world.vox.nz);
        gl.uniform1i(sh.at.uBase, world.vox.ground);
        gl.bindVertexArray(this.boxVao);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        // Boxes that overlap darken a place once: the first to reach it wins.
        gl.depthFunc(gl.LESS);
        gl.drawArraysInstanced(gl.TRIANGLES, 0, 36, this.boxes);
        gl.depthFunc(gl.LEQUAL);
        gl.disable(gl.BLEND);
      }
      gl.useProgram(this.box.p);
      this.common(this.box, world, c, sun);
      gl.uniform1i(this.box.at.uGround, 3);
      gl.bindVertexArray(this.boxVao);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 36, this.boxes);
    }
    if (puffs > 0) {
      gl.useProgram(this.puffs.p);
      this.common(this.puffs, world, c, sun);
      this.send(this.puffBuf, this.puffData, puffs * 12);
      gl.bindVertexArray(this.puffVao);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, puffs);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
    }

    gl.disable(gl.DEPTH_TEST);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_3D, null);
    if (this.quality > 1) {
      const [a, b] = this.haze, bw = Math.max(8, w >> 2), bh = Math.max(8, h >> 2);
      a.size(bw, bh);
      b.size(bw, bh);
      gl.useProgram(this.bloom.p);
      gl.uniform1i(this.bloom.at.uPicture, 0);
      gl.viewport(0, 0, bw, bh);
      gl.bindVertexArray(this.empty);
      for (const [from, to, sx, sy, first] of [[this.picture, a, 1 / w, 0, 1], [a, b, 0, 1 / bh, 0], [b, a, 1.6 / bw, 0, 0]]) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, to.fbo);
        gl.bindTexture(gl.TEXTURE_2D, from.tex);
        gl.uniform2f(this.bloom.at.uStep, sx * (first ? 2 : 1), sy);
        gl.uniform1f(this.bloom.at.uFirst, first);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    const f = this.final;
    gl.useProgram(f.p);
    gl.bindTexture(gl.TEXTURE_2D, this.picture.tex);
    gl.uniform1i(f.at.uPicture, 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_3D, null);
    gl.bindTexture(gl.TEXTURE_2D, this.quality > 1 ? this.haze[0].tex : null);
    gl.uniform1i(f.at.uBloom, 1);
    gl.uniform1f(f.at.uGlow, this.quality > 1 && !fx.calm ? 0.85 : 0);
    gl.activeTexture(gl.TEXTURE0);
    const s = world.sky, open = me ? !world.roofed(me.x, me.y) && !s.indoors : true;
    gl.uniform4f(f.at.uGrade, 1.2 * (hurt.bright ?? 1), s.warmth, s.green, hurt.contrast ? 1.12 : 0.96);
    gl.uniform4f(f.at.uHurt, hurt.shock ?? 0, hurt.pulse ?? 0, hurt.contrast ? 0.94 : 1, fx.calm ? 0 : fx.flash * 0.5);
    gl.uniform4f(f.at.uAir, open ? s.rain : 0, open ? s.snow : 0, 0, 0);
    gl.uniform1f(f.at.uTime, time % 1000);
    gl.uniform2f(f.at.uPixels, this.canvas.width, this.canvas.height);
    gl.bindVertexArray(this.empty);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.bindVertexArray(null);
  }

  send(buf, data, n) {
    const { gl } = this;
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, data, 0, n);
  }
}

export { PER_M, TOP };
