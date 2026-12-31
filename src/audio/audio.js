// The ears: what the simulation says reached the player, played where it came
// from. Level is the hearing rule's own; matter between dulls it; it is late
// by the speed of sound.

import { apart, clamp } from '../core/math.js';
import { strain } from '../sim/body.js';
import { bleeding } from '../sim/health.js';
import { BREAK, MATERIALS } from '../sim/materials.js';
import { RATE, recipes } from './synth.js';

const VOICES = 44;
const FAMILY = Object.keys(BREAK);
const STEP_ON = ['soft', 'gravel', 'hard', 'soft', 'hard', 'hard', 'wood', 'soft', 'hard', 'wood', 'water'];
/** The level (dB) a sound of full strength is taken to have at the ear. */
const FULL = 118;

export class Audio {
  constructor() {
    this.ctx = null;
    this.bank = new Map();
    this.recipes = recipes();
    this.volume = 0.8;
    this.calm = false;
    this.live = 0;
    this.played = 0;
    this.beds = new Map();
    this.beatAt = 0;
  }

  /** Opens the device; a browser allows it only after a key or a click. */
  start() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const Kind = globalThis.AudioContext ?? globalThis.webkitAudioContext;
    if (!Kind) return;
    try {
      this.ctx = new Kind({ latencyHint: 'interactive' });
    } catch {
      return;
    }
    const c = this.ctx;
    this.out = c.createGain();
    this.out.gain.value = this.volume;
    // A limiter keeps a room full of rifles from clipping.
    const limit = c.createDynamicsCompressor();
    limit.threshold.value = -12;
    limit.knee.value = 8;
    limit.ratio.value = 12;
    limit.attack.value = 0.002;
    limit.release.value = 0.16;
    this.dull = c.createBiquadFilter();
    this.dull.type = 'lowpass';
    this.dull.frequency.value = 19000;
    this.dull.connect(limit);
    limit.connect(this.out);
    this.out.connect(c.destination);
    this.echo = { room: this.space(0.42, 5200, [0.011, 0.017, 0.023]), open: this.space(1.7, 1500, [0.09, 0.17, 0.31]) };
    // The bank is made a little at a time so the page never stops for it.
    const todo = Object.keys(this.recipes);
    const next = () => {
      const until = performance.now() + 6;
      while (todo.length > 0 && performance.now() < until) this.take(todo.shift());
      if (todo.length > 0) setTimeout(next, 4);
    };
    next();
  }

  /** The sound of a place: early returns off walls, then a fading wash. */
  space(seconds, cut, early) {
    const c = this.ctx, n = Math.floor(seconds * c.sampleRate), buf = c.createBuffer(2, n, c.sampleRate);
    for (let side = 0; side < 2; side++) {
      const d = buf.getChannelData(side), k = 1 - Math.exp((-2 * Math.PI * cut) / c.sampleRate);
      let low = 0;
      for (let i = 0; i < n; i++) {
        const t = i / n;
        low += ((Math.random() * 2 - 1) * Math.min(1, t * 24) * (1 - t) ** 2 * Math.exp(-4.2 * t) - low) * k;
        d[i] = low;
      }
      early.forEach((at, i) => { d[Math.floor((at * (1 + side * 0.13)) * c.sampleRate)] += 0.5 / (i + 1); });
    }
    const conv = c.createConvolver();
    conv.buffer = buf;
    conv.connect(this.dull);
    return conv;
  }

  take(name) {
    let b = this.bank.get(name);
    if (b || !this.ctx || !this.recipes[name]) return b;
    b = this.recipes[name]().map((data) => {
      const buf = this.ctx.createBuffer(1, data.length, RATE);
      buf.copyToChannel(data, 0);
      return buf;
    });
    this.bank.set(name, b);
    return b;
  }

  setVolume(v) {
    this.volume = clamp(v, 0, 1);
    if (this.out) this.out.gain.value = this.volume;
  }

  play(name, { gain = 1, pan = 0, dull = 20000, late = 0, rate = 1, take = -1, wet = 0, room = false } = {}) {
    if (!this.ctx || this.ctx.state !== 'running' || this.live >= VOICES || gain < 0.004) return;
    const b = this.take(name);
    if (!b) return;
    const c = this.ctx, src = c.createBufferSource(), g = c.createGain(), p = c.createStereoPanner();
    src.buffer = b[take >= 0 ? take % b.length : Math.floor(Math.random() * b.length)];
    src.playbackRate.value = rate * (0.96 + Math.random() * 0.08);
    g.gain.value = Math.min(1.2, gain);
    p.pan.value = clamp(pan, -1, 1);
    let last = src;
    if (dull < 16000) {
      const f = c.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = Math.max(120, dull);
      last.connect(f);
      last = f;
    }
    last.connect(g);
    g.connect(p);
    p.connect(this.dull);
    let send = null;
    if (wet > 0.01) {
      send = c.createGain();
      send.gain.value = wet;
      p.connect(send);
      send.connect(room ? this.echo.room : this.echo.open);
    }
    src.start(c.currentTime + late);
    this.live++;
    this.played++;
    src.onended = () => {
      this.live--;
      p.disconnect();
      send?.disconnect();
    };
  }

  /** Plays one step's heard sounds, loudest first. */
  hear(world) {
    if (!this.ctx) return;
    const me = world.player;
    if (!me) return;
    const list = world.sounds.length > 14 ? [...world.sounds].sort((a, b) => b.level - a.level).slice(0, 14) : world.sounds;
    for (const s of list) this.one(world, me, s);
  }

  one(world, me, { e, level, loss, d, own }) {
    const side = own ? 0 : clamp((e.x - me.x) / Math.max(3, d), -1, 1) * 0.85;
    const at = {
      gain: Math.min(1, 10 ** ((level - FULL) / 34)), pan: side, late: own ? 0 : Math.min(0.3, d / 343),
      dull: Math.min(20000, 20000 * Math.exp(-loss / 17) * Math.exp(-d / 90)),
    };
    // Loud things ring in the place they happen; far ones are mostly echo.
    at.room = world.sky.indoors || world.roofed(e.x, e.y);
    at.wet = ({ shot: 0.5, blast: 0.7, kick: 0.3, door: 0.3, shout: 0.35, struck: 0.18, broke: 0.2, thud: 0.3, step: 0.05, ricochet: 0.35, handled: 0.06 }[e.kind] ?? 0.08) * (at.room ? 1 : 0.75) * (1 + Math.min(1.6, d / 26));
    const m = MATERIALS[e.m], family = m ? FAMILY[m.breaks] : 'soft';
    const play = (name, more = {}) => this.play(name, { ...at, ...more, gain: at.gain * (more.gain ?? 1) });
    switch (e.kind) {
      case 'shot':
        if (e.quiet) play(`quiet.${e.voice}`, { gain: 1.4 });
        else if (d > 45 || loss > 45) play('far');
        else play(`shot.${e.voice}`);
        if (e.crack && !own && d > 6 && d < 60) play('crack', { gain: 0.35, late: 0 });
        break;
      case 'nearMiss': play(e.fast ? 'crack' : 'whizz', { gain: 1.1 }); break;
      case 'ricochet': play('ricochet'); break;
      case 'struck': play(`hit.${family}`, { gain: 1.3 }); break;
      case 'broke': if (e.count > 7) play(`fall.${family}`, { gain: 1.4 }); else if (m?.breaks === BREAK.glass) play('hit.glass', { gain: 1.3 }); break;
      case 'struckBody': play(e.stopped ? 'plate' : 'flesh', { gain: 1.5 }); break;
      case 'plate': play('plate', { gain: 1.2 }); break;
      case 'step': play(`step.${e.glass ? 'glass' : STEP_ON[e.ground] ?? 'hard'}`, { gain: own ? 0.9 : 2.2 }); break;
      case 'handled': play(`act.${e.what}`, { gain: own ? 3 : 2.6 }); break;
      case 'cloth': play('cloth', { gain: own ? 3 : 1.5 }); break;
      case 'whoosh': play('whoosh', { gain: 3 }); break;
      case 'kick': play(e.on ? 'thump' : 'slam', { gain: 1.2 }); break;
      case 'door': play(e.slam ? 'slam' : 'creak', { gain: e.slam ? 1.2 : 2.4 }); break;
      case 'blast': play(e.fuel ? 'fire' : 'blast', { gain: 1.3 }); break;
      case 'smokePop': play('hiss', { gain: 2 }); break;
      case 'clink': play('clink', { gain: 1.6 }); break;
      case 'thud': play(e.mass > 25 ? `fall.${family}` : `hit.${family}`, { gain: 1.4, rate: e.mass > 25 ? 0.7 : 0.85 }); break;
      case 'shove': play(`fall.${family}`, { gain: own ? 1.6 : 1.4, rate: 0.6 }); break;
      case 'case': this.play(e.shell ? 'shellCase' : 'case', { gain: own ? 0.5 : 0.2, pan: side, late: 0.35 + Math.random() * 0.2 }); break;
      case 'shout': play(`voice.${e.what}`, { gain: 1.7, take: e.voice }); break;
      case 'surrender': play('voice.surrender', { gain: 1.7 }); break;
      case 'down': play('voice.pain', { gain: 1.6 }); break;
      case 'died': play('voice.death', { gain: 1.4 }); play('thump', { late: 0.35 }); break;
      case 'vault': play('cloth', { gain: 3 }); break;
      case 'radio': play('radio', { gain: 2 }); break;
      default:
    }
  }

  /** The beds and the body's own sounds, once a frame. */
  ambient(world, now) {
    if (!this.ctx || !world?.player) return;
    const me = world.player, s = world.sky, under = s.indoors || world.roofed(me.x, me.y);
    this.bed('rain', s.rain * (under ? 0.12 : 0.34), under ? 900 : 12000);
    this.bed('wind', (under ? 0.03 : 0.1) * (1 + s.snow), under ? 300 : 900);
    this.bed('hum', under && world.lamps.some((l) => l.on && apart(l, me) < 5) ? 0.035 : 0, 900);
    this.bed('ring', this.calm ? 0 : me.deaf * 0.16, 20000);
    this.bed('breath', this.calm || me.state === 'dead' ? 0 : clamp((0.55 - me.stamina) * 0.5 + me.limbs.lung * 0.3, 0, 0.3), 2400);
    this.dull.frequency.setTargetAtTime(this.calm ? 19000 : 19000 * Math.exp(-me.deaf * 3.4), this.ctx.currentTime, 0.05);
    const pulse = me.state === 'dead' ? 0 : clamp(Math.max(strain(me) - 0.12, (55 - me.hp) / 60, bleeding(me) * 0.5), 0, 1);
    if (!this.calm && pulse > 0.05 && now > this.beatAt) {
      this.beatAt = now + 0.95 - pulse * 0.42;
      this.play('beat', { gain: 0.25 + pulse * 0.6 });
    }
  }

  bed(name, gain, cut) {
    let b = this.beds.get(name);
    if (!b) {
      if (gain < 0.003) return;
      const buf = this.take(`bed.${name}`);
      if (!buf) return;
      const c = this.ctx;
      b = { src: c.createBufferSource(), f: c.createBiquadFilter(), g: c.createGain() };
      b.src.buffer = buf[0];
      b.src.loop = true;
      b.f.type = 'lowpass';
      b.g.gain.value = 0;
      b.src.connect(b.f);
      b.f.connect(b.g);
      b.g.connect(this.dull);
      b.src.start();
      this.beds.set(name, b);
    }
    b.g.gain.setTargetAtTime(gain, this.ctx.currentTime, 0.12);
    b.f.frequency.setTargetAtTime(cut, this.ctx.currentTime, 0.12);
  }

  hush() {
    for (const b of this.beds.values()) b.g.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05);
  }
}
