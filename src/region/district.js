// One roster: the world's people when awake, their records and any arrivals when asleep.

import { hash, Rng } from '../core/rng.js';
import { streetsOf } from '../map/district.js';
import { addHostile } from '../map/ground.js';
import { stock } from '../map/stock.js';
import { STORES } from '../sim/body.js';
import { giveMind } from '../sim/bots.js';
import { pose } from '../sim/pose.js';
import { die } from '../sim/health.js';
import { dropAt, put } from '../sim/items.js';
import { idle } from '../sim/people.js';
import { pack, unpack } from '../sim/save.js';
import { muster } from '../sim/squads.js';
import { DT } from '../sim/world.js';
import { compress, restore } from './matter.js';
import { arrive, crossing, gate } from './road.js';

export const bands = { hostile: 'armband.red', others: 'armband.white', yellow: 'armband.yellow' };
export const able = (p) => p.state === 'up' && !p.surrendered;

/** The strongest band holds the district. A tie leaves it contested. */
export function holder(d) {
  const count = {};
  for (const p of d.people) if (able(p) && p.team in bands) count[p.team] = (count[p.team] ?? 0) + 1;
  let lead = null, most = 0;
  for (const team of Object.keys(count)) {
    if (count[team] < most) continue;
    lead = count[team] === most ? null : team;
    most = count[team];
  }
  return lead;
}

function build(d) {
  const { g, rng } = streetsOf(d.seed), w = g.world;
  // Each district issues numbers of its own, so kit can cross a border unchanged.
  const stores = [...w.items.list.values()];
  w.items.list.clear();
  w.items.next = 1 + d.n * 10000000;
  for (const i of stores) w.items.admit(i);
  stock(w, rng, g.holds);
  w.peace = ['player', 'others'];
  return w;
}

/** First sight of a resident. Neither their post nor their kit depends on the visitor. */
function resident(w, p, at) {
  const rng = new Rng(hash(w.seed, p.id)), r = rng.pick(w.rooms), post = at ?? rng.pick(r.open);
  const o = addHostile(w, rng, { ...post, team: p.team, band: bands[p.team], room: at ? -1 : r.n, kind: rng.pick(['rifleman', 'militia', 'guard']), beat: [post, rng.pick(r.open)].map((q) => [q.x, q.y]) });
  o.id = p.id;
  if (p.wounds) for (const k of ['hp', ...STORES, 'wounds', 'state']) o[k] = p[k];
  return o;
}

/** Newly arrived or never seen. Those already on the ground keep their squads. */
export function join(d, w, party) {
  const squads = new Map();
  for (const p of party) {
    const road = d.roads?.find((r) => r.to === p.from), at = road && crossing(w, road);
    const o = p.kit ? arrive(w, p, at) : resident(w, p, at);
    if (o === p) calm(w, o);
    if (p.state === 'dead') bury(w, o, p.diedAt);
    else {
      const key = `${o.team}:${o.room}`;
      if (!squads.has(key)) squads.set(key, []);
      squads.get(key).push(o);
    }
  }
  for (const squad of squads.values()) {
    for (let k = 0; k < squad.length; k += 4) muster(w, squad.slice(k, k + 4), { walks: true });
  }
}

/** The clock knows the loss. The ground knows where the body and gun fall. */
export function bury(w, p, at = p.diedAt) {
  p.state = 'down';
  die(w, p);
  if (at !== undefined) p.diedAt = at;
}

/** The dead are carried away. Only the outer items move, not the contents. */
export function clearBodies(d, before) {
  const taken = d.people.filter((p) => p.state === 'dead' && p.diedAt <= before);
  if (!taken.length) return taken;
  const gone = new Map(taken.map((p) => [p.id, p])), kept = d.kept;
  d.people = d.people.filter((p) => !gone.has(p.id));
  if (kept) {
    kept.people = kept.people.filter((p) => !gone.has(p.id));
    if (gone.has(kept.playerId)) kept.playerId = null;
    for (const q of kept.squads ?? []) q.of = q.of.filter((id) => !gone.has(id));
    for (const i of kept.items.list.values()) {
      const p = gone.get(i.place?.by);
      if (p) i.place = { at: 'floor', x: p.x, y: p.y, a: p.face };
    }
  }
  // A traveller may have fallen here before the first visit, so the gate
  // where the kit lies has no coordinates yet.
  for (const p of taken) if (p.kit) {
    for (const i of p.kit) if (i.place?.in === p) put(i, null);
    (d.left ??= []).push({ from: p.from, kit: p.kit });
  }
  return taken;
}

export function sleep(d, w) {
  d.kept = compress(pack(w));
  d.people = [...d.kept.people];
}

/** The post and old grudges remain, not the orders or the unfinished action. */
function calm(w, p) {
  if (p.state === 'dead') return;
  Object.assign(p, { task: null, vault: null, lean: 0, stance: 'stand', crouch: p.state === 'down' ? 1.6 : 0,
    vx: 0, vy: 0, speed: 0, kick: 0, melee: 0, stagger: 0, toppled: 0, flinch: 0, suppressed: 0, deaf: 0, pulled: false });
  if (p.mind) {
    const old = p.mind;
    giveMind(w, p, old.kind, old);
    p.mind.grudges = old.grudges;
  }
  pose(w, p);
}

export function elapse(w, seconds) {
  const gap = seconds - w.time;
  w.steps = Math.round(seconds / DT);
  w.time = w.steps * DT;
  if (gap > 0) {
    w.smokes = w.smokes.filter((s) => seconds - s.born < s.life);
    for (const p of w.people) p.intent = idle();
  }
  if (gap >= 120) {
    for (const p of w.people) calm(w, p);
    for (const q of w.squads) Object.assign(q, { news: null, plan: 'calm', calling: null, called: false });
  }
  for (const p of w.people) if (p.state === 'dead' && !p.ragdoll) bury(w, p);
}

export function wake(d, seconds) {
  const w = d.kept ? unpack(restore(d.kept)) : build(d);
  elapse(w, seconds);
  join(d, w, d.people.filter((p) => !w.person(p.id)));
  for (const { from, kit } of d.left ?? []) {
    const { x, y } = gate(w, d.roads.find((r) => r.to === from));
    for (const i of kit) {
      w.items.list.set(i.id, i);
      if (!i.place) dropAt(w, i, x, y);
    }
  }
  delete d.left;
  delete d.kept;
  d.people = w.people;
  w.holder = holder(d);
  return w;
}
