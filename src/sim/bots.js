// The minds. A bot sees, hears and remembers, picks a plan a few times a
// second, and writes the same intent a player's keys do.

import { apart, clamp, pointSegment, turn } from '../core/math.js';
import { ARCHETYPES } from '../data/minds.js';
import { CLASSES } from '../data/guns.js';
import { spec } from '../data/catalogue.js';
import { MATERIALS } from './materials.js';
import { CELL, LOW, OPEN, SHUT } from './nav.js';
import { RES } from './voxels.js';
import { middle, thingAt } from './things.js';
import { use } from './body.js';
import { eyeHeight, gunHeight } from './people.js';
import { canReload, heldGun, loaded } from './weapon.js';
import { chamberless, dropAt } from './items.js';
import { command } from './squads.js';
import { bleeding, treats } from './health.js';
import { lightAt, shows, sightOf } from './sight.js';
import { along } from './doors.js';
import { roam, roused, shoots } from './undead.js';

const EVERY = 4, STEP = EVERY / 60;
/** Cells looked at for a way out of sight, and for any way across the ground. */
const SLY = 9000, FAR = 60000;
const NOTICE = 0.75, ALERT_NOTICE = 0.35, ACQUIRE = 0.5, SURPRISED = 1.5, FORGET = 25, LOOK_ROUND = 5, ALERT_FOR = 35;
/** For how long a door found blocked is remembered (s), and how far round is gone sooner than through it: cells for each of its own. */
const BLOCKED = 60, ROUND = 30;
/** What a cell costs that has to be cleared first. */
const THROUGH = 40;
/** One with a shotgun who sees someone within so far (m) racks it first, which takes so long (s). */
const RACKED = 14, RACKING = 0.35;
/** Fear from which someone keeps their head down and no longer fires back: two near misses are not enough, three in a row are. */
const PINNED = 1.8;
/** How far cover may be from someone in a fight (m), and how poor the aim still is of one who has hardly fired. */
const STEPS = 3.5, FIRED = 0.6;
/** Within so far (m, along both sides) someone is looked at every time. */
const NIGH = 26;

export function giveMind(world, p, kind, { posture = 'free', post = null, beat = null, home = null } = {}) {
  p.mind = {
    kind, a: ARCHETYPES[kind], posture, post: post ?? p.face, beat, home: home ?? { x: p.x, y: p.y }, foe: null, notice: 0, alertUntil: -1, aimedAt: 0, poor: 1, lastSaw: -99,
    path: null, goal: null, pathAt: -9, leg: 0, plan: 'idle', cover: null, coverAt: -9, side: world.rng.chance(0.5) ? 1 : -1, sideAt: 0, shakenUntil: 0, nerve: 1,
    nextShot: 0, holdUntil: 0, sawFriend: world.time, bereavedUntil: 0, lookUntil: 0, sweep: world.rng.next() * 6, stuck: 0, backOff: 0, shoutAt: -9,
    threwAt: -9, blockedFor: 0, flank: null, fleeing: null, dive: -1, suppressing: 0, wound: 0, blood: null, sniffAt: 0, waitAt: 0, turnAt: 0, spotted: false, order: null, told: -99,
  };
}

/** Every bot's thinking for this step: a quarter of them each time. */
export function think(world) {
  command(world);
  // Someone else first each step, so all come to their turn at the few searches there are.
  const n = world.people.length;
  for (let j = 0; j < n; j++) {
    const k = (j + world.steps * 7) % n, p = world.people[k];
    const m = p.mind;
    if (!m || p.state === 'dead') continue;
    if ((world.steps + k) % EVERY === 0) mind(world, p, m);
  }
}

const grenadeOf = (p) => (p.hands && spec(p.hands).kind === 'grenade' ? spec(p.hands) : null);
const smoking = (p) => !!grenadeOf(p)?.smoke;
/** Whether one person is against another: those of another band are, unless the two bands are at peace and this one bears that one no grudge. */
export const against = (world, p, o) => o.team !== p.team && (!atPeace(p, o) || !!p.mind?.grudges?.has(o.id));
const FRIENDS = new Set(['player', 'others']);
const atPeace = (p, o) => FRIENDS.has(p.team) && FRIENDS.has(o.team);
/** Whether someone unseen may be one they have nothing against. */
const unsure = (world, p) => p.mind.foe?.id === null && FRIENDS.has(p.team);
/** Someone has made an enemy, of them and of all who live where they do. */
export function resent(world, p, id) {
  for (const o of world.people) if (o.mind && (o === p || (p.home !== undefined && o.home === p.home && o.team === p.team))) (o.mind.grudges ??= new Set()).add(id);
}

const enemies = (world, p) => world.people.filter((o) => against(world, p, o) && o.state !== 'dead' && !o.surrendered);
/** Those who are not to be hit: their own, and whoever they have nothing against. */
const bystanders = (world, p) => world.people.filter((o) => o !== p && !against(world, p, o));
const friends = (world, p) => world.people.filter((o) => o !== p && o.team === p.team && o.mind);

function mind(world, p, m) {
  const i = p.intent;
  i.walkX = 0; i.walkY = 0; i.trigger = false; i.vault = false; i.lean = 0; i.useHeld = p.task?.kind === 'treat';
  // The dead think with their hands, but for those with rounds left.
  if (p.undead && !(shoots(p) && canFight(world, p))) return roam(world, p, m);
  if (p.surrendered) return leave(world, p, m);
  look(world, p, m);
  nerves(world, p, m);
  if (p.surrendered) return;
  if (grenadesNear(world, p, m)) return;
  if (m.fleeing) return flee(world, p, m);
  tend(world, p, m);
  const known = m.foe && world.time - m.foe.at < FORGET;
  if (!known) m.foe = null;
  const armed = canFight(world, p);
  const shaken = world.time < m.shakenUntil;
  const pinned = p.suppressed > 0.1;
  if (p.state === 'down') return crawl(world, p, m);
  // Whoever is in plain sight needs no hole made to get at them.
  if (m.foe?.seen && m.order?.do === 'breach' && !m.order.set) m.order.do = 'assault';
  if (m.foe && restless(world, p, m)) return;
  if (m.order?.do === 'fall' && m.foe) return withdraw(world, p, m, m.order);
  if (m.foe && (!armed || shaken || pinned || p.task?.kind === 'treat')) return fallBack(world, p, m, pinned);
  if (m.foe?.seen) return fight(world, p, m);
  if (m.order?.do === 'hold' && m.foe && apart(m.foe, p) > 25) return keepWatch(world, p, m);
  if (m.order?.do === 'search' && !m.order.done) return seek(world, p, m, m.order);
  if (m.foe) return hunt(world, p, m);
  if (wary(world, p, m)) return;
  if (m.blood) return followBlood(world, p, m);
  if (world.time < m.lookUntil) return lookRound(world, p, m);
  idleAbout(world, p, m);
}

/** How near someone armed may come to one who has nothing against them (m), how near is too near, and for how long a gun may be on them (s). */
const WARNS = 13, TOO_NEAR = 5, STARED = 2.5;
/** From how near a trader's counter (m) one with a gun in hand is taken for a customer, and told to put it away. */
const AT_COUNTER = 2;

/**
 * Keeps an eye on the armed stranger who comes near, and says so. One who holds
 * a gun on them for long, or will not keep off, has made an enemy. Returns
 * whether there is such a one.
 */
function wary(world, p, m) {
  const o = world.player;
  if (!o || o === p || o.state !== 'up' || p.team === o.team || against(world, p, o) || !heldGun(o)) return false;
  const d = apart(o, p);
  if (d > WARNS || shows(world, p, o) === 0) { m.stared = 0; return false; }
  face(p, o.x, o.y);
  p.intent.stance = 'stand';
  const on = Math.abs(turn(o.face, Math.atan2(p.y - o.y, p.x - o.x))) < 0.12 && o.ready > 0.6, buys = world.stores.some((s) => s.trade && apart(s.place, o) < AT_COUNTER);
  m.stared = Math.max(0, (m.stared ?? 0) + (on && !buys ? 1 : -0.5) * STEP * (d < TOO_NEAR ? 1.6 : 1));
  if (d < WARNS * 0.8 || on) shout(world, p, buys ? 'shop' : on ? 'aimed' : 'warned', o);
  if (m.stared > STARED) { resent(world, p, o.id); m.stared = 0; }
  return true;
}

/** Kneels with hands up while a foe is by, then walks off to the edge of things. */
function leave(world, p, m) {
  const i = p.intent;
  i.stance = 'crouch';
  gaze(p, p.face, 1);
  if (p.state !== 'up' || enemies(world, p).some((o) => apart(o, p) < 6)) return;
  const [edge] = [{ x: world.x + 1.5, y: p.y }, { x: world.right - 1.5, y: p.y }, { x: p.x, y: world.y + 1.5 }, { x: p.x, y: world.top - 1.5 }].sort((a, b) => apart(a, p) - apart(b, p));
  m.out ??= world.nav.near(edge.x, edge.y, 8) ?? { x: p.x, y: p.y };
  if (apart(m.out, p) < 1) return;
  i.stance = 'stand';
  go(world, p, m, m.out.x, m.out.y, 'walk');
}

/**
 * Nobody in a fight stays where they neither get on nor fire: after some
 * seconds they go somewhere else near by, whatever kept them. Returns whether
 * they are on their way.
 */
function restless(world, p, m) {
  const f = m.foe, now = world.time, d = Math.max(0.1, apart(f, p));
  if (m.shift && apart(p, m.shift) > 0.6 && now < m.shift.until) {
    p.intent.stance = 'stand';
    face(p, f.x, f.y);
    go(world, p, m, m.shift.x, m.shift.y, 'walk');
    if (f.seen) {
      aimAt(world, p, m, d);
      p.intent.trigger = shoot(world, p, m, d);
    }
    return true;
  }
  if (m.shift || !m.rest || apart(p, m.rest) > 0.5 || now - (heldGun(p)?.next ?? -9) < 1) {
    m.shift = null;
    m.rest = { x: p.x, y: p.y, at: now };
    return false;
  }
  if (p.task || p.suppressed > 0.5 || now - m.rest.at < (m.a.holds ? 12 : 4) + (p.id % 4)) return false;
  m.rest.at = now;
  Object.assign(m, { cover: null, coverAt: now });
  // Near enough to have it out.
  if (!f.seen && d < 9 && (m.order?.do === 'pin' || m.order?.do === 'wait')) m.order.do = 'assault';
  m.side = -m.side;
  const a = Math.atan2(f.y - p.y, f.x - p.x) + m.side * world.rng.range(0.4, f.seen ? 2.4 : 1.3), r = world.rng.range(2, 6);
  const to = world.nav.near(p.x + Math.cos(a) * r, p.y + Math.sin(a) * r, 2);
  if (to) m.shift = { ...to, until: now + 5 };
  return false;
}

/** A foe as heard or felt but not seen: who, or null when nothing tells, and roughly where, `edge` metres in from the ground's. */
export const suspect = (world, id, x, y, { edge = -Infinity, far = false } = {}) => ({ id, x: clamp(x, world.x + edge, world.right - edge), y: clamp(y, world.y + edge, world.top - edge), vx: 0, vy: 0, at: world.time, seen: false, far });

/** What the eyes make of every foe, and what is remembered. */
function look(world, p, m) {
  const sight = sightOf(world, p);
  const alert = world.time < m.alertUntil || m.foe !== null;
  let best = null, share = 0;
  const known = (m.eyed ??= new Map());
  m.looks = (m.looks ?? 0) + 1;
  for (const o of world.people) {
    if (o.state === 'dead' || o.surrendered || !against(world, p, o)) continue;
    // Someone far off is looked for a few times a second, and taken to be as they were meanwhile.
    const far = Math.abs(o.x - p.x) + Math.abs(o.y - p.y), turns = far < NIGH || o.id === m.foe?.id ? 1 : far < NIGH * 2.5 ? 3 : 6;
    let s = known.get(o.id) ?? 0;
    if ((m.looks + o.id) % turns === 0) {
      const was = s;
      s = shows(world, p, o, sight);
      if (s !== was) { if (s > 0) known.set(o.id, s); else known.delete(o.id); }
    }
    if (s > share) { share = s; best = o; }
  }
  if (best) {
    const d = Math.max(0.5, apart(best, p));
    const lit = best.torch && lightAt(world, best.x, best.y) < 0.35 ? 2.4 : 1;
    m.notice += (STEP * share * Math.min(1, 1.82 / d / 0.082) * lit) / (alert ? ALERT_NOTICE : NOTICE);
    if (m.notice >= 1 || m.foe?.seen) {
      m.notice = 1;
      const news = !m.foe?.seen;
      if (news) {
        const idle = m.plan === 'idle' && !alert;
        if (world.time - m.lastSaw > 2) {
          m.aimedAt = world.time + (idle ? SURPRISED : ACQUIRE);
          m.poor = 1;
          // One blast of theirs from near by kills, so it is heard coming.
          if (gunClass(p) === CLASSES.shotgun && d < RACKED) {
            m.aimedAt += RACKING;
            world.sound(p, 'handled', 1.3, { what: 'bolt', db: 74 });
          }
        }
        m.alertUntil = world.time + ALERT_FOR;
        if (!m.spotted) shout(world, p, 'spotted', best);
        m.spotted = true;
        m.flank = null;
      }
      m.foe = { id: best.id, x: best.x, y: best.y, z: best.z, vx: best.vx, vy: best.vy, at: world.time, seen: true };
      m.lastSaw = world.time;
    }
  } else {
    m.notice = Math.max(0, m.notice - STEP / NOTICE);
    if (m.foe?.seen) {
      m.foe.seen = false;
      m.foe.lostX = m.foe.vx; m.foe.lostY = m.foe.vy;
    }
  }
  if (world.time - m.lastSaw > 2) m.poor = 1;
  if (m.foe) {
    const o = world.person(m.foe.id);
    if (o && o.state === 'dead') {
      m.foe = null;
      m.lookUntil = world.time + LOOK_ROUND;
    }
  }
  if (p.struckAt > m.wound) {
    m.wound = p.struckAt;
    m.shakenUntil = world.time + m.a.shaken;
    m.poor = 1;
    m.alertUntil = world.time + ALERT_FOR;
    const by = world.person(p.lastHit?.by);
    if (by && by.team !== p.team) resent(world, p, by.id);
    if (by && !m.foe && by.team !== p.team) {
      const d = apart(by, p);
      m.foe = suspect(world, by.id, by.x + world.rng.normal() * d * 0.08, by.y + world.rng.normal() * d * 0.08);
      m.posture = 'free';
    }
    shout(world, p, 'underFire', by);
  }
  for (const f of friends(world, p)) {
    const d = apart(f, p);
    if (d > 12) continue;
    if (f.state === 'dead' && !m[`mourned${f.id}`] && d < 9 && world.clearLine(p.x, p.y, 1.5, f.x, f.y, 0.4)) {
      m[`mourned${f.id}`] = true;
      // Blamed is whoever did it, if they are there to be seen.
      const by = world.person(f.killedBy?.by);
      if (by && by.team !== p.team && shows(world, p, by, sight) > 0) resent(world, p, by.id);
      m.bereavedUntil = world.time + 12;
      m.alertUntil = world.time + ALERT_FOR;
      shout(world, p, 'manDown', null);
    } else if (f.state === 'up') m.sawFriend = world.time;
  }
}

function nerves(world, p, m) {
  if (m.a.shaken === 0) return;
  const pinned = p.suppressed > 0.1 || world.time < m.shakenUntil;
  const alone = world.time - m.sawFriend > 3;
  const bereaved = world.time < m.bereavedUntil;
  if (pinned) m.nerve = Math.max(0, m.nerve - STEP * (0.17 + (alone ? 0.1 : 0) + (bereaved ? 0.12 : 0)));
  else m.nerve = Math.min(1, m.nerve + STEP * 0.14);
  const broken = m.nerve < 0.22 && (pinned || bereaved);
  const dry = !canFight(world, p);
  if (!m.foe || !(dry || (broken && (alone || bereaved)))) return;
  const d = apart(m.foe, p);
  const way = p.state === 'up' && !m.fleeing ? exitLane(world, p, m) : null;
  if (way) m.fleeing = { x: way[0], y: way[1], until: world.time + 14 };
  else if (!m.fleeing && m.foe.seen && world.time > m.shakenUntil && (dry || (d < 6 && bereaved && p.hp < 55))) giveUp(world, p);
}

/** An open lane away from the threat to run down. */
function exitLane(world, p, m) {
  const away = Math.atan2(p.y - m.foe.y, p.x - m.foe.x);
  for (const off of [0, 0.7, -0.7, 1.25, -1.25]) {
    const a = away + off, x = p.x + Math.cos(a) * 10, y = p.y + Math.sin(a) * 10;
    if (x < world.x + 1 || y < world.y + 1 || x > world.right - 1 || y > world.top - 1) continue;
    if (world.nav.straight([p.x, p.y], [x, y])) return [x, y];
  }
  return null;
}

export function giveUp(world, p) {
  const item = p.hands;
  if (item) dropAt(world, item, p.x + Math.cos(p.face) * 0.6, p.y + Math.sin(p.face) * 0.6);
  p.surrendered = true;
  p.task = null;
  p.torch = false;
  p.mind.foe = null;
  world.emit({ kind: 'surrender', x: p.x, y: p.y, z: 1.5, by: p.id, db: 78 });
}

function flee(world, p, m) {
  const f = m.fleeing;
  go(world, p, m, f.x, f.y, 'run');
  face(p, f.x, f.y);
  const there = apart(p, f) < 1.2;
  if (!there && world.time < f.until) return;
  if (!enemies(world, p).some((o) => shows(world, o, p) > 0.05)) {
    // Away: they collect themselves, and are in it again when they next hear of anyone.
    m.fleeing = null;
    m.foe = null;
    m.nerve = 1;
    m.posture = 'free';
    m.home = { x: p.x, y: p.y };
  } else {
    const way = m.foe && exitLane(world, p, m);
    if (way) m.fleeing = { x: way[0], y: way[1], until: world.time + 14 };
    else giveUp(world, p);
  }
}

const usable = (world, p, gun) => loaded(gun) > 0 || canReload(world, p, gun);

const canFight = (world, p) => {
  const g = heldGun(p);
  if (g ? usable(world, p, g) : p.hands && spec(p.hands).kind === 'grenade') return true;
  return p.slots.some((s) => s && usable(world, p, s));
};

/** Whether a gun with `n` rounds is worth a reload. Asked before what is carried is searched, which is dear. */
const low = (g, n) => n * 3 < (spec(g).family ? (g.mag ? spec(g.mag).rounds : 1) : spec(g).holds);

/** Keeps the gun fed and wounds dressed when there is time for it. */
function tend(world, p, m) {
  if (p.task) return;
  const g = heldGun(p);
  const seen = m.foe?.seen;
  // A scratch can wait while someone is near; nothing waits for a man down.
  if (!seen && bleeding(p) > (m.foe && p.state === 'up' ? 0.3 : 0.02) && world.time > m.shakenUntil - 0.6) {
    for (const i of world.items.ownedBy(p)) {
      const d = spec(i);
      if (d.kind !== 'medical') continue;
      const w = treats(p, d);
      if (!w || w.limb || w.hp) continue;
      p.quick[6] = i.def;
      p.intent.act = { do: 'slot', n: 9 };
      p.intent.useHeld = true;
      return;
    }
  }
  if (!g) {
    if (p.hands) {
      // Face to face is no time to stand with a grenade.
      if (seen && grenadeOf(p)) p.intent.act = { do: 'putAway' };
      return;
    }
    const n = p.slots.findIndex((s) => s && usable(world, p, s));
    if (n >= 0) p.intent.act = { do: 'slot', n };
    return;
  }
  const n = loaded(g);
  if (n === 0) {
    const other = p.slots.findIndex((s) => s && loaded(s) > 0);
    if (seen && other >= 0) p.intent.act = { do: 'slot', n: other };
    else if (canReload(world, p, g)) {
      p.intent.act = { do: 'reload', emergency: !!seen };
      if (m.foe) shout(world, p, 'reloading', null);
    } else if (other >= 0) p.intent.act = { do: 'slot', n: other };
  } else if (!seen && low(g, n) && canReload(world, p, g)) p.intent.act = { do: 'reload', emergency: false };
  else if (!g.chamber && !chamberless(spec(g).action) && !(g.next > world.time)) p.intent.act = { do: 'rack' };
}

const gunClass = (p) => {
  const g = heldGun(p);
  return CLASSES[g ? spec(g).cls : 'pistol'];
};

function fight(world, p, m) {
  m.plan = 'fight';
  const f = m.foe, c = gunClass(p);
  const dx = f.x - p.x, dy = f.y - p.y, d = Math.max(0.1, Math.hypot(dx, dy));
  const ux = dx / d, uy = dy / d;
  aimAt(world, p, m, d);
  torch(world, p, m, true);
  const i = p.intent;
  i.pace = m.a.pace === 'run' && d > c.ideal ? 'run' : m.a.pace === 'creep' ? 'creep' : 'walk';
  const spot = coverSpot(world, p, m, false);
  // Rounds go out first: cover is for one who has fired or is fired at, and only if it is a few steps off.
  const exposed = m.poor < FIRED || p.suppressed > 0.3;
  const usesCover = spot && exposed && apart(spot, p) < STEPS && d > c.ideal * 0.45 && !(m.a.holds && d < c.ideal * 0.55);
  if (usesCover) {
    const away = apart(spot, p);
    if (away > 0.35) {
      // At a walk, as nobody can shoot at a run.
      go(world, p, m, spot.x, spot.y, 'walk');
      i.trigger = shoot(world, p, m, d);
      return;
    }
    peek(world, p, m, spot, ux, uy);
  } else if (d > c.engage) go(world, p, m, f.x, f.y, i.pace);
  else {
    if (world.time > m.sideAt) {
      m.side = world.rng.chance(0.5) ? 1 : -1;
      m.sideAt = world.time + world.rng.range(1, 2.6);
    }
    let fwd = d < c.ideal * 0.75 ? -1 : d > c.ideal * 1.25 ? 0.7 : 0;
    if (m.a.pace === 'run' && d > c.ideal) fwd = 1;
    const side = m.side * (fwd < 0 ? 0.5 : 0.8);
    let wx = ux * fwd - uy * side, wy = uy * fwd + ux * side;
    if (world.nav.wayAt(p.x + wx * 0.7, p.y + wy * 0.7) !== OPEN) {
      m.side = -m.side;
      wx = ux * fwd; wy = uy * fwd;
    }
    const l = Math.hypot(wx, wy);
    if (l > 0.1) { i.walkX = wx / l; i.walkY = wy / l; }
    i.pace = d > c.ideal && m.a.pace === 'run' ? 'run' : d > 14 ? 'creep' : 'walk';
    i.stance = d > 16 && m.a.pace !== 'run' ? 'crouch' : 'stand';
  }
  i.trigger = shoot(world, p, m, d);
  // Seen but something keeps the gun off: go round.
  if (!i.trigger && world.time > m.aimedAt + 1.5 && m.blockedFor > 1.5) go(world, p, m, f.x, f.y, 'walk');
  if (d < 0.95 && (p.task?.kind === 'reload' || !heldGun(p) || loaded(heldGun(p)) === 0)) i.act = { do: 'kick' };
}

/** Points the gun, off by an error that shrinks as shots go out. */
function aimAt(world, p, m, d) {
  const f = m.foe, o = world.person(f.id);
  const first = 0.035 + 0.055 * clamp((d - 5) / 15, 0, 1);
  const speed = Math.hypot(f.vx, f.vy);
  const err = (0.03 + (first - 0.03) * m.poor) * (1 + 0.1 * speed) * m.a.skill;
  if (!m.off || world.time > m.offAt) {
    m.off = [world.rng.range(0.5, 1) * (world.rng.chance(0.5) ? 1 : -1), world.rng.range(-0.4, 0.4)];
    m.offAt = world.time + 0.5;
  }
  const lead = d / 700;
  const tx = f.x + f.vx * lead, ty = f.y + f.vy * lead;
  p.intent.aimX = tx - ((ty - p.y) / d) * err * d * m.off[0];
  p.intent.aimY = ty + ((tx - p.x) / d) * err * d * m.off[0];
  p.intent.aimZ = o ? o.z + Math.max(0.2, eyeHeight(o) * 0.76) + err * d * m.off[1] : null;
}

function shoot(world, p, m, d) {
  const g = heldGun(p);
  if (!g || p.task || world.time < m.aimedAt || p.ready < 0.6) return false;
  const def = spec(g), c = CLASSES[def.cls];
  if (d > c.engage * 1.35) return false;
  const want = Math.atan2(p.intent.aimY - p.y, p.intent.aimX - p.x);
  if (Math.abs(turn(p.face, want)) > 0.12) return false;
  const h = p.z + gunHeight(p), tz = p.intent.aimZ ?? h;
  if (!world.clearLine(p.x + Math.cos(want) * 0.3, p.y + Math.sin(want) * 0.3, h, m.foe.x, m.foe.y, tz)) {
    m.blockedFor += STEP;
    return false;
  }
  m.blockedFor = 0;
  for (const f of bystanders(world, p)) {
    if (f.state !== 'dead' && pointSegment(f.x, f.y, p.x, p.y, m.foe.x, m.foe.y) < 0.4) return false;
  }
  if (world.time < m.holdUntil) return true;
  if (world.time < m.nextShot) return false;
  const auto = def.modes.includes('auto');
  if (c.burst > 0 && auto && def.modes[g.mode] !== 'auto') {
    p.intent.act = { do: 'mode' };
    return false;
  }
  m.poor = Math.max(0, m.poor * 0.6);
  m.offAt = 0;
  m.nextShot = world.time + Math.max(m.a.refire * c.refire, def.every) * world.rng.range(0.85, 1.25) + c.burst;
  m.holdUntil = c.burst > 0 && auto ? world.time + c.burst : 0;
  return true;
}

/** Behind cover: down to work, up or out to fire. */
function peek(world, p, m, spot, ux, uy) {
  const i = p.intent;
  const busy = p.task || world.time < m.aimedAt - 0.15 || p.suppressed > 0.6;
  const cycle = Math.sin(world.time * 1.7 + p.id) > -0.45;
  if (spot.kind === 'low') i.stance = busy || !cycle ? 'crouch' : 'stand';
  else {
    i.stance = 'stand';
    if (!busy && cycle) {
      // Lean to the side that is open toward the foe.
      const left = world.nav.fineAt(p.x + ux * 0.6 - uy * 0.45, p.y + uy * 0.6 + ux * 0.45) === OPEN;
      i.lean = left ? -1 : 1;
    }
  }
}

/** Somewhere near that hides from the threat; remembered for a while. */
function coverSpot(world, p, m, retreat) {
  if (world.time - m.coverAt < (m.cover ? 3 : 1.2) || world.searches <= 0) return m.cover;
  world.searches--;
  m.coverAt = world.time;
  m.cover = null;
  if (!retreat && !world.rng.chance(m.a.cover)) return null;
  const f = m.foe, reach = retreat ? 10.6 : 8.5 * (0.55 + 0.55 * m.a.cover);
  const c = gunClass(p);
  let best = null, score = Infinity;
  const taken = friends(world, p).map((o) => o.mind.cover).filter(Boolean);
  const nav = world.nav;
  for (let k = 0; k < 90; k++) {
    const a = k * 2.399963, r = Math.sqrt((k + 0.5) / 90) * reach;
    const x = (Math.floor((p.x + Math.cos(a) * r) * CELL) + 0.5) / CELL, y = (Math.floor((p.y + Math.sin(a) * r) * CELL) + 0.5) / CELL;
    if (nav.wayAt(x, y) !== OPEN) continue;
    const dx = f.x - x, dy = f.y - y, d = Math.hypot(dx, dy);
    if (d < 2.5) continue;
    if (taken.some((t) => Math.hypot(t.x - x, t.y - y) < 1.5)) continue;
    const ux = dx / d, uy = dy / d;
    const low = nav.fineAt(x + ux * 0.6, y + uy * 0.6) === LOW || nav.fineAt(x + ux * 0.45, y + uy * 0.45) === LOW;
    const hidden = !world.vox.clear(x, y, 1.5, f.x, f.y, 1.5);
    let kind;
    if (low) kind = 'low';
    else if (hidden) {
      const corner = world.vox.clear(x - uy * 0.55, y + ux * 0.55, 1.5, f.x, f.y, 1.5) || world.vox.clear(x + uy * 0.55, y - ux * 0.55, 1.5, f.x, f.y, 1.5);
      kind = corner ? 'corner' : 'shelter';
    } else continue;
    const like = retreat ? { shelter: -3, corner: -2.2, low: -1.5 }[kind] : { shelter: 1.5, corner: -2.6, low: -2.4 }[kind];
    if (!retreat && kind === 'shelter') continue;
    const s = 0.75 * Math.hypot(x - p.x, y - p.y) + like + Math.abs(d - c.ideal) * 0.12;
    if (s < score) { score = s; best = { x, y, kind }; }
  }
  if (best && !nav.route(p.x, p.y, best.x, best.y, { most: 1500 })) best = null;
  m.cover = best;
  return best;
}

/** Makes for cover from whoever is known of, or straight away from them where there is none. Returns whether they are in it. */
function getAway(world, p, m, pace) {
  const f = m.foe, spot = coverSpot(world, p, m, true);
  if (spot && apart(spot, p) <= 0.4) return true;
  if (spot) go(world, p, m, spot.x, spot.y, pace);
  else {
    const a = Math.atan2(p.y - f.y, p.x - f.x), to = world.nav.near(p.x + Math.cos(a) * 7, p.y + Math.sin(a) * 7, 3);
    if (to) go(world, p, m, to.x, to.y, 'run');
  }
  return false;
}

function fallBack(world, p, m, pinned) {
  m.plan = 'back';
  const f = m.foe, i = p.intent;
  if (f.seen && p.suppressed < PINNED && p.task?.kind !== 'treat' && canFight(world, p)) {
    // Backward, and firing: a turned back only draws more.
    const d = Math.max(0.1, apart(f, p));
    i.stance = getAway(world, p, m, 'walk') || pinned ? 'crouch' : 'stand';
    i.pace = 'walk';
    aimAt(world, p, m, d);
    i.trigger = shoot(world, p, m, d);
    return;
  }
  face(p, f.x, f.y);
  i.stance = getAway(world, p, m, pinned ? 'walk' : 'run') || pinned ? 'crouch' : 'stand';
  if (!canFight(world, p)) smokeOut(world, p, m, 0.3);
}

function hunt(world, p, m) {
  m.plan = 'hunt';
  const f = m.foe, i = p.intent;
  const age = world.time - f.at;
  const d = apart(f, p);
  const holds = m.posture === 'guard' || m.posture === 'ambush' || m.a.holds;
  face(p, f.x, f.y);
  torch(world, p, m, m.posture !== 'ambush');
  if (m.order?.do === 'breach' && breach(world, p, m, m.order)) return;
  if (throwAt(world, p, m, d, age)) return;
  if (m.order && d > 1.6 && obey(world, p, m, m.order, d)) return;
  // Suppress what was seen a moment ago, through what a round will pass.
  if (f.lostX !== undefined && age < 2.5 && suppress(world, p, m, d)) return;
  if (f.far && d > 25) {
    // A fight somewhere else: on guard, not on the way there.
    i.stance = 'crouch';
    return;
  }
  if (holds) {
    m.waited = (m.waited ?? 0) + STEP;
    i.stance = 'crouch';
    if (m.waited < m.a.patience) return;
    m.posture = 'free';
    m.waited = 0;
  }
  if (!m.flank && m.flank !== false) {
    const goes = m.a.flank >= 0.55 || (m.a.flank > 0.25 && world.rng.chance(m.a.flank) && friends(world, p).some((o) => o.mind.foe && !o.mind.flank));
    m.flank = goes && d > 7;
    if (m.flank) shout(world, p, 'flanking', null);
  }
  if (d < 1.5 || (age > 6 && d < 2.6)) {
    m.lookUntil = world.time + LOOK_ROUND;
    m.foe = null;
    m.flank = null;
    return;
  }
  let to = f;
  if (d > 12) {
    const off = Math.min(6, d * 0.3) * m.side;
    to = world.nav.near(f.x - ((f.y - p.y) / d) * off, f.y + ((f.x - p.x) / d) * off, 3) ?? f;
  }
  i.stance = 'stand';
  if (d > 7 && d < 20) smokeOut(world, p, m, 0.12);
  go(world, p, m, to.x, to.y, m.a.pace === 'run' && d > 5 ? 'run' : d < 5 ? 'creep' : m.a.pace, m.flank ? f : null);
}

/** Sets a grenade at a wall's foot and goes in by the hole. Returns false once there is no more of it to do. */
function breach(world, p, m, o) {
  const live = !!grenadeOf(p)?.blast;
  o.until ??= world.time + 20;
  if (world.time > o.until || (o.set && !live)) o.do = 'assault';
  else if (apart(p, o) > 0.4) {
    go(world, p, m, o.x, o.y, 'run');
    if (!m.path && m.pathAt > world.time) o.do = 'assault';
  } else if (live) {
    // Aimed until it has left the hand, which is a moment after the pin.
    const i = p.intent;
    [i.aimX, i.aimY] = o.wall;
    face(p, i.aimX, i.aimY);
    const ready = !p.task && Math.abs(turn(p.face, Math.atan2(i.aimY - p.y, i.aimX - p.x))) < 0.25;
    // Never without a word first: whoever is behind the wall cannot see it coming.
    i.trigger = ready && (o.set || shout(world, p, 'breach', null, true));
    o.set ||= i.trigger;
  } else if (!live && !p.task && !takeGrenade(world, p, (g) => g.blast)) o.do = 'assault';
  return o.do === 'breach';
}

/** Does a squad's bidding toward a foe out of sight. Returns whether there was any. */
function obey(world, p, m, o, d) {
  const f = m.foe, i = p.intent;
  switch (o.do) {
    case 'pin':
    case 'wait': {
      // From behind something, rounds at where they were last seen.
      const spot = coverSpot(world, p, m, false), away = spot ? apart(spot, p) : 0;
      if (away > 0.4) go(world, p, m, spot.x, spot.y, away > 5 ? 'run' : 'walk');
      else i.stance = spot?.kind === 'low' || !spot ? 'crouch' : 'stand';
      if (o.do === 'pin' && away < 3) suppress(world, p, m, d, 3);
      return true;
    }
    case 'flank':
      if (apart(p, o) < 1.5) i.stance = 'crouch';
      else go(world, p, m, o.x, o.y, d > 9 ? 'run' : 'walk', f);
      return true;
    case 'assault':
      i.stance = 'stand';
      go(world, p, m, f.x, f.y, d > 6 ? 'run' : 'walk');
      return true;
    default:
      return false;
  }
}

/** Holds a place against someone known to be about: from post to post in it, watching their way. */
function keepWatch(world, p, m) {
  const i = p.intent, f = m.foe;
  m.plan = 'watch';
  torch(world, p, m, true);
  if (!m.watch || (world.time > m.watch.until && apart(p, m.watch) < 1)) {
    const a = world.rng.range(-Math.PI, Math.PI), r = world.rng.range(2, 9), at = world.nav.near(m.home.x + Math.cos(a) * r, m.home.y + Math.sin(a) * r, 2) ?? m.home;
    m.watch = { ...at, until: 0 };
  }
  face(p, f.x, f.y);
  if (apart(p, m.watch) >= 1) {
    i.stance = 'stand';
    go(world, p, m, m.watch.x, m.watch.y, 'walk');
    // Not to be got to: another.
    if (!m.path) m.watch = null;
    return;
  }
  if (m.watch.until === 0) m.watch.until = world.time + world.rng.range(3, 8);
  i.stance = p.id % 2 ? 'crouch' : 'stand';
}

/** Looks in the place it was given, then says it has. */
function seek(world, p, m, o) {
  m.plan = 'hunt';
  p.intent.stance = 'stand';
  torch(world, p, m, true);
  if (apart(p, o) < 1.2) {
    m.lookUntil = Math.max(m.lookUntil, world.time + 0.1);
    o.since ??= world.time;
    o.done = world.time - o.since > 1.6;
    return lookRound(world, p, m);
  }
  go(world, p, m, o.x, o.y, apart(p, o) > 9 ? 'run' : 'walk');
  // It is done with a place there is no way to; having to wait for a search is not that.
  if (!m.path && m.pathAt > world.time) o.done = true;
  const w = m.path?.[m.leg];
  if (w) face(p, p.x + (w[0] - p.x) * 6, p.y + (w[1] - p.y) * 6);
}

/** Back to the next squad, a shot over the shoulder when there is one. */
function withdraw(world, p, m, o) {
  const f = m.foe, d = Math.max(0.1, apart(f, p));
  m.plan = 'back';
  go(world, p, m, o.x, o.y, 'run');
  if (!f.seen) return void face(p, f.x, f.y);
  aimAt(world, p, m, d);
  p.intent.trigger = shoot(world, p, m, d);
}

/** Fires at a place without seeing who is there; `often` for those told to. */
function suppress(world, p, m, d, often = 1) {
  const g = heldGun(p);
  if (!g || p.task || loaded(g) < 3 || d > gunClass(p).engage * 1.35 || unsure(world, p)) return false;
  if (m.suppressing < world.time && !world.rng.chance(Math.max(m.a.suppress, often > 1 ? 0.15 : 0) * 2.5 * often * STEP)) return false;
  const f = m.foe, ux = (f.x - p.x) / d, uy = (f.y - p.y) / d;
  // Two thin layers at most, never masonry.
  let layers = 0, solid = 0, last = -1;
  world.vox.walk(p.x + ux * 0.4, p.y + uy * 0.4, 1.3, ux, uy, 0, Math.max(0.1, d - 0.4), (mat, a, b) => {
    if (a - last > 0.05) layers++;
    last = b;
    const row = MATERIALS[mat];
    solid += (b - a) * row.fill * (row.density / 600) * (row.brittle && row.density > 1500 ? 6 : 1);
    return solid > 0.35 || layers > 2;
  });
  if (solid > 0.35 || layers > 2) return false;
  if (bystanders(world, p).some((o) => o.state !== 'dead' && pointSegment(o.x, o.y, p.x, p.y, f.x, f.y) < 0.6)) return false;
  if (m.suppressing < world.time) m.suppressing = world.time + 0.4;
  m.poor = 0.85;
  aimAt(world, p, m, d);
  p.intent.trigger = Math.abs(turn(p.face, Math.atan2(f.y - p.y, f.x - p.x))) < 0.2 && world.time > m.aimedAt;
  return true;
}

function throwAt(world, p, m, d, age) {
  const held = p.hands;
  const live = held && spec(held).kind === 'grenade';
  const f = m.foe;
  if (live) {
    if (p.task) return true;
    const smoke = smoking(p);
    // Too near: away with it, not stood with.
    if (d < (smoke ? 2 : 9.5)) {
      p.intent.act = { do: 'putAway' };
      return true;
    }
    const k = smoke ? 0.45 : 1;
    p.intent.aimX = p.x + (f.x - p.x) * k; p.intent.aimY = p.y + (f.y - p.y) * k;
    p.intent.trigger = Math.abs(turn(p.face, Math.atan2(f.y - p.y, f.x - p.x))) < 0.25;
    if (p.intent.trigger) {
      if (!smoke) shout(world, p, 'fragOut', null);
      m.threwAt = world.time;
    }
    return true;
  }
  if (p.task || age > 6 || d < 10 || d > 25 || world.time - m.threwAt < 15 || unsure(world, p) || !world.rng.chance(0.33 * STEP)) return false;
  if (bystanders(world, p).some((o) => o.state === 'up' && apart(o, f) < 13)) return false;
  if (!lobClears(world, p, f, d)) return false;
  return takeGrenade(world, p, (g) => g.blast);
}

/** Whether an arc to a point misses what stands between until it lands. */
function lobClears(world, p, f, d) {
  for (let k = 1; k < 16; k++) {
    const t = k / 16, z = 1.5 + d * 0.7 * t * (1 - t) - 1.4 * t;
    const x = p.x + (f.x - p.x) * t, y = p.y + (f.y - p.y) * t;
    if (z < 2.95 && world.vox.at(x, y, z) !== 0 && d * (1 - t) > 3) return false;
  }
  return !world.roofed(f.x, f.y) || world.vox.clear(p.x, p.y, 2.2, f.x, f.y, 1.2);
}

function takeGrenade(world, p, test) {
  const g = world.items.ownedBy(p).find((i) => spec(i).kind === 'grenade' && i.place.at === 'grid' && test(spec(i)));
  if (!g) return false;
  p.lastGun = p.hands ?? p.lastGun;
  p.quick[6] = g.def;
  p.intent.act = { do: 'slot', n: 9 };
  p.mind.threwAt = world.time;
  return true;
}

function smokeOut(world, p, m, rate) {
  if (p.task || world.time - m.threwAt < 15 || !world.rng.chance(rate * STEP)) return;
  takeGrenade(world, p, (g) => g.smoke);
}

function grenadesNear(world, p, m) {
  let worst = null, d = 7.5;
  for (const t of world.thrown) {
    if (!t.live || spec(t.item).smoke) continue;
    const far = apart(t, p);
    if (far < d && (far < 3 || world.vox.clear(p.x, p.y, 1.4, t.x, t.y, Math.max(0.15, t.z)))) { d = far; worst = t; }
  }
  if (worst && m.dive < world.time) {
    m.dive = world.time + 1.6;
    m.diveFrom = { x: worst.x, y: worst.y };
    if (worst.by !== p.id) shout(world, p, 'grenade', null, true);
  }
  if (m.dive < world.time || p.state !== 'up') return false;
  const a = Math.atan2(p.y - m.diveFrom.y, p.x - m.diveFrom.x);
  let best = null, score = -Infinity;
  for (const off of [0, 0.5, -0.5, 1, -1, 1.6, -1.6]) {
    const x = p.x + Math.cos(a + off) * 4, y = p.y + Math.sin(a + off) * 4;
    if (world.nav.wayAt(x, y) !== OPEN) continue;
    const s = Math.hypot(x - m.diveFrom.x, y - m.diveFrom.y) + (world.vox.clear(x, y, 0.8, m.diveFrom.x, m.diveFrom.y, 0.4) ? 0 : 6);
    if (s > score) { score = s; best = [x, y]; }
  }
  if (best) go(world, p, m, best[0], best[1], 'run');
  p.intent.stance = 'stand';
  return true;
}

function crawl(world, p, m) {
  const i = p.intent;
  if (m.foe?.seen) {
    const d = apart(m.foe, p);
    aimAt(world, p, m, d);
    i.trigger = world.time > m.shakenUntil && shoot(world, p, m, d);
    if (i.trigger) return;
  }
  if (m.foe) {
    const spot = coverSpot(world, p, m, true);
    if (spot && apart(spot, p) > 0.5) go(world, p, m, spot.x, spot.y, 'walk');
    else face(p, m.foe.x, m.foe.y);
  }
}

function followBlood(world, p, m) {
  const b = m.blood;
  if (world.time > b.until) {
    m.blood = null;
    m.lookUntil = world.time + LOOK_ROUND;
    return;
  }
  go(world, p, m, b.x, b.y, 'creep');
  face(p, b.x, b.y);
  if (apart(b, p) < 0.8) seekBlood(world, p, m, b.at);
}

function seekBlood(world, p, m, after = -99) {
  let best = null;
  for (const t of world.trails) {
    if (t.team === p.team || world.time - t.at > 25 || t.at <= after) continue;
    if (apart(t, p) > 6 || lightAt(world, t.x, t.y) < 0.05) continue;
    if (!world.clearLine(p.x, p.y, 1.6, t.x, t.y, 0.1)) continue;
    if (!best || t.at > best.at) best = t;
  }
  if (best) {
    m.blood = { x: best.x, y: best.y, at: best.at, until: world.time + 8 };
    m.alertUntil = world.time + ALERT_FOR;
  }
}

function lookRound(world, p, m) {
  m.plan = 'look';
  m.sweep += STEP * 1.3;
  const a = m.post + Math.sin(m.sweep) * 2.2;
  gaze(p, a, 6);
  p.intent.stance = 'stand';
  torch(world, p, m, true);
  seekBlood(world, p, m);
}

function idleAbout(world, p, m) {
  m.plan = 'idle';
  const i = p.intent;
  i.stance = 'stand';
  i.aimZ = null;
  torch(world, p, m, false);
  if (world.time >= m.sniffAt) {
    m.sniffAt = world.time + 0.7;
    seekBlood(world, p, m);
  }
  const alert = world.time < m.alertUntil;
  if (m.posture === 'guard' || m.posture === 'ambush') {
    if (apart(m.home, p) > 1.2) go(world, p, m, m.home.x, m.home.y, 'walk');
    m.sweep += STEP * (alert ? 1.1 : 0.35);
    const a = m.post + Math.sin(m.sweep) * (m.posture === 'guard' ? 0.7 : 0.25);
    gaze(p, a, 12);
    if (m.posture === 'ambush') i.stance = 'crouch';
    return;
  }
  if (world.time < m.waitAt) {
    m.sweep += STEP * 0.6;
    const a = m.post + Math.sin(m.sweep) * 0.9;
    gaze(p, a, 8);
    return;
  }
  if (!m.goal || apart(m.goal, p) < 1) {
    m.post = p.face;
    m.waitAt = world.time + 2 + world.rng.next() * 3;
    if (m.beat) {
      m.turnAt = (m.turnAt + 1) % m.beat.length;
      m.goal = m.beat[m.turnAt];
    } else {
      const a = world.rng.next() * Math.PI * 2, r = world.rng.range(2, 10);
      m.goal = world.nav.near(m.home.x + Math.cos(a) * r, m.home.y + Math.sin(a) * r, 2);
    }
    m.path = null;
    return;
  }
  go(world, p, m, m.goal.x, m.goal.y, m.hurry ? 'walk' : 'creep');
}

function torch(world, p, m, wants) {
  if (world.steps % 12 >= EVERY) return;
  const dark = lightAt(world, p.x, p.y) < 0.1;
  const on = wants && dark && m.posture !== 'ambush';
  if (on !== p.torch) p.torch = on;
}

/** Looks a way, at nothing. */
const gaze = (p, a, far) => face(p, p.x + Math.cos(a) * far, p.y + Math.sin(a) * far);

export function face(p, x, y) {
  p.intent.aimX = x; p.intent.aimY = y; p.intent.aimZ = null;
}

/** With no way to be found, tries that way and round about, and over what is low: hemmed in by rubble, a step or two may free them. */
function grope(world, p, x, y) {
  const a = Math.atan2(y - p.y, x - p.x) + 2.2 * Math.sin(world.time * 0.9 + p.id), i = p.intent;
  i.walkX = Math.cos(a);
  i.walkY = Math.sin(a);
  i.vault = true;
}

/** The middles of the doors someone has found blocked. */
const blockedDoors = (world, m) => world.doors.filter((d) => !d.gone && world.time - (m.blocked?.[d.id] ?? -Infinity) < BLOCKED).map((d) => along(d, 0.5));

/** What has been shoved about that someone knows nothing of: not found in their way, nor seen from where they stand now. */
function unknown(world, p, m) {
  return world.things.filter((t) => {
    if (!t.moved || m.knows?.[t.id]) return false;
    const { x, y } = middle(t);
    if (Math.hypot(x - p.x, y - p.y) > 10 || !world.clearLine(p.x, p.y, p.z + eyeHeight(p), x, y, (t.z1 - world.vox.ground) / RES + 0.1)) return true;
    (m.knows ??= {})[t.id] = true;
    return false;
  });
}

/**
 * At a door that will not open, or at what somebody put in the way. The first
 * time they learn of the door and look for another way; there again, there is
 * none, and it is kicked until it gives. Returns whether they are at that.
 */
function forces(world, p, m, dx, dy) {
  const before = (q) => apart(q, p) < 1.1 && (q.x - p.x) * dx + (q.y - p.y) * dy > 0.1;
  const d = world.doors.find((l) => !l.gone && l.held && before(along(l, 0.5)));
  let at = d && along(d, 0.5);
  if (d && !(world.time - (m.blocked?.[d.id] ?? -Infinity) < BLOCKED)) {
    (m.blocked ??= {})[d.id] = world.time;
    if (d.behind !== null) (m.knows ??= {})[d.behind] = true;
    m.path = null;
    return true;
  }
  if (!d) {
    at = { x: p.x + dx * 0.6, y: p.y + dy * 0.6 };
    const t = thingAt(world, at.x, at.y);
    if (!t?.moved || world.nav.fineAt(at.x, at.y) !== SHUT) return false;
    if (!m.knows?.[t.id]) {
      (m.knows ??= {})[t.id] = true;
      m.path = null;
      return true;
    }
  }
  m.went = null;
  face(p, at.x, at.y);
  p.intent.stance = 'stand';
  if (p.kick === 0 && !p.intent.act && Math.abs(turn(p.face, Math.atan2(at.y - p.y, at.x - p.x))) < 0.5) p.intent.act = { do: 'kick' };
  return true;
}

/** Walks a route to a place, looking where it goes if nothing else holds the eye. */
export function go(world, p, m, x, y, pace, shun = null) {
  const i = p.intent;
  i.pace = pace;
  const moved = !m.goalAt || Math.hypot(m.goalAt.x - x, m.goalAt.y - y) > 2;
  // Matter has broken somewhere: the way is asked for again only if it is no longer one.
  if (m.path && m.navVersion !== world.nav.version && m.path.slice(m.leg).every((q, n, on) => world.nav.straight(n > 0 ? on[n - 1] : [p.x, p.y], q))) m.navVersion = world.nav.version;
  const wants = !m.path || moved || (world.time - m.pathAt > 0.75 && (m.leg >= m.path.length || m.navVersion !== world.nav.version));
  const may = world.searches > 0 && (moved || world.time - m.pathAt >= 0.3);
  // Without its turn at a search it goes on by the way it has.
  if (wants && !may && !m.path) return m.pathAt > world.time ? grope(world, p, x, y) : undefined;
  if (wants && may) {
    world.searches -= shun ? 2 : 1;
    m.pathAt = world.time;
    m.navVersion = world.nav.version;
    m.goalAt = { x, y };
    let price = null;
    if (shun) {
      // The flank keeps out of the threat's line of sight.
      const known = new Map();
      price = (a, b) => {
        // Sight is asked once for each metre square.
        const key = (a >> 2) + 4096 * (b >> 2);
        let toll = known.get(key);
        if (toll === undefined) known.set(key, (toll = watched(a, b)));
        return toll;
      };
      const watched = (a, b) => {
        const cx = ((a & ~3) + 2) / CELL, cy = ((b & ~3) + 2) / CELL, far = Math.hypot(cx - shun.x, cy - shun.y);
        if (far > 24 || far < 2) return 0;
        return world.vox.clear(cx, cy, 1.4, shun.x, shun.y, 1.4) ? 5 : 0;
      };
    }
    const vault = use(p, 'legL') < 0.4 ? 60 : 5, { nav } = world;
    // What they know nothing of is not there.
    const news = unknown(world, p, m), route = (more) => nav.route(p.x, p.y, x, y, { most: FAR, vault, soft: news.length > 0 ? (a, b) => (nav.openBut(a, b, news) ? 0 : null) : null, ...more });
    const moved = world.things.filter((t) => t.moved), shut = blockedDoors(world, m), round = shut.length > 0 ? (a, b) => (shut.some((q) => Math.hypot((a + 0.5) / CELL - q.x, (b + 0.5) / CELL - q.y) < 0.7) ? ROUND : 0) : null;
    // Out of sight if there is such a way, by any way if not, and at the last through what was put in it.
    m.path = (price && route({ price: round ? (a, b) => price(a, b) + round(a, b) : price, most: SLY })) || route({ price: round }) || (moved.length > 0 ? route({ price: round, soft: (a, b) => (nav.openBut(a, b, moved) ? THROUGH : null) }) : null);
    m.leg = 0;
    if (!m.path) {
      m.pathAt = world.time + 1;
      return grope(world, p, x, y);
    }
  }
  while (m.leg < m.path.length && Math.hypot(m.path[m.leg][0] - p.x, m.path[m.leg][1] - p.y) < 0.35) m.leg++;
  const w = m.path[m.leg];
  if (!w) return;
  // Walking and getting nowhere, whatever the legs do: another way out of the spot is felt for.
  const now = world.time;
  if (!m.went || now - m.went.last > 0.5 || apart(p, m.went) > 0.6) m.went = { x: p.x, y: p.y, at: now };
  m.went.last = now;
  if (now - m.went.at > 3) {
    if (now - m.went.at > 4.5) m.went = null;
    m.path = null;
    m.pathAt = now;
    return grope(world, p, x, y);
  }
  let dx = w[0] - p.x, dy = w[1] - p.y;
  const l = Math.hypot(dx, dy) || 1;
  dx /= l; dy /= l;
  if (p.speed < 0.3 && forces(world, p, m, dx, dy)) return;
  if (p.speed < 0.3) m.stuck += STEP;
  else m.stuck = 0;
  if (world.time < m.backOff) {
    i.walkX = -dx * 0.6 - dy * m.side; i.walkY = -dy * 0.6 + dx * m.side;
    return;
  }
  if (m.stuck > 0.8) {
    m.stuck = 0;
    m.side = -m.side;
    m.backOff = world.time + 0.5;
    m.path = null;
    return;
  }
  i.walkX = dx; i.walkY = dy;
  if (!m.foe) face(p, p.x + dx * 6, p.y + dy * 6);
  for (let d = 0.2; d < 0.65; d += 0.15) if (world.nav.fineAt(p.x + dx * d, p.y + dy * d) === LOW) i.vault = true;
  // A shut leaf in the way is pushed, or kicked in a fight.
  if (m.foe && pace === 'run') {
    for (const d of world.doors) {
      if (d.gone || Math.abs(d.swing) > 0.5) continue;
      const { x: mx, y: my } = along(d, 0.5), far = Math.hypot(mx - p.x, my - p.y);
      if (far < 1 && (mx - p.x) * dx + (my - p.y) * dy > 0.4 && p.kick === 0 && !i.act) {
        face(p, mx, my);
        if (Math.abs(turn(p.face, Math.atan2(my - p.y, mx - p.x))) < 0.5) i.act = { do: 'kick' };
      }
    }
  }
}

const WORDS = {
  shop: ['Put that away first.', 'No guns at the counter.', 'Put it away and we can talk.'], warned: ['That\'s close enough.', 'Keep walking.', 'We don\'t want trouble.', 'Who are you?'], aimed: ['Put it down!', 'Point that somewhere else!', 'Last warning!'],
  spotted: ['Contact!', 'There!', 'I see one!'], underFire: ['Taking fire!', 'I\'m hit!'], flanking: ['Going round!', 'On the flank!'], reloading: ['Reloading!'],
  manDown: ['Man down!'], fragOut: ['Frag out!'], breach: ['Breaching!', 'Through the wall!'], grenade: ['Grenade!'],
};

/** A shout: a real sound that friends and the player hear by the same rule. Returns whether there was breath for it. */
function shout(world, p, what, about, urgent = false) {
  const m = p.mind;
  if (p.undead || p.state !== 'up' || world.time - m.shoutAt < (urgent ? 2.5 : 4.5)) return false;
  m.shoutAt = world.time;
  const a = about ? Math.atan2(about.y - p.y, about.x - p.x) : m.foe ? Math.atan2(m.foe.y - p.y, m.foe.x - p.x) : p.face;
  world.emit({ kind: 'shout', what, words: world.rng.pick(WORDS[what]), x: p.x, y: p.y, z: 1.6, by: p.id, db: 88, toward: a, team: p.team, voice: p.id % 5 });
  return true;
}

/** Tells a bot to go and look for someone within `off` metres of a place. */
export function sendAfter(world, p, { id, x, y }, off = 0) {
  const m = p.mind, by = () => (off > 0 ? world.rng.range(-off, off) : 0);
  m.posture = 'free';
  m.alertUntil = world.time + ALERT_FOR;
  m.foe = suspect(world, id, x + by(), y + by(), off > 0 ? { edge: 1 } : {});
}

/** Whether a sound would mean anything to someone, were it to reach them. */
export function heeds(world, p, e, db) {
  if (p.surrendered || e.by === p.id) return false;
  if (p.undead) return db >= 40 && (e.by != null ? world.person(e.by)?.team !== p.team : e.kind === 'blast' || e.kind === 'broke') && (db >= 90 || !(p.mind.after?.until > world.time + 15));
  const { foe, alertUntil, posture, a } = p.mind, left = alertUntil - world.time;
  if (e.kind === 'shout') {
    // What is said to a stranger is no call to arms.
    if (e.team !== p.team || ['warned', 'aimed', 'shop'].includes(e.what)) return false;
    return left < ALERT_FOR - 1 || (!foe && e.what !== 'reloading' && e.what !== 'grenade') || ((e.what === 'manDown' || e.what === 'underFire') && posture !== 'free' && !a.holds);
  }
  if (e.kind === 'case' || e.kind === 'cloth' || e.kind === 'plate' || e.kind === 'whoosh') return false;
  if (e.by == null && e.kind !== 'blast' && e.kind !== 'broke') return false;
  // Nor what would tell them no more than they know: it is dear to follow a sound through walls.
  const loud = db >= 80;
  if (e.kind === 'struck') { if (left >= 9) return false; }
  else if (foe?.seen) { if (!loud || left >= ALERT_FOR - 1) return false; }
  else if (foe && world.time - foe.at < (loud ? 0.2 : 1.5)) return false;
  // Minds keep no map of where their own band stands, so own-band sounds are skipped by team.
  const by = e.by != null ? world.person(e.by) : null;
  return by ? by.team !== p.team : e.kind === 'blast' || e.kind === 'broke';
}

/** A bot hears something it heeds: it may learn roughly where a foe is. */
export function heard(world, p, e, db) {
  const m = p.mind;
  if (p.undead) roused(world, p, e, db);
  if (p.undead && !shoots(p)) return;
  if (e.kind === 'shout') {
    m.alertUntil = world.time + ALERT_FOR;
    const d = apart(e, p);
    if ((e.what === 'manDown' || e.what === 'underFire') && d < 18 && !m.a.holds) m.posture = 'free';
    if (!m.foe && e.what !== 'reloading' && e.what !== 'grenade') {
      const a = e.toward + world.rng.normal() * 0.2;
      m.foe = suspect(world, null, e.x + Math.cos(a) * 7, e.y + Math.sin(a) * 7, { edge: 1, far: d > 25 });
    }
    return;
  }
  if (e.kind === 'struck') return void (m.alertUntil = Math.max(m.alertUntil, world.time + 10));
  if (db >= 80) m.alertUntil = world.time + ALERT_FOR;
  if (m.foe?.seen) return;
  const d = apart(e, p);
  const a = Math.atan2(e.y - p.y, e.x - p.x);
  const behind = Math.abs(turn(p.face, a)) / Math.PI;
  const err = 0.035 + (0.35 - 0.035) * behind;
  const at = a + world.rng.normal() * err, r = d * (1 + world.rng.normal() * 0.08);
  m.foe = suspect(world, null, p.x + Math.cos(at) * r, p.y + Math.sin(at) * r, { edge: 0.6, far: d > 25 });
}
