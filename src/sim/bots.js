// The minds. A bot sees, hears and remembers, picks a plan a few times a
// second, and writes the same intent a player's keys do.

import { clamp, pointSegment, turn } from '../core/math.js';
import { ARCHETYPES } from '../data/minds.js';
import { CLASSES } from '../data/guns.js';
import { ITEMS } from '../data/catalogue.js';
import { MATERIALS } from './materials.js';
import { CELL, LOW, OPEN } from './nav.js';
import { eyeHeight, gunHeight, use } from './people.js';
import { canReload, heldGun, heldItem, loaded } from './weapon.js';
import { dropAt } from './items.js';
import { bleeding, treats } from './health.js';
import { lightAt, shows, sightOf } from './sight.js';
import { leafAngle } from './doors.js';

const EVERY = 4, STEP = EVERY / 60;
const NOTICE = 0.75, ALERT_NOTICE = 0.35, ACQUIRE = 0.5, SURPRISED = 1.5, FORGET = 25, LOOK_ROUND = 5, ALERT_FOR = 35;

export function giveMind(world, p, kind, { posture = 'free', post = null, beat = null, home = null } = {}) {
  p.mind = {
    kind, a: ARCHETYPES[kind], posture, post: post ?? p.face, beat, home: home ?? [p.x, p.y], foe: null, notice: 0, alertUntil: -1, aimedAt: 0, poor: 1, lastSaw: -99,
    path: null, goal: null, pathAt: -9, leg: 0, plan: 'idle', cover: null, coverAt: -9, side: world.rng.chance(0.5) ? 1 : -1, sideAt: 0, shakenUntil: 0, nerve: 1,
    nextShot: 0, holdUntil: 0, sawFriend: world.time, bereavedUntil: 0, lookUntil: 0, sweep: world.rng.next() * 6, stuck: 0, backOff: 0, shoutAt: -9,
    threwAt: -9, seenFor: 0, blockedFor: 0, flank: null, fleeing: null, dive: -1, next: 0, suppressing: 0, wound: 0, blood: null, sniffAt: 0, waitAt: 0, turnAt: 0, spotted: false,
  };
}

/** Every bot's thinking for this step: a quarter of them each time. */
export function think(world) {
  for (let k = 0; k < world.people.length; k++) {
    const p = world.people[k];
    const m = p.mind;
    if (!m || p.state === 'dead') continue;
    if ((world.steps + k) % EVERY === 0) mind(world, p, m);
    if (p.intent.trigger && !fair(world, p)) p.intent.trigger = false;
  }
}

/**
 * Nobody is shot by someone they could not have seen: a hostile fires only
 * from inside the player's picture and while the player's eyes can find it.
 */
export function fair(world, p) {
  const me = world.player;
  if (!me || p.team === 'player') return true;
  const v = world.view, f = world.fallback;
  const inside = (cx, cy, hw, hh) => Math.abs(p.x - cx) < hw - 1.5 && Math.abs(p.y - cy) < hh - 1.5;
  return (inside(v.x, v.y, v.hw, v.hh) || inside(me.x, me.y, f.hw, f.hh)) && (p.shown ?? 0) > 0.08;
}

const enemies = (world, p) => world.people.filter((o) => o.team !== p.team && o.state !== 'dead' && !o.surrendered);
const friends = (world, p) => world.people.filter((o) => o !== p && o.team === p.team && o.mind);

function mind(world, p, m) {
  const i = p.intent;
  i.walkX = 0; i.walkY = 0; i.trigger = false; i.vault = false; i.lean = 0; i.useHeld = p.task?.kind === 'treat';
  if (p.surrendered) {
    i.stance = 'crouch';
    i.aimX = p.x + Math.cos(p.face); i.aimY = p.y + Math.sin(p.face);
    return;
  }
  look(world, p, m);
  nerves(world, p, m);
  if (p.surrendered || p.escaped) return;
  if (grenadesNear(world, p, m)) return;
  if (m.fleeing) return flee(world, p, m);
  tend(world, p, m);
  const known = m.foe && world.time - m.foe.at < FORGET;
  if (!known) m.foe = null;
  const armed = canFight(world, p);
  const shaken = world.time < m.shakenUntil;
  const pinned = p.suppressed > 0.1;
  if (p.state === 'down') return crawl(world, p, m);
  if (m.foe && (!armed || shaken || (pinned && m.plan !== 'peek') || p.task?.kind === 'treat')) return fallBack(world, p, m, pinned);
  if (m.foe?.seen) return fight(world, p, m);
  if (m.foe) return hunt(world, p, m);
  if (m.blood) return followBlood(world, p, m);
  if (world.time < m.lookUntil) return lookRound(world, p, m);
  idleAbout(world, p, m);
}

/** What the eyes make of every foe, and what is remembered. */
function look(world, p, m) {
  const sight = sightOf(world, p);
  const alert = world.time < m.alertUntil || m.foe !== null;
  let best = null, share = 0;
  for (const o of enemies(world, p)) {
    const s = shows(world, p, o, sight);
    if (s > share) { share = s; best = o; }
  }
  if (best && p.team === 'hostile') {
    // It notices only from inside what the player's picture could show.
    const f = world.fallback, v = world.view, me = world.player;
    const shown = Math.abs(p.x - v.x) < v.hw + 1 && Math.abs(p.y - v.y) < v.hh + 1;
    if (me && !shown && !(Math.abs(p.x - me.x) < f.hw + 1 && Math.abs(p.y - me.y) < f.hh + 1)) best = null;
  }
  if (best) {
    const d = Math.max(0.5, Math.hypot(best.x - p.x, best.y - p.y));
    const lit = best.torch ? 2.4 : 1;
    m.notice += (STEP * share * Math.min(1, 1.82 / d / 0.082) * lit) / (alert ? ALERT_NOTICE : NOTICE);
    if (m.notice >= 1 || m.foe?.seen) {
      m.notice = 1;
      const news = !m.foe?.seen;
      if (news) {
        const idle = m.plan === 'idle' && !alert;
        if (world.time - m.lastSaw > 2) {
          m.aimedAt = world.time + (idle ? SURPRISED : ACQUIRE);
          m.poor = 1;
        }
        m.alertUntil = world.time + ALERT_FOR;
        if (!m.spotted) shout(world, p, 'spotted', best);
        m.spotted = true;
        m.flank = null;
      }
      m.foe = { id: best.id, x: best.x, y: best.y, z: best.z, vx: best.vx, vy: best.vy, at: world.time, seen: true, share };
      m.lastSaw = world.time;
      m.seenFor += STEP;
    }
  } else {
    m.notice = Math.max(0, m.notice - STEP / NOTICE);
    if (m.foe?.seen) {
      m.foe.seen = false;
      m.foe.lostX = m.foe.vx; m.foe.lostY = m.foe.vy;
    }
    m.seenFor = 0;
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
    if (by && !m.foe && by.team !== p.team) {
      const d = Math.hypot(by.x - p.x, by.y - p.y);
      m.foe = { id: by.id, x: by.x + world.rng.normal() * d * 0.08, y: by.y + world.rng.normal() * d * 0.08, z: 0, vx: 0, vy: 0, at: world.time, seen: false };
      m.posture = 'free';
    }
    shout(world, p, 'underFire', by);
  }
  for (const f of friends(world, p)) {
    const d = Math.hypot(f.x - p.x, f.y - p.y);
    if (d > 12) continue;
    if (f.state === 'dead' && !m[`mourned${f.id}`] && d < 9 && world.clearLine(p.x, p.y, 1.5, f.x, f.y, 0.4)) {
      m[`mourned${f.id}`] = true;
      m.bereavedUntil = world.time + 12;
      m.alertUntil = world.time + ALERT_FOR;
      shout(world, p, 'manDown', null);
    } else if (f.state === 'up') m.sawFriend = world.time;
  }
}

function nerves(world, p, m) {
  if (p.team !== 'hostile') return;
  const pinned = p.suppressed > 0.1 || world.time < m.shakenUntil;
  const alone = world.time - m.sawFriend > 3;
  const bereaved = world.time < m.bereavedUntil;
  if (pinned) m.nerve = Math.max(0, m.nerve - STEP * (0.17 + (alone ? 0.1 : 0) + (bereaved ? 0.28 : 0)));
  else m.nerve = Math.min(1, m.nerve + STEP * 0.14);
  const broken = m.nerve < 0.22 && (pinned || bereaved);
  const dry = !canFight(world, p);
  if (!m.foe || !(broken || dry) || !(alone || bereaved)) return;
  const d = Math.hypot(m.foe.x - p.x, m.foe.y - p.y);
  const way = p.state === 'up' && !m.fleeing ? exitLane(world, p, m) : null;
  if (way) m.fleeing = { x: way[0], y: way[1], until: world.time + 14 };
  else if (!m.fleeing && d < 6 && m.foe.seen && world.time > m.shakenUntil && (dry || (bereaved && p.hp < 55))) giveUp(world, p);
}

/** An open lane away from the threat to run down. */
function exitLane(world, p, m) {
  const away = Math.atan2(p.y - m.foe.y, p.x - m.foe.x);
  for (const off of [0, 0.7, -0.7, 1.25, -1.25]) {
    const a = away + off, x = p.x + Math.cos(a) * 10, y = p.y + Math.sin(a) * 10;
    if (x < 1 || y < 1 || x > world.w - 1 || y > world.h - 1) continue;
    if (world.nav.straight([p.x, p.y], [x, y])) return [x, y];
  }
  return null;
}

export function giveUp(world, p) {
  const item = heldItem(world, p);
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
  const there = Math.hypot(p.x - f.x, p.y - f.y) < 1.2;
  if (!there && world.time < f.until) return;
  if ((p.shown ?? 0) < 0.05 && world.time - p.seenAt > 2) {
    p.escaped = true;
    m.fleeing = null;
    m.foe = null;
    m.posture = 'guard';
  } else {
    const way = m.foe && exitLane(world, p, m);
    if (way) m.fleeing = { x: way[0], y: way[1], until: world.time + 14 };
    else giveUp(world, p);
  }
}

const canFight = (world, p) => {
  const g = heldGun(world, p);
  if (g && (loaded(world, g) > 0 || canReload(world, p, g))) return true;
  if (!g && heldItem(world, p) && ITEMS.get(heldItem(world, p).def).kind === 'grenade') return true;
  return p.slots.some((id) => id && (loaded(world, world.items.get(id)) > 0 || canReload(world, p, world.items.get(id))));
};

/** Keeps the gun fed and wounds dressed when there is time for it. */
function tend(world, p, m) {
  if (p.task) return;
  const g = heldGun(world, p);
  const seen = m.foe?.seen;
  // A scratch can wait while someone is near; nothing waits for a man down.
  if (!seen && bleeding(p) > (m.foe && p.state === 'up' ? 0.3 : 0.02) && world.time > m.shakenUntil - 0.6) {
    for (const i of world.items.ownedBy(p)) {
      const d = ITEMS.get(i.def);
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
    if (heldItem(world, p)) return;
    const n = p.slots.findIndex((id) => id && (loaded(world, world.items.get(id)) > 0 || canReload(world, p, world.items.get(id))));
    if (n >= 0) p.intent.act = { do: 'slot', n };
    return;
  }
  const n = loaded(world, g);
  if (n === 0) {
    const other = p.slots.findIndex((id) => id && loaded(world, world.items.get(id)) > 0);
    if (seen && other >= 0) p.intent.act = { do: 'slot', n: other };
    else if (canReload(world, p, g)) {
      p.intent.act = { do: 'reload', emergency: !!seen };
      if (m.foe) shout(world, p, 'reloading', null);
    } else if (other >= 0) p.intent.act = { do: 'slot', n: other };
  } else if (!seen && canReload(world, p, g)) {
    const d = ITEMS.get(g.def);
    const full = d.family ? ITEMS.get(world.items.get(g.mag)?.def)?.rounds ?? 1 : d.holds;
    if (n < full / 3) p.intent.act = { do: 'reload', emergency: false };
  } else if (!g.chamber && ['closed', 'pump', 'tube', 'bolt'].includes(ITEMS.get(g.def).action) && !(g.next > world.time)) p.intent.act = { do: 'rack' };
}

const gunClass = (world, p) => {
  const g = heldGun(world, p);
  return CLASSES[g ? ITEMS.get(g.def).cls : 'pistol'];
};

function fight(world, p, m) {
  m.plan = 'fight';
  const f = m.foe, c = gunClass(world, p);
  const dx = f.x - p.x, dy = f.y - p.y, d = Math.max(0.1, Math.hypot(dx, dy));
  const ux = dx / d, uy = dy / d;
  aimAt(world, p, m, d);
  torch(world, p, m, true);
  const i = p.intent;
  i.pace = m.a.pace === 'run' && d > c.ideal ? 'run' : m.a.pace === 'creep' ? 'creep' : 'walk';
  const allowed = fair(world, p);
  // Close in when it may not fire: from the fog it walks into view first.
  if (!allowed) {
    go(world, p, m, f.x, f.y, 'walk');
    return;
  }
  const spot = coverSpot(world, p, m, false);
  const usesCover = spot && d > c.ideal * 0.45 && !(m.a.holds && d < c.ideal * 0.55);
  if (usesCover) {
    const away = Math.hypot(spot.x - p.x, spot.y - p.y);
    if (away > 0.35) {
      go(world, p, m, spot.x, spot.y, d > 9 ? 'run' : 'walk');
      if (m.poor < 0.8) i.trigger = shoot(world, p, m, d);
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
  if (d < 0.95 && (p.task?.kind === 'reload' || !heldGun(world, p) || loaded(world, heldGun(world, p)) === 0)) i.act = { do: 'kick' };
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
  const g = heldGun(world, p);
  if (!g || p.task || world.time < m.aimedAt || p.ready < 0.6) return false;
  const def = ITEMS.get(g.def), c = CLASSES[def.cls];
  if (d > c.engage * 1.35) return false;
  const want = Math.atan2(p.intent.aimY - p.y, p.intent.aimX - p.x);
  if (Math.abs(turn(p.face, want)) > 0.12) return false;
  const h = p.z + gunHeight(p), tz = p.intent.aimZ ?? h;
  if (!world.clearLine(p.x + Math.cos(want) * 0.3, p.y + Math.sin(want) * 0.3, h, m.foe.x, m.foe.y, tz)) {
    m.blockedFor += STEP;
    return false;
  }
  m.blockedFor = 0;
  for (const f of friends(world, p)) {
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
  const c = gunClass(world, p);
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

function fallBack(world, p, m, pinned) {
  m.plan = 'back';
  const f = m.foe, i = p.intent;
  face(p, f.x, f.y);
  const spot = coverSpot(world, p, m, true);
  if (spot && Math.hypot(spot.x - p.x, spot.y - p.y) > 0.4) go(world, p, m, spot.x, spot.y, pinned ? 'walk' : 'run');
  else if (!spot) {
    const a = Math.atan2(p.y - f.y, p.x - f.x);
    const to = world.nav.near(p.x + Math.cos(a) * 7, p.y + Math.sin(a) * 7, 3);
    if (to) go(world, p, m, to[0], to[1], 'run');
  }
  i.stance = pinned || (spot && Math.hypot(spot.x - p.x, spot.y - p.y) <= 0.4) ? 'crouch' : 'stand';
  if (!canFight(world, p)) smokeOut(world, p, m, 0.3);
}

function hunt(world, p, m) {
  m.plan = 'hunt';
  const f = m.foe, i = p.intent;
  const age = world.time - f.at;
  const d = Math.hypot(f.x - p.x, f.y - p.y);
  const holds = m.posture === 'guard' || m.posture === 'ambush' || m.a.holds;
  face(p, f.x, f.y);
  torch(world, p, m, m.posture !== 'ambush');
  if (throwAt(world, p, m, d, age)) return;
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
    m.flank = goes && d > 7 ? { side: world.rng.chance(0.5) ? 1 : -1 } : false;
    if (m.flank) shout(world, p, 'flanking', null);
  }
  if (d < 1.5 || (age > 6 && d < 2.6)) {
    m.lookUntil = world.time + LOOK_ROUND;
    m.foe = null;
    m.flank = null;
    return;
  }
  let gx = f.x, gy = f.y;
  if (d > 12) {
    const off = Math.min(6, d * 0.3) * m.side;
    const near = world.nav.near(f.x - ((f.y - p.y) / d) * off, f.y + ((f.x - p.x) / d) * off, 3);
    if (near) [gx, gy] = near;
  }
  i.stance = 'stand';
  if (d > 7 && d < 20) smokeOut(world, p, m, 0.12);
  go(world, p, m, gx, gy, m.a.pace === 'run' && d > 5 ? 'run' : d < 5 ? 'creep' : m.a.pace, m.flank ? f : null);
}

function suppress(world, p, m, d) {
  const g = heldGun(world, p);
  if (!g || p.task || loaded(world, g) < 3) return false;
  if (m.suppressing < world.time && !world.rng.chance(m.a.suppress * 2.5 * STEP)) return false;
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
  if (solid > 0.35 || layers > 2 || !fair(world, p)) return false;
  if (friends(world, p).some((o) => o.state !== 'dead' && pointSegment(o.x, o.y, p.x, p.y, f.x, f.y) < 0.6)) return false;
  if (m.suppressing < world.time) m.suppressing = world.time + 0.4;
  m.poor = 0.85;
  aimAt(world, p, m, d);
  p.intent.trigger = Math.abs(turn(p.face, Math.atan2(f.y - p.y, f.x - p.x))) < 0.2 && world.time > m.aimedAt;
  return true;
}

function throwAt(world, p, m, d, age) {
  const held = heldItem(world, p);
  const live = held && ITEMS.get(held.def).kind === 'grenade';
  const f = m.foe;
  if (live) {
    if (p.task) return true;
    const smoke = !!ITEMS.get(held.def).smoke;
    if (smoke ? d < 2 : d < 9.5) {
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
  if (p.task || age > 6 || d < 10 || d > 25 || world.time - m.threwAt < 15 || !world.rng.chance(0.33 * STEP)) return false;
  if (friends(world, p).some((o) => o.state === 'up' && Math.hypot(o.x - f.x, o.y - f.y) < 13)) return false;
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
  const g = world.items.ownedBy(p).find((i) => ITEMS.get(i.def).kind === 'grenade' && i.place.at === 'grid' && test(ITEMS.get(i.def)));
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
    if (!t.live || ITEMS.get(t.def).smoke) continue;
    const far = Math.hypot(t.x - p.x, t.y - p.y);
    if (far < d && (far < 3 || world.vox.clear(p.x, p.y, 1.4, t.x, t.y, Math.max(0.15, t.z)))) { d = far; worst = t; }
  }
  if (worst && m.dive < world.time) {
    m.dive = world.time + 1.6;
    m.diveFrom = [worst.x, worst.y];
    if (worst.by !== p.id) shout(world, p, 'grenade', null, true);
  }
  if (m.dive < world.time || p.state !== 'up') return false;
  const a = Math.atan2(p.y - m.diveFrom[1], p.x - m.diveFrom[0]);
  let best = null, score = -Infinity;
  for (const off of [0, 0.5, -0.5, 1, -1, 1.6, -1.6]) {
    const x = p.x + Math.cos(a + off) * 4, y = p.y + Math.sin(a + off) * 4;
    if (world.nav.wayAt(x, y) !== OPEN) continue;
    const s = Math.hypot(x - m.diveFrom[0], y - m.diveFrom[1]) + (world.vox.clear(x, y, 0.8, m.diveFrom[0], m.diveFrom[1], 0.4) ? 0 : 6);
    if (s > score) { score = s; best = [x, y]; }
  }
  if (best) go(world, p, m, best[0], best[1], 'run');
  p.intent.stance = 'stand';
  return true;
}

function crawl(world, p, m) {
  const i = p.intent;
  if (m.foe?.seen) {
    const d = Math.hypot(m.foe.x - p.x, m.foe.y - p.y);
    aimAt(world, p, m, d);
    i.trigger = world.time > m.shakenUntil && shoot(world, p, m, d);
    if (i.trigger) return;
  }
  if (m.foe) {
    const spot = coverSpot(world, p, m, true);
    if (spot && Math.hypot(spot.x - p.x, spot.y - p.y) > 0.5) go(world, p, m, spot.x, spot.y, 'walk');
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
  if (Math.hypot(b.x - p.x, b.y - p.y) < 0.8) seekBlood(world, p, m, b.at);
}

function seekBlood(world, p, m, after = -99) {
  let best = null;
  for (const t of world.trails) {
    if (t.team === p.team || world.time - t.at > 25 || t.at <= after) continue;
    if (Math.hypot(t.x - p.x, t.y - p.y) > 6 || lightAt(world, t.x, t.y) < 0.05) continue;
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
  p.intent.aimX = p.x + Math.cos(a) * 6; p.intent.aimY = p.y + Math.sin(a) * 6; p.intent.aimZ = null;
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
    const away = Math.hypot(m.home[0] - p.x, m.home[1] - p.y);
    if (away > 1.2) go(world, p, m, m.home[0], m.home[1], 'walk');
    m.sweep += STEP * (alert ? 1.1 : 0.35);
    const a = m.post + Math.sin(m.sweep) * (m.posture === 'guard' ? 0.7 : 0.25);
    i.aimX = p.x + Math.cos(a) * 12; i.aimY = p.y + Math.sin(a) * 12;
    if (m.posture === 'ambush') i.stance = 'crouch';
    return;
  }
  if (world.time < m.waitAt) {
    m.sweep += STEP * 0.6;
    const a = m.post + Math.sin(m.sweep) * 0.9;
    i.aimX = p.x + Math.cos(a) * 8; i.aimY = p.y + Math.sin(a) * 8;
    return;
  }
  if (!m.goal || Math.hypot(m.goal[0] - p.x, m.goal[1] - p.y) < 1) {
    m.post = p.face;
    m.waitAt = world.time + 2 + world.rng.next() * 3;
    if (m.beat) {
      m.turnAt = (m.turnAt + 1) % m.beat.length;
      m.goal = m.beat[m.turnAt];
    } else {
      const a = world.rng.next() * Math.PI * 2, r = world.rng.range(2, 10);
      m.goal = world.nav.near(m.home[0] + Math.cos(a) * r, m.home[1] + Math.sin(a) * r, 2);
    }
    m.path = null;
    return;
  }
  go(world, p, m, m.goal[0], m.goal[1], m.hurry ? 'walk' : 'creep');
}

function torch(world, p, m, wants) {
  if (world.steps % 12 >= EVERY) return;
  const dark = lightAt(world, p.x, p.y) < 0.1;
  const on = wants && dark && m.posture !== 'ambush';
  if (on !== p.torch) p.torch = on;
}

function face(p, x, y) {
  p.intent.aimX = x; p.intent.aimY = y; p.intent.aimZ = null;
}

/** Walks a route to a place, looking where it goes if nothing else holds the eye. */
function go(world, p, m, x, y, pace, shun = null) {
  const i = p.intent;
  i.pace = pace;
  const moved = !m.goalAt || Math.hypot(m.goalAt[0] - x, m.goalAt[1] - y) > 2;
  if (!m.path || moved || (world.time - m.pathAt > 0.75 && (m.leg >= m.path.length || m.navVersion !== world.nav.version))) {
    if ((world.time - m.pathAt < 0.3 && !moved) || world.searches <= 0) return;
    world.searches -= shun ? 2 : 1;
    m.pathAt = world.time;
    m.navVersion = world.nav.version;
    m.goalAt = [x, y];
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
    m.path = world.nav.route(p.x, p.y, x, y, { price, most: shun ? 4000 : 14000, vault: use(p, 'legL') < 0.4 ? 60 : 5 });
    m.leg = 0;
    if (!m.path) {
      m.pathAt = world.time + 1;
      return;
    }
  }
  while (m.leg < m.path.length && Math.hypot(m.path[m.leg][0] - p.x, m.path[m.leg][1] - p.y) < 0.35) m.leg++;
  const w = m.path[m.leg];
  if (!w) return;
  let dx = w[0] - p.x, dy = w[1] - p.y;
  const l = Math.hypot(dx, dy) || 1;
  dx /= l; dy /= l;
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
  if (!m.foe) { i.aimX = p.x + dx * 6; i.aimY = p.y + dy * 6; i.aimZ = null; }
  for (let d = 0.2; d < 0.65; d += 0.15) if (world.nav.fineAt(p.x + dx * d, p.y + dy * d) === LOW) i.vault = true;
  // A shut leaf in the way is pushed, or kicked in a fight.
  if (m.foe && pace === 'run') {
    for (const d of world.doors) {
      if (d.gone || Math.abs(d.swing) > 0.5) continue;
      const a = leafAngle(d), mx = d.x + Math.cos(a) * d.length * 0.5, my = d.y + Math.sin(a) * d.length * 0.5;
      const far = Math.hypot(mx - p.x, my - p.y);
      if (far < 1 && (mx - p.x) * dx + (my - p.y) * dy > 0.4 && p.kick === 0 && !i.act) {
        face(p, mx, my);
        if (Math.abs(turn(p.face, Math.atan2(my - p.y, mx - p.x))) < 0.5) i.act = { do: 'kick' };
      }
    }
  }
}

const WORDS = {
  spotted: ['Contact!', 'There!', 'I see one!'], underFire: ['Taking fire!', 'I\'m hit!'], flanking: ['Going round!', 'On the flank!'], reloading: ['Reloading!'],
  manDown: ['Man down!'], fragOut: ['Frag out!'], grenade: ['Grenade!'],
};

/** A shout: a real sound that friends and the player hear by the same rule. */
function shout(world, p, what, about, urgent = false) {
  const m = p.mind;
  if (p.team !== 'hostile' || p.state !== 'up' || world.time - m.shoutAt < (urgent ? 2.5 : 4.5)) return;
  m.shoutAt = world.time;
  const a = about ? Math.atan2(about.y - p.y, about.x - p.x) : m.foe ? Math.atan2(m.foe.y - p.y, m.foe.x - p.x) : p.face;
  world.emit({ kind: 'shout', what, words: world.rng.pick(WORDS[what]), x: p.x, y: p.y, z: 1.6, by: p.id, db: 88, toward: a, team: p.team, voice: p.id % 5 });
}

/** Tells a bot roughly where to look for someone, and to go and do it. */
export function sendAfter(world, p, who, off = 4) {
  const m = p.mind;
  m.posture = 'free';
  m.alertUntil = world.time + ALERT_FOR;
  m.foe = { id: who.id, x: clamp(who.x + world.rng.range(-off, off), 1, world.w - 1), y: clamp(who.y + world.rng.range(-off, off), 1, world.h - 1), z: 0, vx: 0, vy: 0, at: world.time, seen: false };
}

/** A bot hears something: it may learn roughly where a foe is. */
export function heard(world, p, e, db) {
  const m = p.mind;
  if (p.surrendered || p.escaped) return;
  const by = e.by !== undefined && e.by !== null ? world.person(e.by) : null;
  if (e.kind === 'shout') {
    if (e.team !== p.team) return;
    m.alertUntil = world.time + ALERT_FOR;
    const d = Math.hypot(e.x - p.x, e.y - p.y);
    if ((e.what === 'manDown' || e.what === 'underFire') && d < 18 && !m.a.holds) m.posture = 'free';
    if (!m.foe && e.what !== 'reloading' && e.what !== 'grenade') {
      const a = e.toward + world.rng.normal() * 0.2;
      m.foe = { id: world.player?.id ?? -1, x: clamp(e.x + Math.cos(a) * 7, 1, world.w - 1), y: clamp(e.y + Math.sin(a) * 7, 1, world.h - 1), z: 0, vx: 0, vy: 0, at: world.time, seen: false, far: d > 25 };
    }
    return;
  }
  if (by && by.team === p.team) return;
  if (!by && e.kind !== 'blast' && e.kind !== 'broke') return;
  if (e.kind === 'struck' && by) return void (m.alertUntil = Math.max(m.alertUntil, world.time + 10));
  if (db >= 80) m.alertUntil = world.time + ALERT_FOR;
  if (m.foe?.seen) return;
  const d = Math.hypot(e.x - p.x, e.y - p.y);
  const a = Math.atan2(e.y - p.y, e.x - p.x);
  const behind = Math.abs(turn(p.face, a)) / Math.PI;
  const err = 0.035 + (0.35 - 0.035) * behind;
  const at = a + world.rng.normal() * err, r = d * (1 + world.rng.normal() * 0.08);
  // Quiet news does not replace something fresher and surer.
  if (m.foe && world.time - m.foe.at < 1.5 && db < 80) return;
  m.foe = { id: by?.id ?? world.player?.id ?? -1, x: clamp(p.x + Math.cos(at) * r, 0.6, world.w - 0.6), y: clamp(p.y + Math.sin(at) * r, 0.6, world.h - 0.6), z: 0, vx: 0, vy: 0, at: world.time, seen: false, far: d > 25 };
}
