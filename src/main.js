// The page: one loop at sixty steps a second, drawn once a frame.

import { clamp } from './core/math.js';
import { Rng } from './core/rng.js';
import { anyone } from './data/looks.js';
import { DT } from './sim/world.js';
import { loaded } from './sim/weapon.js';
import { Far } from './link/far.js';
import { Mirror } from './link/mirror.js';
import { refused } from './sim/save.js';
import { Renderer } from './render/renderer.js';
import { Effects } from './render/effects.js';
import { Audio } from './audio/audio.js';
import { Camera } from './ui/camera.js';
import { Input, keyName } from './ui/input.js';
import { Hud } from './ui/hud.js';
import { Inventory } from './ui/inventory.js';
import { Pace } from './ui/pace.js';
import { Pages } from './ui/pages.js';
import { get, loadSettings, put, regionTitle, saveSettings } from './ui/store.js';

const $ = (id) => document.getElementById(id);
const JOURNEY = 'journey';
/** At most this many steps are caught up on in one frame. */
const CATCH_UP = 3;

/** What each kind of session is called while it is made. */
const MAKING = { region: 'Laying the roads', quick: 'Laying the ground', sandbox: 'Laying the ground', days: 'Day one' };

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
    this.hasSave = false;
    this.loading = false;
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
    const away = () => {
      this.pause();
      if (this.session?.chart) this.saveRegion();
    };
    document.addEventListener('visibilitychange', () => { if (document.hidden) away(); });
    addEventListener('pagehide', away);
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

  /** The look chosen for the player, or null for someone new each time. */
  chosen() {
    return this.settings.look.skin ? this.settings.look : null;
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
    this.camera.closer = 0;
    this.savedAt = null;
    this.input.clear();
    this.kit.hide();
    this.hud.clear();
    $('hud').hidden = false;
  }

  /** Makes a session of a kind and goes to it; without a seed, on a fresh one. */
  async begin(kind, options = {}) {
    if (kind === 'region' && this.region && !confirm('Replace the saved region?')) return;
    const opening = await this.make(MAKING[kind], 'begin', { kind, previous: this.region?.stamp, options: { ...options, seed: options.seed ?? this.freshSeed() }, look: this.chosen() ?? anyone(new Rng(this.freshSeed())) });
    if (!opening) return;
    const s = new Mirror(opening);
    if (s.short > 0) this.hud.note(`ONLY ${options.enemies - s.short} WOULD FIT HERE`);
    this.take(s);
    if (s.begun) this.play();
    else this.pages.show('day', s.card());
    if (s.holds || s.chart) this.hud.note(`${keyName(this.input.keys.map)} SHOWS THE MAP`, 6);
    this.savedRegion(opening.save);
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

  /** Has something done to the session, and takes in what came of it. */
  async have(ask) {
    const s = this.session, { news } = await this.far.ask(ask);
    for (const n of news) s.take(n);
  }

  async another() {
    const opening = await this.make('Another life', 'another');
    if (!opening) return;
    this.take(new Mirror(opening));
    this.play();
    this.savedRegion(opening.save);
  }

  async beginDay() {
    await this.have('beginDay');
    this.play();
  }

  async rest() {
    await this.have('rest');
    this.pages.show('day', this.session.card());
  }

  async otherRoad() {
    const opening = await this.make('The other road', 'otherRoad');
    if (!opening) return;
    this.take(new Mirror(opening));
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
    if (this.session?.chart) {
      this.pages.show('wait', 'Keeping the region');
      await this.saveRegion();
      message ||= this.regionError;
    }
    if (this.session) this.far.ask('leave');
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
    const why = saved ? refused(saved) : '';
    if (why) {
      message ||= `The journey kept here cannot be opened: ${why}. It is not lost.`;
      saved = null;
    }
    this.hasSave = !!saved;
    this.region = await regionTitle().catch(() => null);
    if (this.region?.interrupted) message ||= 'The last life ended before the region could be saved.';
    this.pages.show('title', { message, saved });
  }

  savedRegion(save) {
    if (!save) return;
    this.lastRegionSave = save;
    this.regionError = save.error ? `Region not saved: ${save.error}` : '';
    if (save.error) this.hud.note(this.regionError.toUpperCase(), 10);
    else this.region = { stamp: save.stamp };
  }

  saveRegion() {
    this.saving ??= this.far.ask('saveRegion').then(({ save }) => this.savedRegion(save), (e) => this.savedRegion({ error: e.message })).finally(() => { this.saving = null; });
    return this.saving;
  }

  async loadRegion() {
    const opening = await this.make('Back in the region', 'resumeRegion', { stamp: this.region.stamp });
    if (!opening) return;
    this.take(new Mirror(opening));
    if (this.session.over) this.pages.show('dead', this.session);
    else this.play();
  }

  async waitHere() {
    const opening = await this.make('Resting', 'waitHere');
    if (!opening) return;
    this.take(new Mirror(opening));
    if (this.session.over) this.pages.show('dead', this.session);
    else this.play();
    this.hud.note(opening.message.toUpperCase());
    this.savedRegion(opening.save);
  }

  async saveJourney() {
    const s = this.session;
    if (s?.kind !== 'days' || s.practice || s.over || this.pages.name === 'wait') return;
    try {
      const { data } = await this.far.ask('keep');
      await put(JOURNEY, data, (old) => !refused(old));
      this.savedAt = data.clock;
      this.hasSave = true;
      this.hud.note('JOURNEY SAVED');
    } catch (e) {
      this.hud.note(`NOT SAVED: ${e.message.toUpperCase()}`);
    }
    if (this.pages.name === 'pause') this.play();
  }

  async loadJourney() {
    // One at a time: a second would have its steps played for the first.
    if (this.loading) return;
    this.loading = true;
    try {
      const data = await get(JOURNEY);
      const why = refused(data);
      if (why) throw new Error(why);
      const opening = await this.make('Back on the road', 'open', { data, look: this.chosen() });
      if (!opening) return;
      const j = new Mirror(opening);
      this.take(j);
      this.savedAt = j.clock;
      if (j.over) this.pages.show(j.over, this.session);
      else if (j.begun) this.play();
      else this.pages.show('day', this.session.card());
    } catch (e) {
      if (this.session) this.hud.note(`NOT LOADED: ${e.message.toUpperCase()}`);
      else this.toTitle(`Not loaded: ${e.message}.`);
    } finally {
      this.loading = false;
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
      else if (this.pages.name === 'pause' || this.pages.name === 'journal' || this.pages.name === 'map' || (this.pages.name === 'controls' && s?.begun)) this.resume();
      else this.pause();
    }
    if (i.take('map')) {
      if (this.pages.name === 'map') this.resume();
      else if (!this.pages.open && !this.kit.open && s && !s.over) this.pages.show('map', s);
    }
    if (i.take('save')) this.saveJourney();
    if (i.take('load') && s?.kind === 'days' && (!this.pages.open || ['dead', 'day', 'pause'].includes(this.pages.name))) this.loadJourney();
    if (i.take('pace')) this.meter.toggle();
    if (this.pages.open || !s) return;
    if (i.take('help')) this.pages.show('controls', 'close');
    if (i.take('journal')) this.pages.show('journal', s);
    if (i.take('call') && s.kind === 'days' && !this.kit.open) this.far.ask('call');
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
      this.savedRegion(save);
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
      if (!s.begun && !s.over) this.pages.show('day', s.card());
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
    if (s.over === 'cleared') {
      const key = s.options.theme ?? 'district', best = this.settings.best;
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
    this.pages.playReplay?.(dt);
    const s = this.session;
    if (!s) return;
    const began = performance.now();
    // A fight that is over goes on until its page comes up, so the last to
    // fall is seen to fall.
    const running = !this.pages.open && s.begun && (!s.over || s.kind !== 'days');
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
    if (w.steps % 10 === 0) this.meter.show(this.renderer, this.camera.px);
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
      hostiles: w ? w.people.filter((p) => p.team === 'hostile' && p.state !== 'dead').length : 0, shots: w?.shots ?? 0, edits: w?.vox.edits ?? 0, sounds: this.audio.played, day: s?.day ?? null, floor: s?.floor ?? null, met: s?.met ?? null,
      draw: { ...this.renderer?.stats, px: this.camera.px }, frames: this.meter.total,
    };
  }
}

const app = new App();
globalThis.gunfight = { status: () => app.status(), app };
app.start();
if ('serviceWorker' in navigator && isSecureContext) navigator.serviceWorker.register('sw.js').catch(() => {});
