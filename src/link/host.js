// Plays a session and tells the page of it. It runs in a worker, so a slow
// step holds up no frame; the same host can run in the page for the tests.

import { adopt, lead } from '../modes/auto.js';
import { QuickFight, Sandbox } from '../modes/quick.js';
import { Walk } from '../land/walk.js';
import { explode } from '../sim/blasts.js';
import { grips } from '../sim/grip.js';
import { split, unload } from '../sim/items.js';
import { bindQuick } from '../sim/loadout.js';
import { hidden } from '../sim/sight.js';
import { LastFight } from './death.js';
import { resumeLand, saveLand } from './land.js';
import { Teller } from './tell.js';

const SESSIONS = { land: (o) => new Walk(o), quick: (o) => new QuickFight(o), sandbox: (o) => new Sandbox(o) };
/** Steps of the fight played to nobody. */
const REHEARSAL = 900;
/** The land is kept every so often (steps), as nothing else ends there. */
const KEEPS = 60 * 60;
/** What is asked that the land is kept after at once. */
const SAVES = new Set(['save', 'begin', 'another', 'sleep']);

export class Host {
  /** `answer` is called with every answer and what of it may be handed over. */
  constructor(answer) {
    this.answer = answer;
    this.session = null;
    this.teller = null;
    this.practice = this.rehearsal();
  }

  /** Does what is asked: { id, ask, ... }. Every asking has one answer. */
  hear(message) {
    if (this.busy) return this.busy.then(() => this.hear(message));
    const { id, ask, ...rest } = message;
    const answer = (out) => this.answer({ id, out }, handed(out));
    const fail = (e) => this.answer({ id, error: e.message });
    const later = (work) => { this.busy = work.then(answer).catch(fail).finally(() => { this.busy = null; }); };
    try {
      if (ask === 'resume') {
        this.stamp = rest.stamp;
        return void later(resumeLand(this.stamp).then((s) => this.take(s)));
      }
      const was = this.session?.over, out = ask === 'save' ? {} : this[ask](rest) ?? {}, s = this.session, died = !was && !!s?.over;
      if (s?.kind === 'land' && (SAVES.has(ask) || died)) {
        later(Promise.resolve(this.writing).then(() => {
          if (ask === 'begin') this.stamp = rest.previous;
          return saveLand(this, died);
        }).then((save) => ({ ...out, save })));
      } else {
        if (ask === 'go' && s?.kind === 'land') this.keep(out);
        answer(out);
      }
    } catch (e) {
      fail(e);
    }
  }

  /** Keeps the land now and then. The fight waits while it is packed, not while it is written; how that went is told with a later step. */
  keep(out) {
    const { over, world: w } = this.session;
    if (this.wrote) out.save = this.wrote;
    this.wrote = null;
    if (over || w.sliding || this.writing || w.steps - this.savedAt < KEEPS) return;
    this.writing = saveLand(this).then((save) => { this.wrote = save; }).finally(() => { this.writing = null; });
  }

  begin({ kind, options, look = null }) {
    const session = SESSIONS[kind](options);
    if (look) session.me.look = look;
    return this.take(session);
  }

  take(session) {
    this.session?.end?.();
    this.session = session;
    this.savedAt = session.world.steps;
    return this.arrive();
  }

  /** The ground the session is on, whole. */
  arrive() {
    this.teller = new Teller(this.session.world);
    this.fight = new LastFight();
    const ground = this.teller.ground();
    return { ground, news: this.tell(true) };
  }

  /** What the page is told after a step, or after anything that may change something. */
  tell(whole = false) {
    const s = this.session, { over, clock } = s;
    const facts = { over, clock, date: s.date, dark: hidden(s.world, s.me), grips: grips(s.world, s.me) };
    if (whole) Object.assign(facts, { kind: s.kind, options: s.options, short: s.short, g: { gates: s.g.gates?.map(({ x, y }) => ({ x, y })) } });
    return { said: { facts, prompt: s.prompt() }, news: this.teller.tell() };
  }

  /** Plays a step for each intent, and tells of each. */
  go({ intents, watched }) {
    const s = this.session, { world: w, me } = s;
    return {
      news: intents.map((intent) => {
        const began = performance.now();
        if (watched) lead(s);
        else if (intent && me.state !== 'dead') me.intent = { ...sound(intent, me), act: this.resolved(intent.act) };
        s.step();
        if (w.steps % 30 === 0) bindQuick(w, me);
        const replay = this.fight?.record(w), cost = performance.now() - began, update = this.tell();
        if (replay) {
          update.said.facts.replay = replay;
          this.fight = null;
        }
        return { ...update, cost };
      }),
    };
  }

  /** An act with the things it names, or none if one is gone. */
  resolved(act) {
    if (act?.do !== 'move') return act;
    const { items } = this.session.world, item = items.get(act.item), to = { ...act.to };
    for (const k of ['in', 'item']) if (to[k] !== undefined) to[k] = items.get(to[k]);
    return item && to.in !== null && to.item !== null ? { ...act, item, to } : null;
  }

  /** Splits a heap or empties a feed; says why not if it cannot be. */
  kit({ what, item }) {
    const { world, me } = this.session, i = world.items.get(item);
    return { why: i ? ({ split, unload }[what](world, me, i).why ?? '') : '' };
  }

  sleep() {
    const why = this.session.awake();
    if (why) return { message: why };
    const message = this.session.sleep();
    return { ...this.arrive(), message };
  }

  another() {
    this.session.another();
    return this.arrive();
  }

  leave() {
    this.session?.end?.();
    this.fight = null;
    this.session = null;
    this.teller = null;
  }

  /** A fight nobody sees, so that no part of the game is run for the first time in one that is. */
  * rehearsal() {
    const s = new QuickFight({ seed: 2, theme: 'home' }), clone = globalThis.structuredClone;
    adopt(s);
    yield;
    const teller = new Teller(s.world);
    clone(teller.ground());
    for (let k = 0; k < REHEARSAL && !s.over; k++) {
      lead(s);
      s.me.hp = 100;
      if (k % 150 === 100) explode(s.world, { x: s.me.x + 5, y: s.me.y, z: 0.3, charge: 0.25, fragments: 800 });
      s.step();
      clone(teller.tell());
      yield;
    }
  }

  /** Goes on with the rehearsal for `ms`. Returns whether there is more of it. */
  rehearse(ms) {
    const until = performance.now() + ms;
    while (this.practice && performance.now() < until) if (this.practice.next().done) this.practice = null;
    return this.practice !== null;
  }
}

/** An intent of numbers only: what is none would spread to all it touches. */
function sound(intent, me) {
  const out = { ...intent }, or = { walkX: 0, walkY: 0, lean: 0, aimX: me.aimX, aimY: me.aimY, aimZ: null };
  for (const k of Object.keys(or)) if (!Number.isFinite(out[k])) out[k] = or[k];
  return out;
}

/** The buffers in an answer that are its own, to hand over and not copy. */
function handed(out) {
  const g = out.ground, of = [g?.ground, g?.roof, g?.vox.index, g?.vox.store, g?.nav.fine, g?.nav.level, g?.nav.way];
  for (const n of [out.news, ...(Array.isArray(out.news) ? out.news : [])]) {
    const t = n?.news?.steps === undefined ? null : n.news;
    if (t?.changes) for (const { box } of t.changes) if (box) of.push(box.cells, box.index, box.ground, box.roof);
    if (t) of.push(t.people.parts, t.bricks?.at, t.bricks?.is, t.bricks?.cells);
  }
  return of.filter(Boolean).map((a) => a.buffer);
}
