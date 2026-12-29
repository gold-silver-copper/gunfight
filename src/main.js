// The page: one loop at sixty steps a second, drawn once a frame.

import { clamp } from './core/math.js';
import { ITEMS } from './data/catalogue.js';
import { GROUND_COLOURS } from './sim/materials.js';
import { DT } from './sim/world.js';
import { eyeHeight, gunHeight } from './sim/people.js';
import { bindQuick } from './sim/loadout.js';
import { lead } from './modes/auto.js';
import { Days } from './modes/days.js';
import { QuickFight, Sandbox } from './modes/quick.js';
import { keepJourney, openJourney } from './campaign/keep.js';
import { refused } from './sim/save.js';
import { LOOKS } from './render/looks.js';
import { Renderer } from './render/renderer.js';
import { Effects } from './render/effects.js';
import { Audio } from './audio/audio.js';
import { Input } from './ui/input.js';
import { Hud } from './ui/hud.js';
import { Inventory } from './ui/inventory.js';
import { Pace } from './ui/pace.js';
import { Pages } from './ui/pages.js';
import { get, loadSettings, put, saveSettings } from './ui/store.js';

const $ = (id) => document.getElementById(id);
const JOURNEY = 'journey';
/** At most this many steps are caught up on in one frame. */
const CATCH_UP = 3;

class App {
  constructor() {
    this.settings = loadSettings();
    this.input = new Input(this.settings.bindings);
    this.audio = new Audio();
    this.fx = new Effects();
    this.pages = new Pages($('pages'), this);
    this.hud = new Hud($('hud'), this.input);
    this.kit = new Inventory($('kit'), (a) => { this.queued = a; });
    this.meter = new Pace(document.body);
    this.session = null;
    this.queued = null;
    this.owed = 0;
    this.last = 0;
    /** Steps closer or further off than the picture opens at. */
    this.closer = 0;
    this.cam = { x: 0, y: 0 };
    this.aim = { x: 0, y: 0, z: null };
    this.hasSave = false;
    this.frames = { n: 0, step: 0, draw: 0, worst: 0, list: [] };
  }

  async start() {
    this.input.saves = () => this.session?.kind === 'days';
    this.input.listen(window);
    try {
      this.renderer = new Renderer($('view'));
    } catch (e) {
      this.pages.show('broken', e.message);
      return;
    }
    $('view').addEventListener('webglcontextlost', (e) => e.preventDefault());
    $('view').addEventListener('webglcontextrestored', () => this.renderer.setup());
    addEventListener('resize', () => this.resize());
    for (const e of ['pointerdown', 'keydown']) addEventListener(e, () => this.audio.start());
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.pause(); });
    addEventListener('beforeunload', (e) => { if (this.unsaved()) e.preventDefault(); });
    this.applySettings();
    this.resize();
    const q = new URLSearchParams(location.search);
    if (q.has('look')) {
      this.settings.look = clamp(Number(q.get('look')) || 1, 1, LOOKS.length);
      this.applySettings();
    }
    const seed = q.has('seed') ? Number(q.get('seed')) >>> 0 : null;
    this.watch = q.has('watch');
    if (q.has('theme') || q.has('room') || q.has('weather')) await this.quick({ seed: seed ?? this.freshSeed(), theme: q.get('theme'), weather: q.get('weather'), room: Number(q.get('room') ?? 0) });
    else if (q.has('day')) await this.newJourney(seed ?? this.freshSeed(), { practice: clamp(Number(q.get('day')) || 1, 1, 10) });
    else if (seed !== null) await this.newJourney(seed, { column: q.has('column') });
    else await this.toTitle();
    requestAnimationFrame((t) => this.frame(t));
  }

  freshSeed() {
    return crypto.getRandomValues(new Uint32Array(1))[0];
  }

  /** Whether leaving now would lose a journey's progress. */
  unsaved() {
    const j = this.session?.kind === 'days' ? this.session.j : null;
    return !!j && !j.practice && !j.over && (j.day > 1 || j.clock > 20) && this.savedAt !== j.clock;
  }

  resize() {
    const v = $('view'), dpr = Math.min(2, devicePixelRatio || 1);
    v.width = Math.max(16, Math.round(innerWidth * dpr));
    v.height = Math.max(16, Math.round(innerHeight * dpr));
    this.dpr = dpr;
  }

  applySettings() {
    const s = this.settings;
    s.bindings = this.input.changed();
    this.audio.setVolume(s.volume);
    this.audio.calm = s.calmAudio;
    this.fx.calm = s.steady;
    document.documentElement.style.setProperty('--ui', s.uiScale);
    document.documentElement.classList.toggle('contrast', s.contrast);
    this.renderer?.wear(LOOKS[clamp(Math.round(s.look), 1, LOOKS.length) - 1]);
    saveSettings(s);
  }

  /** Shows a word while something heavy is made, then does it. */
  async make(words, work) {
    this.pages.show('wait', words);
    await new Promise((done) => { requestAnimationFrame(() => setTimeout(done, 0)); });
    try {
      return work();
    } catch (e) {
      console.error(e);
      await this.toTitle(`That ground could not be made: ${e.message}`);
      return null;
    }
  }

  take(session) {
    this.session = session;
    this.owed = 0;
    this.queued = null;
    this.fx.clear();
    this.closer = 0;
    this.savedAt = null;
    this.input.clear();
    const me = session.me;
    this.cam = { x: me.x, y: me.y };
    this.kit.hide();
    $('hud').hidden = false;
  }

  async quick(options) {
    const s = await this.make('Laying the ground', () => new QuickFight(options));
    if (!s) return;
    this.take(s);
    this.play();
  }

  async sandbox(options) {
    const s = await this.make('Laying the ground', () => new Sandbox(options));
    if (!s) return;
    if (s.short > 0) this.hud.note(`ONLY ${options.enemies - s.short} WOULD FIT HERE`);
    this.take(s);
    this.play();
  }

  async newJourney(seed = this.freshSeed(), options = {}) {
    const s = await this.make('Day one', () => Days.start(seed, options));
    if (!s) return;
    this.take(s);
    this.pages.show('day', s.card());
  }

  play() {
    this.pages.hide();
    this.input.clear();
    if (!this.settings.seenHelp) {
      this.settings.seenHelp = true;
      saveSettings(this.settings);
      this.hud.note('W A S D MOVES   MOUSE AIMS   F1 SHOWS EVERY KEY', 7);
    }
  }

  beginDay() {
    this.session.j.begin();
    this.play();
  }

  rest() {
    this.session.j.rest();
    this.pages.show('day', this.session.card());
  }

  async otherRoad() {
    const j = this.session.j;
    await this.make('The other road', () => j.otherRoad());
    this.take(this.session);
    this.pages.show('day', this.session.card());
  }

  resume() {
    if (this.session && !this.session.over && this.session.begun) this.play();
    else if (this.session?.kind === 'days' && !this.session.begun) this.pages.show('day', this.session.card());
    else this.toTitle();
  }

  pause() {
    if (this.pages.open || !this.session || this.session.over) return;
    this.kit.hide();
    this.pages.show('pause', this.session);
    if (this.audio.ctx) this.audio.hush();
  }

  async replay() {
    const s = this.session;
    if (s.kind === 'days') await this.newJourney(s.j.seed, { column: s.j.column, practice: s.j.practice });
    else if (s.kind === 'sandbox') await this.sandbox(s.options);
    else await this.quick(s.options);
  }

  async reroll() {
    const s = this.session, seed = this.freshSeed();
    if (s.kind === 'days') await this.newJourney(seed, { column: s.j.column, practice: s.j.practice });
    else if (s.kind === 'sandbox') await this.sandbox({ ...s.options, seed });
    else await this.quick({ ...s.options, seed });
  }

  async toTitle(message = '') {
    this.session = null;
    this.kit.hide();
    $('hud').hidden = true;
    if (this.audio.ctx) this.audio.hush();
    let saved = null;
    try {
      saved = await get(JOURNEY);
    } catch {
      saved = null;
    }
    if (saved && refused(saved)) saved = null;
    this.hasSave = !!saved;
    this.pages.show('title', { message, saved });
  }

  async saveJourney() {
    const s = this.session;
    if (s?.kind !== 'days' || s.j.practice || s.over) return;
    try {
      await put(JOURNEY, keepJourney(s.j));
      this.savedAt = s.j.clock;
      this.hasSave = true;
      this.hud.note('JOURNEY SAVED');
    } catch (e) {
      this.hud.note(`NOT SAVED: ${e.message.toUpperCase()}`);
    }
    if (this.pages.name === 'pause') this.play();
  }

  async loadJourney() {
    try {
      const data = await get(JOURNEY);
      const why = refused(data);
      if (why) throw new Error(why);
      const j = await this.make('Back on the road', () => openJourney(data));
      if (!j) return;
      this.take(new Days(j));
      this.savedAt = j.clock;
      if (j.over) this.pages.show(j.over, this.session);
      else if (j.begun) this.play();
      else this.pages.show('day', this.session.card());
    } catch (e) {
      if (this.session) this.hud.note(`NOT LOADED: ${e.message.toUpperCase()}`);
      else this.toTitle(`Not loaded: ${e.message}.`);
    }
  }

  nameOf(id) {
    return ITEMS.get(id)?.name ?? id;
  }

  /** The day's ground from above, small, for its card. */
  mapOf(card) {
    const g = this.session.g, w = g.world, c = document.createElement('canvas');
    const k = 4;
    c.width = Math.round(w.w * k);
    c.height = Math.round(w.h * k);
    c.className = 'ground';
    c.setAttribute('role', 'img');
    c.setAttribute('aria-label', `The ground from above. ${card.leaves}.`);
    const x = c.getContext('2d'), nav = w.nav, img = x.createImageData(c.width, c.height);
    for (let py = 0; py < c.height; py++) {
      for (let px = 0; px < c.width; px++) {
        const a = px / k, b = w.h - py / k, i = (px + c.width * py) * 4;
        const f = nav.fineAt(a, b);
        const hex = GROUND_COLOURS[w.groundAt(a, b)][1], n = parseInt(hex.slice(1), 16);
        const col = f === 2 ? [226, 219, 200] : f === 1 ? [150, 142, 122] : [(n >> 16) * 0.62, ((n >> 8) & 255) * 0.62, (n & 255) * 0.62];
        img.data.set([...col, 255], i);
      }
    }
    x.putImageData(img, 0, 0);
    const at = (q) => [q.x * k, (w.h - q.y) * k];
    const dot = (q, colour, r = 7) => { const [px, py] = at(q); x.fillStyle = '#14181a'; x.beginPath(); x.arc(px, py, r + 3, 0, 7); x.fill(); x.fillStyle = colour; x.beginPath(); x.arc(px, py, r, 0, 7); x.fill(); };
    if (g.search) {
      x.strokeStyle = '#e0b13e'; x.lineWidth = 5; x.setLineDash([14, 9]);
      x.strokeRect(g.search.x0 * k, (w.h - g.search.y1) * k, (g.search.x1 - g.search.x0) * k, (g.search.y1 - g.search.y0) * k);
    }
    dot(g.arrived, '#7cc4d8');
    dot(this.session.j.today.building ? g.on ?? g.back : g.exit, '#8fd07a');
    if (g.post) dot(g.post, '#d9a441', 4);
    return c;
  }

  /** Where the cursor points on the ground, and at whom. */
  look() {
    const s = this.session, me = s.me, m = this.input.mouse, pad = this.input.pad;
    const { ppc } = this;
    let mx = m.inside ? m.x : innerWidth / 2 + 80, my = m.inside ? m.y : innerHeight / 2;
    if (pad && Math.hypot(pad.ax, pad.ay) > 0.2) {
      const [sx, sy] = this.toScreen(me.x, me.y);
      mx = sx + pad.ax * 260;
      my = sy - pad.ay * 260;
    }
    this.pointer = { x: mx, y: my };
    // The pointer is read at the height the gun is held, where shots fly: things
    // lean, and this is what keeps a shot under the pointer all the way.
    const k = (1 - (me.z + gunHeight(me)) / this.renderer.look.high) / ppc;
    const gx = this.cam.x + (mx - innerWidth / 2) * k, gy = this.cam.y - (my - innerHeight / 2) * k;
    this.aim = { x: gx, y: gy, z: this.heightOn(gx, gy) };
    return this.aim;
  }

  /**
   * How high to aim so a shot toward a point meets the first person seen on
   * its line: their middle, or their head where cover hides the rest.
   */
  heightOn(x, y) {
    const { world: w, me } = this.session, far = Math.hypot(x - me.x, y - me.y);
    if (far < 0.3) return null;
    const dx = (x - me.x) / far, dy = (y - me.y) / far;
    let who = null, near = Infinity;
    for (const p of w.people) {
      if (p === me || p.state === 'dead' || p.vis < 0.3) continue;
      const along = (p.x - me.x) * dx + (p.y - me.y) * dy;
      if (along > 0.4 && along < near && Math.abs((p.x - me.x) * dy - (p.y - me.y) * dx) < 0.42) { near = along; who = p; }
    }
    if (!who) return null;
    const from = me.z + gunHeight(me), tall = eyeHeight(who);
    const at = [0.76, 0.98].map((k) => who.z + tall * k).find((z) => w.clearLine(me.x, me.y, from, who.x, who.y, z)) ?? who.z + tall * 0.76;
    return from + ((at - from) * far) / near;
  }

  /** Screen pixels to one of the picture's: always whole, so pixels stay square. */
  get px() {
    const fits = Math.round(Math.max(innerWidth / 26, innerHeight / 16) * (this.dpr / 32));
    return clamp(fits + this.closer, 1, 8);
  }

  /** Page pixels to a metre. */
  get ppc() {
    return (32 * this.px) / this.dpr;
  }

  toScreen(x, y, z = 1.4) {
    const ppc = this.ppc / (1 - z / this.renderer.look.high);
    return [innerWidth / 2 + (x - this.cam.x) * ppc, innerHeight / 2 - (y - this.cam.y) * ppc];
  }

  /** The camera leads toward the cursor, further with a longer look. */
  follow(dt, t) {
    const s = this.session, { ppc } = this, me = s.me, at = this.renderer.between(me, t);
    if (this.input.wheel !== 0 && !this.pages.open && !this.kit.open) this.closer = clamp(this.closer - Math.sign(this.input.wheel), -1, 2);
    this.input.wheel = 0;
    // A scope carries a longer look further still.
    const far = this.kit.open ? 0 : this.input.down('look') ? 0.62 * (me.held?.f?.zoom ?? 1) : 0.3;
    let mx = (this.pointer?.x ?? innerWidth / 2) - innerWidth / 2, my = (this.pointer?.y ?? innerHeight / 2) - innerHeight / 2;
    if (this.watch) mx = my = 0;
    const tx = at.x + (mx / ppc) * far, ty = at.y - (my / ppc) * far;
    const k = 1 - Math.exp(-10 * dt);
    this.cam.x += (tx - this.cam.x) * k;
    this.cam.y += (ty - this.cam.y) * k;
    s.world.view = { x: this.cam.x, y: this.cam.y, hw: (innerWidth / (2 * ppc)) * (1 - 1.4 / this.renderer.look.high), hh: (innerHeight / (2 * ppc)) * (1 - 1.4 / this.renderer.look.high) };
    s.world.fallback = { hw: Math.max(10, innerWidth / 80), hh: Math.max(8, innerHeight / 80) };
  }

  keys() {
    const i = this.input, s = this.session;
    if (!this.pages.open && s && i.take('kit')) {
      if (this.kit.open) this.kit.hide();
      else if (s.me.state !== 'dead') this.kit.show(s.world);
    }
    if (i.take('pause')) {
      if (this.kit.open) this.kit.hide();
      else if (this.pages.name === 'pause' || this.pages.name === 'journal' || (this.pages.name === 'controls' && s?.begun)) this.resume();
      else this.pause();
    }
    if (i.take('save')) this.saveJourney();
    if (i.take('load') && s?.kind === 'days' && (!this.pages.open || ['dead', 'day', 'pause'].includes(this.pages.name))) this.loadJourney();
    if (i.take('pace')) this.meter.toggle();
    if (i.take('style') && s) {
      this.settings.look = (this.settings.look % LOOKS.length) + 1;
      this.applySettings();
      const { look } = this.settings;
      this.hud.said = [];
      this.hud.note(`${look} OF ${LOOKS.length}   ${LOOKS[look - 1].name.toUpperCase()}`, 2.5);
    }
    if (this.pages.open || !s) return;
    if (i.take('help')) this.pages.show('controls', 'close');
    if (i.take('journal')) this.pages.show('journal', s);
    if (i.take('call') && s.kind === 'days' && !this.kit.open) s.j.call();
    if (this.kit.open) {
      if (i.take('reload')) this.kit.key1('turn');
      if (i.take('rack')) this.kit.key1('unload');
      if (i.take('torch')) this.kit.key1('split');
    }
  }

  /** Keys that mean something else while a page is up. */
  pageKeys() {
    const i = this.input, n = this.pages.name, end = ['dead', 'cleared', 'out'].includes(n);
    const code = (c) => i.held.has(c) && !this.seenKeys?.has(c);
    if (n === 'day') {
      if (code('KeyH') && this.session.j.canRest) this.rest();
      else if (code('KeyC') && this.session.card().choice) this.otherRoad();
      else if (code('KeyM')) this.toTitle();
    } else if (end) {
      if (code('KeyR')) this.replay();
      else if (code('KeyN')) this.reroll();
      else if (code('KeyM')) this.toTitle();
    }
    this.seenKeys = new Set(i.held);
  }

  step() {
    const s = this.session, me = s.me, i = this.input;
    if (this.watch) {
      lead(s);
      i.used();
    } else if (me.state !== 'dead') {
      const aim = this.kit.open ? { x: me.aimX, y: me.aimY, z: null } : this.look();
      const intent = i.intent(me.intent, aim);
      if (this.kit.open) {
        intent.trigger = false;
        intent.act = intent.act?.do === 'slot' ? intent.act : null;
      }
      if (this.queued) {
        intent.act = this.queued;
        this.queued = null;
      }
      me.intent = intent;
      i.used();
    }
    const was = s.world;
    this.renderer.remember(was);
    s.step();
    if (s.world !== was) {
      this.fx.clear();
      this.cam = { x: s.me.x, y: s.me.y };
      if (!s.begun && !s.over) this.pages.show('day', s.card());
      return;
    }
    const w = s.world;
    this.fx.take(w, w.events);
    if (this.renderer.of === w) this.renderer.marks.follow(w.events);
    this.audio.hear(w);
    if (w.steps % 30 === 0) bindQuick(w, me);
    if (s.over && this.endedOf !== s) this.ended();
  }

  ended() {
    const s = this.session;
    this.endedOf = s;
    this.kit.hide();
    if (s.over === 'cleared') {
      const key = s.options.theme ?? 'drawn', best = this.settings.best;
      if (!best[key] || s.clock < best[key]) best[key] = Math.round(s.clock * 10) / 10;
      saveSettings(this.settings);
    }
    if (s.over !== 'dead') this.audio.play('done', { gain: 0.8 });
    const at = s;
    setTimeout(() => { if (this.session === at) this.pages.show(s.over, s); }, s.over === 'dead' ? 1500 : s.over === 'cleared' ? 1700 : 350);
  }

  frame(now) {
    requestAnimationFrame((t) => this.frame(t));
    const dt = Math.min(0.1, (now - this.last) / 1000 || 0);
    this.last = now;
    this.input.pollPad();
    this.keys();
    if (this.pages.open) this.pageKeys();
    const s = this.session;
    if (!s) return;
    const began = performance.now();
    // A fight that is over goes on until its page comes up, so the last to
    // fall is seen to fall.
    const running = !this.pages.open && s.begun && (!s.over || s.kind !== 'days');
    if (running) {
      this.owed = Math.min(this.owed + dt, CATCH_UP * DT);
      while (this.owed >= DT && !this.pages.open) {
        this.owed -= DT;
        this.step();
        if (this.session !== s || (s.over && s.kind === 'days')) break;
      }
    }
    if (this.session !== s) return;
    const w = s.world, me = s.me;
    const stepped = performance.now();
    // The picture runs a little behind and glides from step to step.
    const t = running ? clamp(this.owed / DT, 0, 1) : 1;
    this.follow(dt, t);
    if (!this.pages.open || s.over) this.fx.move(w, dt);
    const shock = this.settings.steady ? 0 : clamp(Math.max(me.shock * 1.1 - 0.05, (35 - me.hp) / 70), 0, 0.85);
    this.paint = () => this.renderer.draw(w, this.fx, { x: this.cam.x, y: this.cam.y, px: this.px }, { shock, pulse: 5 + shock * 5, contrast: this.settings.contrast }, now / 1000, t);
    this.paint();
    if (this.meter.on && !this.meter.gpu) this.meter.measure(this.renderer, this.paint);
    if (!this.meter.on) this.meter.gpu = null;
    if (this.pointer === undefined) this.look();
    this.hud.update(s, { aim: this.aim, ppc: this.ppc, toScreen: (x, y) => this.toScreen(x, y) }, { ...this.pointer, menu: this.pages.open || this.kit.open });
    this.kit.refresh(w);
    this.audio.ambient(w, now / 1000);
    if (running) {
      this.pace(dt, stepped - began, performance.now() - stepped);
      this.meter.add(dt * 1000, stepped - began, performance.now() - stepped);
    }
    if (w.steps % 10 === 0) this.meter.show(this.renderer, this.px);
  }

  /** Keeps count of the frame's cost. */
  pace(dt, step, draw) {
    const f = this.frames;
    f.n++;
    f.step += step;
    f.draw += draw;
    f.worst = Math.max(f.worst, step);
    f.list.push(dt * 1000);
    if (f.list.length > 600) f.list.shift();
  }

  /** What is going on, in plain values: read by the browser tests. */
  status() {
    const s = this.session, me = s?.me, w = s?.world;
    const gun = me?.hands ? w.items.get(me.hands) : null;
    return {
      page: this.pages.name, kit: this.kit.open, kind: s?.kind ?? null, over: s?.over ?? null, steps: w?.steps ?? 0,
      me: me ? { x: me.x, y: me.y, hp: me.hp, state: me.state, stance: me.stance, load: me.load, speed: me.speed, face: me.face } : null,
      gun: gun ? gun.def : null, rounds: gun ? (gun.chamber ? 1 : 0) + (gun.rounds?.reduce((n, r) => n + r[1], 0) || 0) + (gun.mag ? w.items.get(gun.mag).rounds.reduce((n, r) => n + r[1], 0) : 0) : 0,
      hostiles: w ? w.people.filter((p) => p.team === 'hostile' && p.state !== 'dead').length : 0, shots: w?.shots ?? 0, edits: w?.vox.edits ?? 0, sounds: this.audio.played, day: s?.j?.day ?? null, floor: s?.j?.floor ?? null, met: s?.j?.met ?? null,
      draw: { ...this.renderer?.stats, px: this.px }, frames: { n: this.frames.n, step: this.frames.step / Math.max(1, this.frames.n), draw: this.frames.draw / Math.max(1, this.frames.n), worst: this.frames.worst },
    };
  }
}

const app = new App();
globalThis.gunfight = { status: () => app.status(), app };
app.start();
if ('serviceWorker' in navigator && isSecureContext) navigator.serviceWorker.register('sw.js').catch(() => {});
