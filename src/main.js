// The page: one loop at sixty steps a second, drawn once a frame.

import { clamp } from './core/math.js';
import { DT } from './sim/world.js';
import { bindQuick } from './sim/loadout.js';
import { loaded } from './sim/weapon.js';
import { lead } from './modes/auto.js';
import { Days } from './modes/days.js';
import { QuickFight, Sandbox } from './modes/quick.js';
import { keepJourney, openJourney } from './campaign/keep.js';
import { refused } from './sim/save.js';
import { Renderer } from './render/renderer.js';
import { Effects } from './render/effects.js';
import { Audio } from './audio/audio.js';
import { Camera } from './ui/camera.js';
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

/** What each kind of session is called while it is made, and how it is made. */
const SESSIONS = {
  quick: ['Laying the ground', (o) => new QuickFight(o)],
  sandbox: ['Laying the ground', (o) => new Sandbox(o)],
  days: ['Day one', ({ seed, ...o }) => new Days(seed, o)],
};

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
    this.camera = new Camera(this.input);
    this.hasSave = false;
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
    const seed = q.has('seed') ? Number(q.get('seed')) >>> 0 : undefined;
    this.watch = q.has('watch');
    if (q.has('theme') || q.has('room') || q.has('weather')) await this.begin('quick', { seed, theme: q.get('theme'), weather: q.get('weather'), room: Number(q.get('room') ?? 0) });
    else if (q.has('day')) await this.begin('days', { seed, practice: clamp(Number(q.get('day')) || 1, 1, 10) });
    else if (seed !== undefined) await this.begin('days', { seed, column: q.has('column') });
    else await this.toTitle();
    requestAnimationFrame((t) => this.frame(t));
  }

  freshSeed() {
    return crypto.getRandomValues(new Uint32Array(1))[0];
  }

  /** Whether leaving now would lose a journey's progress. */
  unsaved() {
    const j = this.session;
    return j?.kind === 'days' && !j.practice && !j.over && (j.day > 1 || j.clock > 20) && this.savedAt !== j.clock;
  }

  resize() {
    const v = $('view'), dpr = Math.min(2, devicePixelRatio || 1);
    v.width = Math.max(16, Math.round(innerWidth * dpr));
    v.height = Math.max(16, Math.round(innerHeight * dpr));
    this.camera.dpr = dpr;
  }

  applySettings() {
    const s = this.settings;
    s.bindings = this.input.changed();
    this.audio.setVolume(s.volume);
    this.audio.calm = s.calmAudio;
    this.fx.calm = s.steady;
    document.documentElement.style.setProperty('--ui', s.uiScale);
    document.documentElement.classList.toggle('contrast', s.contrast);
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
    this.camera.moveTo(session.me);
    this.camera.closer = 0;
    this.savedAt = null;
    this.input.clear();
    this.kit.hide();
    $('hud').hidden = false;
  }

  /** Makes a session of a kind and goes to it; without a seed, on a fresh one. */
  async begin(kind, options = {}) {
    const [words, make] = SESSIONS[kind];
    const s = await this.make(words, () => make({ ...options, seed: options.seed ?? this.freshSeed() }));
    if (!s) return;
    if (s.short > 0) this.hud.note(`ONLY ${options.enemies - s.short} WOULD FIT HERE`);
    this.take(s);
    if (s.begun) this.play();
    else this.pages.show('day', s.card());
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
    this.session.begin();
    this.play();
  }

  rest() {
    this.session.rest();
    this.pages.show('day', this.session.card());
  }

  async otherRoad() {
    await this.make('The other road', () => this.session.otherRoad());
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

  replay() {
    return this.begin(this.session.kind, this.session.options);
  }

  reroll() {
    return this.begin(this.session.kind, { ...this.session.options, seed: undefined });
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
    if (s?.kind !== 'days' || s.practice || s.over) return;
    try {
      await put(JOURNEY, keepJourney(s), (old) => !refused(old));
      this.savedAt = s.clock;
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
      this.take(j);
      this.savedAt = j.clock;
      if (j.over) this.pages.show(j.over, this.session);
      else if (j.begun) this.play();
      else this.pages.show('day', this.session.card());
    } catch (e) {
      if (this.session) this.hud.note(`NOT LOADED: ${e.message.toUpperCase()}`);
      else this.toTitle(`Not loaded: ${e.message}.`);
    }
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
    if (this.pages.open || !s) return;
    if (i.take('help')) this.pages.show('controls', 'close');
    if (i.take('journal')) this.pages.show('journal', s);
    if (i.take('call') && s.kind === 'days' && !this.kit.open) s.call();
    if (this.kit.open) {
      if (i.take('reload')) this.kit.key1('turn');
      if (i.take('rack')) this.kit.key1('unload');
      if (i.take('torch')) this.kit.key1('split');
    }
  }

  step() {
    const s = this.session, me = s.me, i = this.input;
    if (this.watch) {
      lead(s);
      i.used();
    } else if (me.state !== 'dead') {
      const aim = this.kit.open ? { x: me.aimX, y: me.aimY, z: null } : this.camera.aim(s.world);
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
      this.camera.moveTo(s.me);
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
    this.camera.follow(w, this.renderer.between(me, t), dt, { still: this.kit.open || this.watch, zooms: !this.pages.open && !this.kit.open });
    if (!this.pages.open || s.over) this.fx.move(w, dt);
    const shock = this.settings.steady ? 0 : clamp(Math.max(me.shock * 1.1 - 0.05, (35 - me.hp) / 70), 0, 0.85);
    this.paint = () => this.renderer.draw(w, this.fx, this.camera, { shock, pulse: 5 + shock * 5, contrast: this.settings.contrast }, now / 1000, t);
    this.paint();
    if (this.meter.on && !this.meter.gpu) this.meter.measure(this.renderer, this.paint);
    if (!this.meter.on) this.meter.gpu = null;
    this.hud.update(s, this.camera, this.pages.open || this.kit.open);
    this.kit.refresh(w);
    this.audio.ambient(w, now / 1000);
    if (running) this.meter.add(dt * 1000, stepped - began, performance.now() - stepped);
    if (w.steps % 10 === 0) this.meter.show(this.renderer, this.camera.px);
  }

  /** What is going on, in plain values: read by the browser tests. */
  status() {
    const s = this.session, me = s?.me, w = s?.world;
    const gun = me?.hands;
    return {
      page: this.pages.name, kit: this.kit.open, kind: s?.kind ?? null, over: s?.over ?? null, steps: w?.steps ?? 0,
      me: me ? { x: me.x, y: me.y, hp: me.hp, state: me.state, stance: me.stance, load: me.load, speed: me.speed, face: me.face } : null,
      gun: gun?.def ?? null, rounds: gun ? loaded(gun) : 0,
      hostiles: w ? w.people.filter((p) => p.team === 'hostile' && p.state !== 'dead').length : 0, shots: w?.shots ?? 0, edits: w?.vox.edits ?? 0, sounds: this.audio.played, day: s?.day ?? null, floor: s?.floor ?? null, met: s?.met ?? null,
      draw: { ...this.renderer?.stats, px: this.camera.px }, frames: this.meter.total,
    };
  }
}

const app = new App();
globalThis.gunfight = { status: () => app.status(), app };
app.start();
if ('serviceWorker' in navigator && isSecureContext) navigator.serviceWorker.register('sw.js').catch(() => {});
