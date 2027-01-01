// The dead who walk. They know no fear and no pain, go by what they hear and
// see close by, and want whoever is alive. Some still know what a gun is for.

import { Rng, hash } from '../core/rng.js';
import { apart } from '../core/math.js';
import { ofKind } from '../data/catalogue.js';
import { face, giveMind, go } from './bots.js';
import { issue } from './loadout.js';
import { stow } from './items.js';
import { shows } from './sight.js';
import { heldGun } from './weapon.js';

export const UNDEAD = 'undead';
/** Each kind: how likely, what it wears, how fast it comes (share of a walk or a run), and whether it shoots. */
export const KINDS = {
  shambler: { often: 10, kit: 'undead', pace: 'walk', share: 0.5 },
  runner: { often: 2.2, kit: 'undead', pace: 'run', share: 0.8 },
  undead_police: { often: 0.5, kit: 'guard', pace: 'walk', share: 0.6, armed: true },
  undead_soldier: { often: 0.35, kit: 'rifleman', pace: 'walk', share: 0.65, armed: true },
};
const SKINS = ['#8b937a', '#79856c', '#9a9a86', '#6f7a68', '#a19c8c'];
/** How near they see anyone at all (m), how near their hands reach, and how long between blows (s). */
const SEES = 22, REACH = 0.95, BLOWS = 1.6;
/** How long they go on after what they no longer see or hear (s), and how near to it they think themselves there (m). */
const SEEKS = 25, THERE = 1.5;
/** In so many thoughts they look about once. */
const LOOKS = 3;

/** One of the dead, `id` deciding who they were. */
export function addUndead(world, { x, y, id, seed, kind = null }) {
  const rng = new Rng(hash(seed, 'undead', id)), k = kind ?? rng.weighted(Object.entries(KINDS).map(([n, q]) => [n, q.often]));
  const p = world.add({ team: UNDEAD, x, y, face: rng.range(-Math.PI, Math.PI), look: { skin: rng.pick(SKINS) } });
  Object.assign(p, { id, kind: k, undead: true, room: -1 });
  issue(world, p, KINDS[k].kit, { rng });
  // Now and then something is still in their pockets.
  if (rng.chance(0.3)) { const d = rng.pick([...ofKind('food'), ...ofKind('ammo').filter((a) => a.tier < 1)]), i = world.items.make(d.id, d.heap ? { n: rng.int(2, 9) } : {}); if (!stow(world, p, i)) world.items.drop(i); }
  giveMind(world, p, KINDS[k].armed ? k : 'shambler');
  p.hurries = rng.range(0.8, 1.15);
  return p;
}

/** The living they would have. */
const prey = (world, p) => world.people.filter((o) => o.team !== UNDEAD && o.state !== 'dead');

/** What one does next: at someone, toward a noise, or nothing much. */
export function roam(world, p, m) {
  const i = p.intent, now = world.time, k = KINDS[p.kind];
  Object.assign(i, { stance: 'stand', aimZ: null });
  m.thinks = (m.thinks ?? p.id) + 1;
  if (m.thinks % LOOKS === 0) {
    let best = null, near = SEES;
    for (const o of prey(world, p)) {
      const d = apart(o, p);
      if (d < near && (d < 1.5 || shows(world, p, o) > 0)) { near = d; best = o; }
    }
    if (best) {
      if (!m.after) world.emit({ kind: 'shout', what: 'groan', words: '…', x: p.x, y: p.y, z: 1.5, by: p.id, db: 66, toward: p.face, team: p.team, voice: p.id % 5 });
      m.after = { id: best.id, x: best.x, y: best.y, until: now + SEEKS };
    }
  }
  const o = m.after?.id != null ? world.person(m.after.id) : null;
  if (o && o.state !== 'dead' && apart(o, p) < REACH + 0.3) {
    face(p, o.x, o.y);
    if (now > (m.blowAt ?? 0) && apart(o, p) < REACH) {
      m.blowAt = now + BLOWS * world.rng.range(0.8, 1.3);
      i.act = { do: 'melee' };
    } else pace(i, o.x - p.x, o.y - p.y, k, p, 0.5);
    return;
  }
  if (m.after) {
    const { x, y, until } = m.after;
    // At a noise's place there is nothing more to go by. Somebody is not reached until they are in hand.
    if (now > until || (m.after.id == null && apart(m.after, p) < THERE)) m.after = null;
    else return toward(world, p, m, x, y, k);
  }
  // A step or two one way or another, and a long time between.
  if (now > (m.stirs ?? 0)) {
    m.stirs = now + world.rng.range(4, 22);
    m.drift = world.rng.chance(0.6) ? world.rng.range(-Math.PI, Math.PI) : null;
    m.driftTo = now + world.rng.range(1, 4);
  }
  if (m.drift != null && now < m.driftTo) {
    face(p, p.x + Math.cos(m.drift) * 4, p.y + Math.sin(m.drift) * 4);
    pace(i, Math.cos(m.drift), Math.sin(m.drift), KINDS.shambler, p, 0.6);
  }
}

function pace(i, dx, dy, k, p, slow = 1) {
  const l = Math.hypot(dx, dy) || 1, share = k.share * p.hurries * slow;
  i.pace = k.pace;
  i.walkX = (dx / l) * share;
  i.walkY = (dy / l) * share;
}

/** Straight at it where the ground allows, or by whatever way there is. */
function toward(world, p, m, x, y, k) {
  const i = p.intent, d = Math.hypot(x - p.x, y - p.y);
  face(p, x, y);
  if (d < 14 && world.nav.straight([p.x, p.y], [x, y])) { m.path = null; return pace(i, x - p.x, y - p.y, k, p); }
  go(world, p, m, x, y, k.pace);
  face(p, p.x + i.walkX * 5 || x, p.y + i.walkY * 5 || y);
  if (i.walkX || i.walkY) pace(i, i.walkX, i.walkY, k, p);
  else if (!m.path) pace(i, x - p.x, y - p.y, k, p);
}

/** Whether one still has the wits and the rounds to shoot. */
export const shoots = (p) => !!KINDS[p.kind]?.armed && !!heldGun(p) && p.mind.kind === p.kind;

/** A noise of the living, or a loud one of anybody's, is gone after: the louder, the surer they are of where. */
export function roused(world, p, e, db) {
  const m = p.mind;
  if (m.after?.id != null && m.after.until > world.time + SEEKS - 2) return;
  const off = Math.min(12, apart(e, p) * 0.12);
  m.after = { id: null, x: e.x + world.rng.range(-off, off), y: e.y + world.rng.range(-off, off), until: world.time + SEEKS + Math.max(0, db - 90) };
}
