// Plays a session and tells the page of it. It runs in a worker, so a slow
// step holds up no frame; the same host can run in the page for the tests.

import { keepJourney, openJourney } from '../campaign/keep.js';
import { adopt, lead } from '../modes/auto.js';
import { Days } from '../modes/days.js';
import { QuickFight, Sandbox } from '../modes/quick.js';
import { Roam } from '../region/play.js';
import { explode } from '../sim/blasts.js';
import { grips } from '../sim/grip.js';
import { split, unload } from '../sim/items.js';
import { bindQuick } from '../sim/loadout.js';
import { hidden } from '../sim/sight.js';
import { LastFight } from './death.js';
import { resumeRegion, saveRegion } from './region.js';
import { Teller } from './tell.js';

const SESSIONS = { region: (o) => new Roam(o), quick: (o) => new QuickFight(o), sandbox: (o) => new Sandbox(o), days: ({ seed, ...o }) => new Days(seed, o) };
/** Steps of the fight played to nobody. */
const REHEARSAL = 900;

export class Host {
  /** `answer` is called with every answer and what of it may be handed over. */
  constructor(answer) {
    this.answer = answer;
    this.session = null;
    this.teller = null;
    /** How the player has chosen to look, if they have. */
    this.look = null;
    this.practice = this.rehearsal();
  }

  /** Does what is asked: { id, ask, ... }. Every asking has one answer. */
  hear(message) {
    if (this.busy) return this.busy.then(() => this.hear(message));
    const { id, ask, ...rest } = message;
    const answer = (out) => this.answer({ id, out }, handed(out));
    const fail = (e) => this.answer({ id, error: e.message });
    try {
      if (ask === 'resumeRegion') {
        this.look = null;
        this.stamp = rest.stamp;
        this.busy = resumeRegion(this.stamp).then((s) => answer(this.take(s))).catch(fail).finally(() => { this.busy = null; });
        return;
      }
      const before = this.session, world = before?.world, dead = before?.over;
      const out = ask === 'saveRegion' ? {} : this[ask](rest) ?? {};
      const s = this.session;
      if (s?.kind === 'region' && (ask === 'saveRegion' || ask === 'another' || ask === 'waitHere' || world !== s.world || (!dead && s.over))) {
        if (ask === 'begin') this.stamp = rest.previous;
        this.busy = saveRegion(this, !dead && !!s.over).then((save) => answer({ ...out, save })).catch(fail).finally(() => { this.busy = null; });
      } else answer(out);
    } catch (e) {
      fail(e);
    }
  }

  begin({ kind, options, look = null }) {
    this.look = look;
    return this.take(SESSIONS[kind](options));
  }

  open({ data, look = null }) {
    this.look = look;
    return this.take(openJourney(data));
  }

  take(session) {
    this.session = session;
    return this.arrive();
  }

  /** The ground the session is on, whole. */
  arrive() {
    if (this.look) this.session.me.look = this.look;
    if (this.session.kind === 'region') this.look = null;
    this.teller = new Teller(this.session.world);
    this.fight = new LastFight();
    const ground = this.teller.ground();
    return { ground, news: this.tell(true) };
  }

  /** What the page is told after a step, or after anything that may change something. */
  tell(whole = !this.session.begun) {
    const s = this.session, { over, begun, clock, floor, met, ending } = s;
    const facts = { over, begun, clock, floor, met, ending, holds: s.g.holds?.map(({ title, hold: { role, x, y, taken } }) => ({ title, role, x, y, taken })), radio: !!s.world.radio?.on, dark: hidden(s.world, s.me), grips: grips(s.world, s.me) };
    if (s.chart) Object.assign(facts, { chart: s.chart, canRest: s.canRest, hour: s.hour, bleeding: s.me.wounds.some((q) => q.open && !q.tied) });
    if (whole) Object.assign(facts, { kind: s.kind, options: s.options, short: s.short, day: s.day, practice: s.practice, seed: s.seed, today: s.today && { building: s.today.building }, g: places(s.g) });
    if (whole || over) Object.assign(facts, { log: s.log, posts: s.posts });
    return { said: { facts, lines: s.lines(), prompt: s.prompt(), card: s.card && !begun ? s.card() : null }, news: this.teller.tell() };
  }

  /** Plays a step for each intent, and tells of each. */
  go({ intents, watched }) {
    const s = this.session, news = [];
    for (const intent of intents) {
      const w = s.world, me = s.me, began = performance.now();
      if (watched) lead(s);
      else if (intent && me.state !== 'dead') me.intent = { ...intent, act: this.resolved(intent.act) };
      s.step();
      if (s.world.steps % 30 === 0) bindQuick(s.world, s.me);
      const replay = s.world === w && this.fight?.record(w);
      const cost = performance.now() - began;
      const update = s.world === w ? this.tell() : this.arrive();
      if (replay) {
        update.said.facts.replay = replay;
        this.fight = null;
      }
      news.push({ ...update, cost });
      if (s.world !== w || (s.over && s.kind === 'days')) break;
    }
    return { news };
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

  waitHere() {
    const message = this.session.waitHere();
    return { ...this.arrive(), message };
  }

  another() {
    this.session.another();
    return this.arrive();
  }

  beginDay() {
    this.session.begin();
    return { news: [this.tell()] };
  }

  rest() {
    this.session.rest();
    return { news: [this.tell()] };
  }

  otherRoad() {
    this.session.otherRoad();
    return this.arrive();
  }

  call() {
    this.session.call();
  }

  /** The journey to keep. One that is over is not kept: it may have ended since the page asked. */
  keep() {
    if (this.session.over) throw new Error('the journey is over');
    return { data: keepJourney(this.session) };
  }

  leave() {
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

/** What the page's map of a ground marks. */
const places = ({ search, arrived, exit, on, back, post, gates }) => ({ search, arrived, exit, on, back, post, gates: gates?.map(({ x, y }) => ({ x, y })) });

/** The buffers in an answer that are its own, to hand over and not copy. */
function handed(out) {
  const g = out.ground, of = [g?.ground, g?.roof, g?.vox.index, g?.vox.store, g?.nav.fine, g?.nav.level, g?.nav.way];
  for (const n of [out.news, ...(Array.isArray(out.news) ? out.news : [])]) {
    const t = n?.news?.steps === undefined ? null : n.news;
    if (t) of.push(t.people.parts, t.bricks?.at, t.bricks?.is, t.bricks?.cells);
  }
  return of.filter(Boolean).map((a) => a.buffer);
}
