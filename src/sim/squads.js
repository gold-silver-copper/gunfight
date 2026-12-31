// Squads: a few people who share what they know and are given parts to play.
// A squad knows only what one of its own has seen or heard. It gives orders;
// how each is carried out is for the mind that gets it (`bots.js`).

import { apart } from '../core/math.js';
import { CLASSES } from '../data/guns.js';
import { HOLDS } from './materials.js';
import { OPEN } from './nav.js';
import { spec } from '../data/catalogue.js';

/** Steps between a squad's decisions. */
const EVERY = 12;
/** How long news is acted on, and is fresh enough to attack on (s). */
const REMEMBER = 25, FRESH = 4;
/** How long flankers are waited for, and a fight goes on before help is called (s). */
const PATIENCE = 12, ALONE = 2.5;
/** A call takes this long to make (s); one broken off is tried again by another after so long, and costs those near some nerve. */
const CALLING = 2.5, AGAIN = 12, SHAKEN = 0.25;
/** About how far from the trouble whoever calls is (m): any further, and nobody could do anything about it. */
const STANDS_OFF = 12;
const HELP_FROM = 60;
/**
 * How a force fights: so many squads press at once, those nearest, while the
 * rest keep their distance; so many are on their way to whoever is known of,
 * with so long between sending two (s). Through a radio post it does all of it
 * faster than by itself, and once that is dead, slower. For its last place it
 * throws in all it has.
 */
const TEMPO = { alone: { pressing: 2, coming: 2, sending: 7 }, radio: { pressing: 3, coming: 3, sending: 5 }, silent: { pressing: 2, coming: 1, sending: 16 }, last: { pressing: 4, coming: 99, sending: 1 } };
const tempo = (world, q) => {
  const radio = radioOf(world, q);
  return world.lastStand && holdsIt(world, q) ? TEMPO.last : !radio ? TEMPO.alone : radio.on ? TEMPO.radio : TEMPO.silent;
};
/** Whose squad it is. */
const bandOf = (world, q) => world.person(q.of[0])?.team;
/** Whether a squad is of those who hold the ground: its radio is theirs, and so is what is taken from them. */
const holdsIt = (world, q) => bandOf(world, q) === (world.holder === undefined ? 'hostile' : world.holder);
const radioOf = (world, q) => (holdsIt(world, q) ? world.radio : null);
/** The other squads of the same band. */
const fellows = (world, q) => world.squads.filter((o) => o !== q && bandOf(world, o) === bandOf(world, q));
/** A grenade opens a wall whose voxels hold no more than this (J), and a squad tries one this often (s). */
const THIN = 20, SAPPING = 30;
/** A radio with less than this share of its set left is dead. While it lives, a call brings so many squads from anywhere. */
const WORKS = 0.6, CALLED = 2;
/** How far from a place a patrol sent that way may end up looking (m). */
const WIDE = 14;

/**
 * Makes a squad. It answers news within `reach` metres of where it stands, and
 * further off when it is sent, which one that `stays` never is.
 */
export function muster(world, people, { reach = 40, walks = false, stays = false } = {}) {
  if (people.length === 0) return;
  const home = { x: people.reduce((s, p) => s + p.x, 0) / people.length, y: people.reduce((s, p) => s + p.y, 0) / people.length };
  world.squads.push({ id: world.nextId++, of: people.map((p) => p.id), began: people.length, home, reach, walks, stays, plan: 'calm', news: null, at: null, since: 0, called: false, turn: 0, up: people.length, where: home });
}

/** Every squad's turn to decide, a few at a time. */
export function command(world) {
  world.squads.forEach((q, n) => { if ((world.steps + n * 5) % EVERY === 0) decide(world, q); });
  if (world.steps % EVERY !== 0) return;
  world.squads = world.squads.filter((q) => q.of.length > 0);
  const { radio } = world;
  if (radio?.on && radio.points.filter(([x, y, z]) => world.vox.at(x, y, z) !== 0).length < radio.points.length * WORKS) silence(world);
  send(world);
}

/** Their radio falls silent: nobody can be called from now on. Where there is no radio at all, sets carried by hand do. */
export function silence(world) {
  if (!world.radio?.on) return;
  world.radio.on = false;
  world.say(world.player, 'THEIR RADIO IS DEAD   EACH SQUAD IS ON ITS OWN');
}

/** Everyone still able is told to go for a place that was theirs, all at once. */
export function rouse(world, at) {
  world.lastStand = true;
  for (const q of world.squads.filter((o) => holdsIt(world, o))) {
    q.reach = Infinity;
    if (!q.news || world.time - q.news.at > FRESH) q.news = { id: null, x: at.x, y: at.y, at: world.time };
  }
}

/** The nearest squad with nothing to do, one that walks if there is one, goes to look about roughly where `at` is. */
export function patrolTo(world, at) {
  const [q] = world.squads.filter((s) => s.plan === 'calm' && s.up > 0 && !s.stays && holdsIt(world, s)).sort((a, b) => b.walks - a.walks || apart(a.where, at) - apart(b.where, at));
  const spot = q && world.nav.near(at.x + world.rng.range(-WIDE, WIDE), at.y + world.rng.range(-WIDE, WIDE), 6);
  if (!spot) return;
  const up = q.of.map((id) => world.person(id)).filter((p) => p?.mind && p.state === 'up' && !p.surrendered);
  q.walks = true;
  for (const { mind: m } of up) Object.assign(m, { posture: 'free', hurry: true, beat: null });
  if (up.length > 0) Object.assign(up[0].mind, { goal: spot, home: spot, waitAt: 0, path: null });
}

/** Sends the nearest squad that knows where to go, when too few are on their way. */
function send(world) {
  const now = world.time, knows = world.squads.filter((q) => q.up > 0 && q.news && holdsIt(world, q));
  if (knows.length === 0) return;
  const { coming, sending } = tempo(world, knows[0]);
  if (now < (world.sentAt ?? 0) + sending) return;
  const idle = knows.filter((q) => q.plan === 'hold');
  if (knows.length - idle.length >= coming) return;
  const [next] = idle.filter((q) => !q.stays).sort((a, b) => apart(a.where, a.news) - apart(b.where, b.news));
  if (!next) return;
  next.reach = Infinity;
  world.sentAt = now;
}

/** Bids someone do a thing. One who is opening a wall is left to it, which is over by itself soon enough. */
const order = (p, what, at = p) => { if (p.mind.order?.do !== 'breach') p.mind.order = { do: what, x: at.x, y: at.y, done: false }; };
/** Whether a squad is one that may go for whoever it knows of. */
const presses = (q) => q.plan !== 'fall' && apart(q.news, q.home) <= q.reach;
const attacking = (q) => q.plan === 'flank' || q.plan === 'assault';

function decide(world, q) {
  const of = q.of.map((id) => world.person(id)).filter((p) => p?.mind && p.state !== 'dead' && !p.surrendered);
  q.of = of.map((p) => p.id);
  const up = of.filter((p) => p.state === 'up'), now = world.time;
  q.up = up.length;
  if (q.calling) call(world, q, up);
  if (up.length > 0) q.where = { x: up[0].x, y: up[0].y };
  else return void (q.plan = 'down');
  for (const { mind: { foe } } of up) if (foe && (!q.news || foe.at > q.news.at)) q.news = { id: foe.id, x: foe.x, y: foe.y, at: foe.at };
  if (q.news && now - q.news.at > REMEMBER) q.news = null;
  // What one of them holds against someone, all of them come to.
  const grudges = new Set(up.flatMap((p) => [...(p.mind.grudges ?? [])]));
  if (grudges.size > 0) for (const p of up) p.mind.grudges = new Set(grudges);
  if (!q.news) return calm(world, q, up);
  const age = now - q.news.at;
  if (apart(q.news, q.home) > q.reach) return plan(q, 'hold', up, now);
  tell(world, q, up);
  if (q.began > 2 && up.length * 2 <= q.began && fallBack(world, q, up)) return;
  if (age > FRESH) return search(world, q, up);
  // Asked afresh each time of who is nearer, so no squad can keep a turn it does not use.
  const nearer = fellows(world, q).filter((o) => o.up > 0 && o.news && now - o.news.at < FRESH && presses(o) && apart(o.where, q.news) < apart(q.where, q.news));
  if (nearer.length >= tempo(world, q).pressing) return plan(q, 'wait', up, now);
  if (!attacking(q) || apart(q.news, q.at) > 9) return attack(world, q, up);
  if (!q.called && !q.calling && now - q.since > ALONE && now > (q.quiet ?? 0)) startCall(world, q, up);
  const flank = up.filter((p) => p.mind.order?.do === 'flank'), sapping = up.some((p) => p.mind.order?.do === 'breach');
  if (q.plan === 'flank' && (now - q.since > PATIENCE || (!sapping && flank.every((p) => p.mind.foe?.seen || apart(p, p.mind.order) < 3.5)))) {
    q.plan = 'assault';
    for (const p of flank) order(p, 'assault', q.news);
  }
}

/** The same order to all, given once. */
function plan(q, what, people, now) {
  if (q.plan === what && people.every((p) => p.mind.order)) return;
  q.plan = what;
  q.since = now;
  for (const p of people) order(p, what);
}

/** Nothing known: orders are over, and those who walk keep together. */
function calm(world, q, up) {
  hangUp(world, q);
  if (q.plan !== 'calm') {
    q.plan = 'calm';
    q.called = false;
  }
  for (const p of up) p.mind.order = null;
  if (!q.walks) return;
  const [first, ...rest] = up;
  q.home = { x: first.x, y: first.y };
  for (const p of rest) {
    p.mind.home = [first.x, first.y];
    if (p.mind.goal && Math.hypot(p.mind.goal[0] - first.x, p.mind.goal[1] - first.y) > 8) {
      p.mind.goal = null;
      p.mind.waitAt = 0;
    }
  }
}

/** Passes news on to those of the squad who have none so fresh. */
function tell(world, q, up) {
  const { id, x, y, at } = q.news;
  for (const { mind: m } of up) {
    if (m.told >= at || (m.foe && m.foe.at >= at - 1)) continue;
    m.told = at;
    m.alertUntil = Math.max(m.alertUntil, world.time + 20);
    m.foe = { id, x: x + world.rng.range(-1, 1), y: y + world.rng.range(-1, 1), vx: 0, vy: 0, at, seen: false, far: false };
  }
}

/** Half keep them down from where they are, half go round to the sides. */
function attack(world, q, up) {
  const reach = (p) => (p.hands && spec(p.hands).kind === 'gun' ? CLASSES[spec(p.hands).cls].engage : 0);
  const sapper = up.find((p) => p.mind.order?.do === 'breach') ?? sap(world, q, up), sorted = up.filter((p) => p !== sapper).sort((a, b) => reach(b) - reach(a) || apart(a, q.news) - apart(b, q.news));
  if (sorted.length === 0) return;
  const pin = sorted.slice(0, Math.ceil(sorted.length / 2)), flank = sorted.slice(pin.length);
  const mid = { x: pin.reduce((s, p) => s + p.x, 0) / pin.length, y: pin.reduce((s, p) => s + p.y, 0) / pin.length };
  const round = flank.length > 0 || sapper, from = Math.atan2(mid.y - q.news.y, mid.x - q.news.x);
  Object.assign(q, { plan: round ? 'flank' : 'assault', since: world.time, at: { x: q.news.x, y: q.news.y } });
  for (const p of pin) order(p, round ? 'pin' : 'assault', q.news);
  flank.forEach((p, k) => {
    // The side each is already on, the second of two the other.
    const own = (p.x - q.news.x) * -Math.sin(from) + (p.y - q.news.y) * Math.cos(from) >= 0 ? 1 : -1, side = k % 2 ? -own : own;
    const spot = [1.7, 1.2, -1.7, 2.6].map((a) => world.nav.near(q.news.x + Math.cos(from + side * a) * 8, q.news.y + Math.sin(from + side * a) * 8, 2.5)).find(Boolean);
    if (spot) order(p, 'flank', { x: spot[0], y: spot[1] });
    else order(p, 'assault', q.news);
  });
}

/** Sends one who can to open a thin wall, if there is one by whoever is indoors. Returns who. */
function sap(world, q, up) {
  if (!world.roofed(q.news.x, q.news.y) || world.time - (q.sappedAt ?? -SAPPING) < SAPPING || up.length < 2) return null;
  const p = up.find((o) => world.items.ownedBy(o).some((i) => spec(i).blast && i.place.at === 'grid'));
  const wall = p && weakWall(world, q.news, p);
  if (!wall) return null;
  q.sappedAt = world.time;
  p.mind.order = { do: 'breach', ...wall, done: false };
  return p;
}

/** The nearest to `by` of the thin walls round a place: its foot, and where to stand behind it. */
export function weakWall(world, { x, y }, by) {
  let best = null;
  for (let k = 0; k < 16; k++) {
    const a = (k / 16) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), on = (t) => [x + c * t, y + s * t];
    let from = 0, to = 0, thin = true;
    world.vox.walk(x, y, 1.2, c, s, 0, 7, (m, t, out) => {
      if (from > 0 && t - to > 0.1) return true;
      from ||= t;
      to = out;
      return !(thin = HOLDS[m] <= THIN);
    });
    // As high as a wall, not a shelf, with room to stand on both sides.
    if (!thin || from < 1.2 || to - from > 0.35 || world.vox.clear(...on(from - 0.05), 2.2, ...on(to + 0.05), 2.2)) continue;
    if (world.nav.wayAt(...on(from - 0.6)) !== OPEN || world.nav.wayAt(...on(to + 0.8)) !== OPEN) continue;
    const [sx, sy] = on(to + 0.8), far = apart(by, { x: sx, y: sy });
    if (!best || far < best.far) best = { x: sx, y: sy, wall: on(to), far };
  }
  return best && { x: best.x, y: best.y, wall: best.wall };
}

/** Lost: each looks in a different place round where they were, further out as time goes. */
function search(world, q, up) {
  q.plan = 'search';
  const out = Math.min(18, 3 + (world.time - q.news.at) * 0.9);
  for (const p of up) {
    const o = p.mind.order;
    if (o?.do === 'search' && !o.done) continue;
    q.turn += 2.399963;
    const r = out * Math.sqrt(world.rng.range(0.15, 1)), at = world.nav.near(q.news.x + Math.cos(q.turn) * r, q.news.y + Math.sin(q.turn) * r, 3);
    order(p, 'search', at ? { x: at[0], y: at[1] } : q.news);
  }
}

/** What is left of a squad makes for the next, and becomes part of it. */
function fallBack(world, q, up) {
  const at = (o) => world.person(o.of[0]) ?? o.home;
  const to = fellows(world, q).filter((o) => o.of.length > 0 && !attacking(o) && apart(at(o), up[0]) < 70 && apart(at(o), q.news) > 12)
    .sort((a, b) => apart(at(a), up[0]) - apart(at(b), up[0]))[0];
  if (!to) return false;
  hangUp(world, q);
  const goal = at(to);
  if (q.plan !== 'fall') q.since = world.time;
  q.plan = 'fall';
  for (const p of up) order(p, 'fall', goal);
  // There, or as near as they will get.
  if (apart(up[0], goal) > 9 && world.time - q.since < 12) return true;
  // Their orders are now the other squad's to give.
  for (const p of up) p.mind.order = null;
  to.of.push(...q.of);
  to.began += q.of.length;
  to.reach = Math.max(to.reach, HELP_FROM);
  if (!to.news || to.news.at < q.news.at) to.news = q.news;
  q.of = [];
  return true;
}

/** One who is out of the thick of it, but not out of sight of it, gets behind something and calls. It can be heard, seen, and stopped. */
function startCall(world, q, up) {
  const free = up.filter((p) => !p.task && !(p.stagger > 0) && !(p.toppled > 0) && !p.mind.fleeing && p.suppressed < 0.1 && world.time > p.mind.shakenUntil && p.mind.order?.do !== 'breach');
  if (free.length === 0 || helpers(world, q).length === 0) return;
  const off = (p) => Math.abs(apart(p, q.news) - STANDS_OFF);
  const p = free.reduce((a, b) => (off(b) < off(a) ? b : a));
  // Ended here, and not by its own time.
  p.task = { kind: 'radio', t: 0, time: CALLING + 1, slow: 0.5 };
  order(p, 'call', q.news);
  q.calling = { by: p.id, struck: p.struckAt, until: world.time + CALLING };
  world.sound(p, 'radio', 1.4, { db: 74 });
}

/** A call goes through, or is broken off with whoever makes it: a near miss is not enough. */
function call(world, q, up) {
  const { by, struck, until } = q.calling, p = up.find((o) => o.id === by), now = world.time;
  const broken = !p || p.mind.fleeing || p.struckAt !== struck || p.stagger > 0 || p.toppled > 0 || p.task?.kind !== 'radio';
  if (!broken && now < until) return;
  q.calling = null;
  if (p?.task?.kind === 'radio') p.task = null;
  if (p && q.news) order(p, 'pin', q.news);
  if (!broken) return callHelp(world, q, p);
  q.quiet = now + AGAIN;
  for (const { mind: m } of up) m.nerve = Math.max(0, m.nerve - SHAKEN);
}

/** Puts the set down with nothing said: there is nothing to call about any more, or nobody of this squad left to do it. */
function hangUp(world, q) {
  const p = q.calling && world.person(q.calling.by);
  if (p?.task?.kind === 'radio') p.task = null;
  q.calling = null;
}

/** Who would come if they were told: the nearest squad with nothing to do, or through a radio post more and from further. */
function helpers(world, q) {
  const radio = radioOf(world, q), from = radio ? Infinity : HELP_FROM;
  if (!q.news || (radio && !radio.on)) return [];
  return fellows(world, q).filter((o) => !o.stays && o.plan === 'calm' && apart(o.home, q.news) < from)
    .sort((a, b) => apart(a.home, q.news) - apart(b.home, q.news)).slice(0, radio ? CALLED : 1);
}

/** Those who would come are told, over a set that can be heard. */
function callHelp(world, q, by) {
  const near = helpers(world, q);
  if (near.length === 0) return;
  q.called = true;
  for (const o of near) {
    o.news = { ...q.news };
    o.reach = Math.max(o.reach, radioOf(world, q) ? Infinity : HELP_FROM + 10);
  }
  world.sound(by, 'radio', 1.4, { db: 66, done: true });
}
