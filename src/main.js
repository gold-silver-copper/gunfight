// The page: one loop at sixty steps a second, drawn once a frame.

import { clamp } from './core/math.js';
import { Rng } from './core/rng.js';
import { anyone } from './data/looks.js';
import { DT } from './sim/world.js';
import { loaded } from './sim/weapon.js';
import { Far } from './link/far.js';
import { Mirror } from './link/mirror.js';
import { Renderer } from './render/renderer.js';
import { Effects } from './render/effects.js';
import { Audio } from './audio/audio.js';
import { Camera } from './ui/camera.js';
import { Input, keyName } from './ui/input.js';
import { Hud } from './ui/hud.js';
import { Inventory } from './ui/inventory.js';
import { Pace } from './ui/pace.js';
import { Pages } from './ui/pages.js';
import { loadSettings, KEPT, landTitle, regionTitle, saveSettings } from './ui/store.js';

const $ = (id) => document.getElementById(id);
/** At most this many steps are caught up on in one frame. */
const CATCH_UP = 3;

/** What each kind of session is called while it is made. */
const MAKING = { land: 'Laying the land', region: 'Laying the roads', quick: 'Laying the ground', sandbox: 'Laying the ground' };

class App {
  constructor() {
    this.settings = loadSettings();
    this.input = new Input(this.settings.bindings);
    this.audio = new Audio();
    this.fx = new Effects();
    this.pages = new Pages($('pages'), this);
    this.hud = new Hud($('hud'), this.input);
    this.kit = new Inventory($('kit'), (a) => { this.queued = a; }, async (what, item) => (await this.far.ask('kit', { what, item: item.id })).why);
    this.meter = new Pace(document.body);
    this.far = new Far(new URLSearchParams(location.search).has('here'));
    this.session = null;
    /** Steps asked for and not yet told of, and told of and not yet shown. */
    this.asked = false;
    this.told = [];
    this.queued = null;
    this.owed = 0;
    this.last = 0;
    this.camera = new Camera(this.input);
  }

  async start() {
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
    const away = () => {
      this.pause();
      if (KEPT[this.session?.kind]) this.save();
    };
    document.addEventListener('visibilitychange', () => { if (document.hidden) away(); });
    addEventListener('pagehide', away);
    this.applySettings();
    this.resize();
    const q = new URLSearchParams(location.search);
    const seed = q.has('seed') ? Number(q.get('seed')) >>> 0 : undefined;
    this.watch = q.has('watch');
    if (seed !== undefined || q.has('theme') || q.has('weather')) await this.begin('quick', { seed, theme: q.get('theme'), weather: q.get('weather') });
    else await this.toTitle();
    requestAnimationFrame((t) => this.frame(t));
  }

  freshSeed() {
    return crypto.getRandomValues(new Uint32Array(1))[0];
  }

  /** The look chosen for the player, or null for someone new each time. */
  chosen() {
    return this.settings.look.skin ? this.settings.look : null;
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
  async make(words, ask, more) {
    this.pages.show('wait', words);
    try {
      return await this.far.ask(ask, more);
    } catch (e) {
      console.error(e);
      await this.toTitle(`That ground could not be made: ${e.message}`);
      return null;
    }
  }

  take(session) {
    this.session = session;
    this.told = [];
    this.owed = 0;
    this.queued = null;
    this.fx.clear();
    this.camera.moveTo(session.me);
    this.input.clear();
    this.kit.hide();
    this.hud.clear();
    $('hud').hidden = false;
  }

  /** Makes a session of a kind and goes to it; without a seed, on a fresh one. */
  async begin(kind, options = {}) {
    if (KEPT[kind] && this[kind] && !confirm(`Replace the saved ${kind}?`)) return;
    const opening = await this.make(MAKING[kind], 'begin', { kind, previous: this[kind]?.stamp, options: { ...options, seed: options.seed ?? this.freshSeed() }, look: this.chosen() ?? anyone(new Rng(this.freshSeed())) });
    if (!opening) return;
    const s = new Mirror(opening);
    if (s.short > 0) this.hud.note(`ONLY ${options.enemies - s.short} WOULD FIT HERE`);
    this.take(s);
    this.play();
    if (s.g.gates) this.hud.note(`${keyName(this.input.keys.map)} SHOWS THE MAP`, 6);
    this.saved(opening.save);
  }

  play() {
    this.pages.hide();
    this.input.clear();
    if (!this.settings.seenHelp) {
      this.settings.seenHelp = true;
      saveSettings(this.settings);
      this.hud.note(`W A S D MOVES   MOUSE AIMS   ${keyName(this.input.keys.check)} CHECKS GUN   ${keyName(this.input.keys.inspect)} LOOKS OVER YOURSELF   F1 EVERY KEY`, 7);
    }
  }

  async another() {
    const opening = await this.make('Another life', 'another');
    if (!opening) return;
    this.take(new Mirror(opening));
    this.play();
    this.saved(opening.save);
  }

  resume() {
    if (this.session && !this.session.over) this.play();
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
    if (KEPT[this.session?.kind]) {
      this.pages.show('wait', `Keeping the ${this.session.kind}`);
      await this.save();
      message ||= this.saveError;
    }
    if (this.session) this.far.ask('leave');
    this.session = null;
    this.kit.hide();
    $('hud').hidden = true;
    if (this.audio.ctx) this.audio.hush();
    this.region = await regionTitle().catch(() => null);
    this.land = await landTitle().catch(() => null);
    this.pages.show('title', message);
  }

  saved(save, { kind } = this.session) {
    if (!save) return;
    this.lastSave = save;
    this.saveError = save.error ? `The ${kind} was not saved: ${save.error}` : '';
    if (save.error) this.hud.note(this.saveError.toUpperCase(), 10);
    if (save.stamp) this[kind] = { stamp: save.stamp };
  }

  save() {
    const s = this.session;
    this.saving ??= this.far.ask(s.kind === 'land' ? 'saveLand' : 'saveRegion').then(({ save }) => this.saved(save, s), (e) => this.saved({ error: e.message }, s)).finally(() => { this.saving = null; });
    return this.saving;
  }

  async load(kind) {
    const opening = await this.make(`Back in the ${kind}`, kind === 'land' ? 'resumeLand' : 'resumeRegion', { stamp: this[kind].stamp });
    if (!opening) return;
    this.take(new Mirror(opening));
    if (this.session.over) this.pages.show('dead', this.session);
    else this.play();
  }

  async waitHere(how = 'waitHere') {
    const opening = await this.make(how === 'sleep' ? 'Asleep' : 'Resting', how);
    if (!opening) return;
    // Nothing came of it: all is as it was.
    if (!opening.ground) this.play();
    else {
      this.take(new Mirror(opening));
      if (this.session.over) this.pages.show('dead', this.session);
      else this.play();
    }
    this.hud.note(opening.message.toUpperCase(), 6);
    this.saved(opening.save);
  }

  keys() {
    const i = this.input, s = this.session;
    if (!this.pages.open && s && i.take('kit')) {
      if (this.kit.open) this.kit.hide();
      else if (s.me.state !== 'dead') this.kit.show(s.world);
    }
    if (i.take('pause')) {
      if (this.kit.open) this.kit.hide();
      else if (this.pages.name === 'pause' || this.pages.name === 'map' || (this.pages.name === 'controls' && s)) this.resume();
      else this.pause();
    }
    if (i.take('map')) {
      if (this.pages.name === 'map') this.resume();
      else if (!this.pages.open && !this.kit.open && s && !s.over) this.pages.show('map', s);
    }
    if (i.take('pace')) this.meter.toggle();
    if (this.pages.open || !s) return;
    if (i.take('sleep') && s.kind === 'land' && !s.over) this.waitHere('sleep');
    if (i.take('help')) this.pages.show('controls', 'close');
    if (this.kit.open) {
      if (i.take('reload')) this.kit.key1('turn');
      if (i.take('rack')) this.kit.key1('unload');
      if (i.take('torch')) this.kit.key1('split');
    }
  }

  /** What the next step is to do, read from the keys; nothing if it is not theirs to say. */
  intent() {
    const s = this.session, me = s.me, i = this.input;
    if (this.watch || me.state === 'dead') return i.used() ?? null;
    const aim = this.kit.open ? { x: me.aimX, y: me.aimY, z: null } : this.camera.aim(s.world);
    const intent = i.intent(me.intent, aim);
    if (this.kit.open) {
      intent.trigger = false;
      intent.act = intent.act?.do === 'slot' ? intent.act : null;
    }
    if (this.queued) {
      const { item, to } = this.queued;
      // Things go by number.
      intent.act = { ...this.queued, item: item.id, to: { ...to, ...(to.in && { in: to.in.id }), ...(to.item && { item: to.item.id }) } };
      this.queued = null;
    }
    me.intent = intent;
    i.used();
    return intent;
  }

  /** Asks for the steps that are due, unless some are still being played. */
  async due() {
    const s = this.session, n = Math.floor(this.owed / DT);
    if (n === 0 || this.asked) return;
    this.owed -= n * DT;
    const watched = !!this.watch;
    this.asked = true;
    try {
      const intents = Array.from({ length: n }, () => this.intent());
      const walking = s.chart && s.prompt() && intents.some((i) => i?.act?.do === 'interact');
      if (walking) this.pages.show('wait', 'On the road');
      const { news, save } = await this.far.ask('go', { intents, watched });
      if (this.session !== s) return;
      this.saved(save);
      if (walking) this.pages.hide();
      this.told.push(...news);
    } catch (e) {
      console.error(e);
      if (this.session === s) this.toTitle(`The fight could not go on: ${e.message}`);
    } finally {
      this.asked = false;
    }
  }

  /** Shows what a step did. */
  show(news) {
    const s = this.session, was = s.world;
    this.renderer.remember(was);
    if (news.ground) s.open(news);
    else s.take(news);
    const w = s.world;
    if (w !== was) {
      this.fx.clear();
      this.camera.moveTo(s.me);
      if (s.over && this.endedOf !== s) this.ended();
      return;
    }
    this.fx.take(w, w.events);
    if (this.renderer.of === w) this.renderer.marks.follow(w.events);
    this.audio.hear(w);
    this.hud.take(w);
    if (s.over && this.endedOf !== s) this.ended();
  }

  ended() {
    const s = this.session;
    this.endedOf = s;
    this.kit.hide();
    if (s.over !== 'dead') this.audio.play('done', { gain: 0.8 });
    const at = s;
    setTimeout(() => { if (this.session === at) this.pages.show(s.over, s); }, s.over === 'dead' ? 1500 : 350);
  }

  frame(now) {
    requestAnimationFrame((t) => this.frame(t));
    const dt = Math.min(0.1, (now - this.last) / 1000 || 0);
    this.last = now;
    this.input.pollPad();
    this.keys();
    this.pages.playReplay?.(dt);
    const s = this.session;
    if (!s) return;
    const began = performance.now();
    // A fight that is over goes on until its page comes up, so the last to
    // fall is seen to fall.
    const running = !this.pages.open;
    // Steps asked for in the last frame are shown in this one, as far on as
    // that frame was past the last of them.
    const t = running ? clamp(this.owed / DT, 0, 1) : 1;
    let cost = 0;
    for (const news of this.told.splice(0)) {
      cost += news.cost;
      this.show(news);
    }
    const w = s.world, me = s.me;
    const shown = performance.now();
    this.camera.follow(w, this.renderer.between(me, t), dt, { still: this.kit.open || this.watch, zooms: !this.pages.open && !this.kit.open });
    if (!this.pages.open || s.over) this.fx.move(w, dt);
    this.paint = () => this.renderer.draw(w, this.fx, this.camera, this.settings.contrast, now / 1000, t);
    this.paint();
    if (this.meter.on && !this.meter.gpu) this.meter.measure(this.renderer, this.paint);
    if (!this.meter.on) this.meter.gpu = null;
    this.hud.update(s, this.camera, this.pages.open || this.kit.open);
    this.kit.refresh(w);
    this.audio.ambient(w, now / 1000);
    if (running) this.meter.add(dt * 1000, cost, shown - began, performance.now() - shown);
    if (w.steps % 10 === 0) this.meter.show(this.renderer, this.camera.px.toFixed(2));
    if (running && !this.pages.open) {
      this.owed = Math.min(this.owed + dt, CATCH_UP * DT);
      this.due();
    }
  }

  /** What is going on, in plain values: read by the browser tests. */
  status() {
    const s = this.session, me = s?.me, w = s?.world;
    const gun = me?.hands;
    return {
      page: this.pages.name, kit: this.kit.open, kind: s?.kind ?? null, over: s?.over ?? null, steps: w?.steps ?? 0,
      me: me ? { x: me.x, y: me.y, hp: me.hp, state: me.state, stance: me.stance, load: me.load, speed: me.speed, face: me.face } : null,
      gun: gun?.def ?? null, rounds: gun ? loaded(gun) : 0,
      hostiles: w ? w.people.filter((p) => p.team === 'hostile' && p.state !== 'dead').length : 0, shots: w?.shots ?? 0, edits: w?.vox.edits ?? 0, sounds: this.audio.played,
      draw: { ...this.renderer?.stats, px: this.camera.px }, frames: this.meter.total,
    };
  }
}

const app = new App();
globalThis.gunfight = { status: () => app.status(), app };
app.start();
if ('serviceWorker' in navigator && isSecureContext) navigator.serviceWorker.register('sw.js').catch(() => {});
