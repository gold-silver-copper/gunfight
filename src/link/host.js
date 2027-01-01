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
import { Keeper } from './land.js';
import { Teller } from './tell.js';

const SESSIONS = { land: (o) => new Walk(o), quick: (o) => new QuickFight(o), sandbox: (o) => new Sandbox(o) };
/** Steps of the fight played to nobody. */
const REHEARSAL = 900;

export class Host {
  /** `answer` is called with every answer and what of it may be handed over. */
  constructor(answer) {
    this.answer = answer;
    this.session = null;
    this.teller = null;
    this.keeper = new Keeper();
    this.practice = this.rehearsal();
    this.line = Promise.resolve();
  }

  /** Does what is asked, { id, ask, ... }, one thing after another. Every asking has one answer. */
  hear({ id, ask, ...rest }) {
    return (this.line = this.line.then(() => this[ask](rest)).then((out = {}) => this.answer({ id, out }, handed(out))).catch((e) => this.answer({ id, error: e.message })));
  }

  async begin({ kind, options, previous, look = null }) {
    const session = SESSIONS[kind](options);
    if (look) session.me.look = look;
    const out = this.take(session);
    if (kind !== 'land') return out;
    await this.keeper.writing;
    this.keeper.stamp = previous;
    return this.kept(out);
  }

  async resume({ stamp }) {
    return this.take(await this.keeper.open(stamp));
  }

  /** An answer, once the land is kept as it is now. */
  async kept(out = {}, death = false) {
    return { ...out, save: await this.keeper.save(this.session, death) };
  }

  save() { return this.kept(); }

  take(session) {
    this.session?.end?.();
    this.session = session;
    return this.arrive();
  }

  /** The ground the session is on, whole. */
  arrive() {
    this.teller = new Teller(this.session.world);
    this.fight = new LastFight();
    const ground = this.teller.ground();
    return { ground, ...this.tell(true) };
  }

  /** What the page is told after a step, or after anything that may change something. */
  tell(whole = false) {
    const s = this.session, { over, clock } = s;
    const facts = { over, clock, date: s.date, prompt: s.prompt(), dark: hidden(s.world, s.me), grips: grips(s.world, s.me) };
    if (whole) Object.assign(facts, { kind: s.kind, options: s.options, short: s.short, g: { gates: s.g.gates?.map(({ x, y }) => ({ x, y })) } });
    return { facts, news: this.teller.tell() };
  }

  /** Plays a step for each intent, and tells of each. */
  go({ intents, watched }) {
    const s = this.session, { world: w, me, over } = s;
    const out = {
      news: intents.map((intent) => {
        const began = performance.now();
        if (watched) lead(s);
        else if (intent && me.state !== 'dead') me.intent = { ...sound(intent, me), act: this.resolved(intent.act) };
        s.step();
        if (w.steps % 30 === 0) bindQuick(w, me);
        const replay = this.fight?.record(w), cost = performance.now() - began, update = this.tell();
        if (replay) {
          update.facts.replay = replay;
          this.fight = null;
        }
        return { ...update, cost };
      }),
    };
    if (s.kind !== 'land') return out;
    return s.over && !over ? this.kept(out, true) : { ...out, save: this.keeper.now(s) };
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
    return this.kept({ ...this.arrive(), message }, this.session.over === 'dead');
  }

  another() {
    this.session.another();
    return this.kept(this.arrive());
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
  for (const { news: t } of Array.isArray(out.news) ? out.news : out.news ? [out] : []) {
    for (const { box } of t.changes ?? []) if (box) of.push(box.cells, box.index, box.ground, box.roof);
    of.push(t.people.parts, t.bricks?.at, t.bricks?.is, t.bricks?.cells);
  }
  return of.filter(Boolean).map((a) => a.buffer);
}
