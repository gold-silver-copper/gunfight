// What the fight says about itself: the order, the body, the gun, the slots.

import { apart } from '../core/math.js';
import { spec } from '../data/catalogue.js';
import { doorTask } from '../sim/doors.js';
import { PARTS } from '../sim/people.js';
import { felt } from '../sim/body.js';
import { bleeding } from '../sim/health.js';
import { heldGun, spreadOf, wobble } from '../sim/weapon.js';
import { h, fill, text } from './dom.js';
import { icon } from './icons.js';
import { keyName } from './input.js';

const FIGURE = {
  head: [27, 2, 14, 14], torso: [21, 18, 26, 24], pelvis: [22, 43, 24, 11], upperArmL: [11, 19, 8, 17], forearmL: [9, 37, 8, 17], handL: [8, 55, 8, 7], upperArmR: [49, 19, 8, 17], forearmR: [51, 37, 8, 17], handR: [52, 55, 8, 7],
  thighL: [21, 55, 11, 20], shinL: [21, 76, 10, 20], footL: [18, 97, 13, 6], thighR: [36, 55, 11, 20], shinR: [37, 76, 10, 20], footR: [37, 97, 13, 6],
};

const PART_NAME = {
  head: 'HEAD', torso: 'CHEST', pelvis: 'HIP',
  upperArmL: 'LEFT ARM', forearmL: 'LEFT FOREARM', handL: 'LEFT HAND',
  upperArmR: 'RIGHT ARM', forearmR: 'RIGHT FOREARM', handR: 'RIGHT HAND',
  thighL: 'LEFT THIGH', shinL: 'LEFT SHIN', footL: 'LEFT FOOT',
  thighR: 'RIGHT THIGH', shinR: 'RIGHT SHIN', footR: 'RIGHT FOOT',
};

function gunWords(e) {
  if (e.reload) return { text: e.feel.toUpperCase(), low: e.feel === 'empty' || e.feel === 'nearly empty' };
  if (e.countable) return { text: e.n === 0 ? 'EMPTY' : `${e.n} OF ${e.max}`, low: e.n <= 1 };
  const base = e.hasFeed ? e.feel.toUpperCase() : e.belt ? 'NO BELT' : 'NO MAG';
  const words = e.chamber === null ? base : `${base}, ${e.chamber ? 'CHAMBERED' : 'CHAMBER EMPTY'}`;
  return { text: words, low: !e.hasFeed || e.feel === 'empty' || e.feel === 'nearly empty' || e.chamber === false };
}

export class Hud {
  constructor(root, input) {
    this.root = root;
    this.input = input;
    const ns = 'http://www.w3.org/2000/svg';
    this.figure = document.createElementNS(ns, 'svg');
    this.figure.setAttribute('viewBox', '0 0 68 106');
    this.figure.setAttribute('class', 'figure');
    this.figure.setAttribute('aria-hidden', 'true');
    this.limbs = {};
    for (const [name, [x, y, w, hh]] of Object.entries(FIGURE)) {
      const r = document.createElementNS(ns, 'rect');
      for (const [k, v] of Object.entries({ x, y, width: w, height: hh, rx: 2 })) r.setAttribute(k, v);
      this.figure.append(r);
      this.limbs[name] = r;
    }
    this.left = h('div.line.line-left', { id: 'order' });
    this.right = h('div.line.line-right', { id: 'where' });
    this.wounds = h('div.wounds', { role: 'status' });
    this.state = h('div.state');
    this.gun = h('div.gun-name');
    this.gunSaid = h('div.gun-said', { role: 'status' });
    this.more = h('div.gun-more');
    this.slots = h('div.slots');
    this.prompt = h('div.prompt', { role: 'status' });
    this.notes = h('div.notes', { role: 'status' });
    this.shouts = h('div.shouts', { 'aria-hidden': 'true' });
    this.task = h('div.task', h('i'));
    this.cursor = h('div.cursor', { 'aria-hidden': 'true' }, h('i.n'), h('i.e'), h('i.s'), h('i.w'), h('u'));
    fill(root, this.left, this.right, h('div.body', this.figure, h('div.vitals', this.wounds, this.state)), h('div.arms', this.gun, this.gunSaid, this.more), this.slots, this.prompt, this.notes, this.shouts, this.task, this.cursor);
    this.clear();
  }

  clear() {
    this.said = [];
    this.voices = [];
    this.gunMemory = null;
    this.bodyMemory = null;
    this.hitUntil = 0;
  }

  /** Keeps for a few seconds what the player just learned on this step. */
  take(world) {
    const me = world.player;
    if (!me) return;
    const now = performance.now();
    for (const e of world.events) {
      if (e.kind === 'checked' && e.person === me.id) this.gunMemory = { gun: e.gun, ...gunWords(e), until: now + 3200 };
      else if (e.kind === 'handled' && e.what === 'dry' && e.by === me.id) this.gunMemory = { gun: me.hands?.id ?? null, text: 'CLICK', low: true, until: now + 2500 };
      else if (e.kind === 'inspected' && e.person === me.id) this.bodyMemory = { wounds: e.wounds, until: now + 5000 };
      else if (e.kind === 'wounded' && e.person === me.id) this.hitUntil = now + 1500;
    }
  }

  note(message, time = 3.2) {
    this.said.push({ message, until: performance.now() + time * 1000 });
    if (this.said.length > 4) this.said.shift();
  }

  update(session, camera, menu) {
    const w = session.world, me = session.me, lines = session.lines(), now = performance.now();
    text(this.left, lines.left);
    text(this.right, lines.right);
    const looked = this.bodyMemory && this.bodyMemory.until > now ? this.bodyMemory.wounds : null;
    const wounded = {};
    // Pain is masked by fear right after a hit; as that drains, the hurt limb comes up.
    const feel = looked ? 1 : Math.min(1, felt(me) * 3);
    if (looked) for (const q of looked) wounded[q.part] = Math.max(wounded[q.part] ?? 0, q.open ? 1 : 0.35);
    else for (const q of me.wounds) wounded[q.part] = Math.max(wounded[q.part] ?? 0, (q.open && !q.tied ? 1 : 0.35) * feel);
    const limb = { upperArmL: 'armL', forearmL: 'armL', upperArmR: 'armR', forearmR: 'armR', thighL: 'legL', shinL: 'legL', thighR: 'legR', shinR: 'legR', torso: 'lung' };
    for (const part of PARTS) {
      const k = Math.min(1, Math.max(wounded[part] ?? 0, (limb[part] ? me.limbs[limb[part]] : 0) * 0.8 * feel));
      const colour = k > 0.75 ? '#d5402f' : k > 0.3 ? '#c98a3a' : k > 0.05 ? '#a9a45c' : '#7e8a84';
      if (this.limbs[part].getAttribute('fill') !== colour) this.limbs[part].setAttribute('fill', colour);
    }
    text(this.wounds, looked ? (looked.length === 0 ? 'NO WOUNDS' : looked.map((q) => `${PART_NAME[q.part] ?? q.part.toUpperCase()}: ${q.state.toUpperCase()}`).join('\n')) : '');
    const bleed = bleeding(me), bits = [];
    if (now < this.hitUntil) bits.push('HIT');
    if (me.state === 'down') bits.push('CRAWLING');
    if (bleed > 0 && (bleed >= 0.25 || me.hp < 70)) bits.push('BLEEDING');
    if (me.limbs.lung > 0.15 || me.stamina < 0.25) bits.push('SHORT OF BREATH');
    if (Math.max(me.limbs.legL, me.limbs.legR) > 0.4) bits.push('LIMPING');
    if (me.deaf > 0.3) bits.push('EARS RINGING');
    if (me.load > 32) bits.push('HEAVY LOAD');
    if (me.stance === 'crouch' && me.state === 'up') bits.push('CROUCHED');
    if (session.dark) bits.push('IN THE DARK');
    text(this.state, bits.join('\n'));
    this.arms(w, me, now);
    this.quick(w, me);
    this.pointer(w, me, camera, menu);
    text(this.prompt, this.prompting(session, w, me));
    for (const n of w.notes) this.note(n.text);
    w.notes = [];
    this.said = this.said.filter((n) => n.until > now);
    text(this.notes, this.said.map((n) => n.message).join('\n'));
    this.hear(w, camera, now);
    const t = me.task;
    this.task.hidden = !t || t.time < 0.5;
    if (t) this.task.firstChild.style.width = `${Math.min(100, (t.t / t.time) * 100)}%`;
  }

  arms(w, me, now) {
    const gun = heldGun(me), item = me.hands;
    if (!gun) {
      text(this.gun, item ? spec(item).name.toUpperCase() : 'EMPTY HANDS');
      text(this.gunSaid, '');
      this.gunSaid.classList.remove('low');
      text(this.more, item && spec(item).kind === 'grenade' ? 'CLICK TO THROW' : '');
      return;
    }
    const d = spec(gun), f = me.held.f;
    text(this.gun, `${d.name.toUpperCase()}   ${d.modes[gun.mode].toUpperCase()}`);
    const mem = this.gunMemory && this.gunMemory.until > now && this.gunMemory.gun === gun.id ? this.gunMemory : null;
    text(this.gunSaid, mem ? mem.text : '');
    this.gunSaid.classList.toggle('low', !!mem?.low);
    const bits = [];
    if (d.family) {
      const spares = w.items.ownedBy(me).filter((i) => spec(i).family === d.family && i.place.at !== 'mag' && spec(i).cartridge === d.cartridge);
      bits.push(spares.length > 0 ? `${spares.length} ${d.action === 'belt' ? 'BELT' : 'MAG'}${spares.length === 1 ? '' : 'S'}` : 'NO SPARES');
    } else bits.push(`${w.items.ownedBy(me).filter((i) => spec(i).cartridge === d.cartridge && spec(i).kind === 'ammo').reduce((s, i) => s + i.n, 0)} LOOSE`);
    if (f.quiet) bits.push('QUIET');
    if (f.laser) bits.push('LASER');
    if (me.torch) bits.push('TORCH');
    if (me.ears > 0.5) bits.push('EAR PRO');
    if (gun.clean < 0.7) bits.push('FOULED');
    text(this.more, bits.filter(Boolean).join('   '));
  }

  quick(w, me) {
    const own = w.items.ownedBy(me);
    const key = `${me.quick.join()}|${own.map((i) => `${i.def}${i.uses ?? ''}`).join()}|${me.slots.map((i) => i?.id).join()}|${me.task?.key ?? ''}`;
    if (key === this.quickKey) return;
    this.quickKey = key;
    const cell = (k, item, n, on) => h(`div.quick${on ? '.on' : ''}`, h('kbd', keyName(k)), item ? h('img', { src: icon(item), alt: spec(item).name }) : null, n > 1 ? h('span.n', n) : null);
    fill(this.slots, [0, 1, 2].map((n) => (me.slots[n] ? cell(this.input.keys[`slot${n + 1}`], me.slots[n], 0) : null)), me.quick.map((id, n) => {
      const all = id ? own.filter((i) => i.def === id) : [];
      return all.length > 0 ? cell(this.input.keys[`quick${(n + 4) % 10}`], all[0], all.reduce((s, i) => s + (spec(i).uses < 10 ? i.uses ?? 1 : 1), 0), me.task?.key === n + 3) : null;
    }));
  }

  prompting(session, w, me) {
    if (me.state === 'dead') return '';
    const item = w.underHand(me), k = keyName(this.input.keys.use);
    if (item) return `[${k}] TAKE ${spec(item).name.toUpperCase()}`;
    const door = w.doorNear(me), task = doorTask(me, door);
    if (task) return `[${k}] ${task === 'rig' ? 'RIG DOOR' : 'TAKE GRENADE OFF'}`;
    if (door) return `[${k}] DOOR`;
    const own = session.prompt();
    const near = w.people.find((p) => p !== me && (p.state === 'dead' || p.surrendered) && apart(p, me) < 1.4);
    if (own) return own.replace(/\[(use|call)\]/, (_, id) => `[${keyName(this.input.keys[id])}]`);
    const grip = session.grips && `[${keyName(this.input.keys.grip)}] ${session.grips}`;
    if (near || w.stores.some((s) => apart(s.place, me) < 1.5)) return [`[${keyName(this.input.keys.kit)}] SEARCH`, grip].filter(Boolean).join('   ');
    return grip;
  }

  /** The crosshair opens to where a shot may go. */
  pointer(w, me, camera, menu) {
    const { point: { x, y }, aimed: aim } = camera;
    this.cursor.hidden = menu || me.state === 'dead';
    const gun = heldGun(me);
    const d = apart(aim, me);
    const spread = gun ? wobble(me) + spreadOf(gun, me.held.f) + Math.hypot(me.recoil.p, me.recoil.y) * 0.7 : 0.02;
    const gap = Math.min(70, Math.max(3, spread * d * camera.ppc));
    this.cursor.style.transform = `translate(${x}px, ${y}px)`;
    this.cursor.style.setProperty('--gap', `${gap.toFixed(1)}px`);
    this.cursor.classList.toggle('lowered', !gun || me.ready < 0.6 || !!me.task);
    const over = w.people.find((p) => p !== me && p.surrendered && p.state !== 'dead' && p.vis > 0.3 && apart(p, aim) < 0.7);
    text(this.cursor.lastChild, over ? 'SURRENDERED' : '');
  }

  /** Shouts are written where they came from, by how well they were heard. */
  hear(w, camera, now) {
    for (const s of w.sounds) {
      if (s.e.kind !== 'shout' || s.level < 34) continue;
      this.voices.push({ x: s.e.x, y: s.e.y, words: s.e.words, until: now + 1300, faint: s.level < 52 || s.loss > 20 });
    }
    this.voices = this.voices.filter((v) => v.until > now).slice(-6);
    const key = this.voices.map((v) => v.words + v.until).join();
    if (key !== this.voiceKey) {
      this.voiceKey = key;
      fill(this.shouts, this.voices.map((v) => h(v.faint ? 'span.faint' : 'span', v.words)));
    }
    [...this.shouts.children].forEach((el, i) => {
      const v = this.voices[i];
      if (!v) return;
      const [sx, sy] = camera.toScreen(v.x, v.y);
      el.style.transform = `translate(${Math.round(Math.max(60, Math.min(innerWidth - 60, sx)))}px, ${Math.round(Math.max(60, Math.min(innerHeight - 60, sy - 34)))}px) translate(-50%, -100%)`;
    });
  }
}
