// One roster: the world's people when awake, their records and any arrivals when asleep.

import { hash, Rng } from '../core/rng.js';
import { streetsOf } from '../map/district.js';
import { addHostile } from '../map/ground.js';
import { stock } from '../map/stock.js';
import { die } from '../sim/health.js';
import { idle } from '../sim/people.js';
import { pack, unpack } from '../sim/save.js';
import { muster } from '../sim/squads.js';
import { DT } from '../sim/world.js';

export const bands = { hostile: 'armband.red', others: 'armband.white', yellow: 'armband.yellow' };
export const able = (p) => p.state === 'up' && !p.surrendered && !p.lost;

/** The strongest band holds the district. A tie leaves it contested. */
export function holder(d) {
  const count = (team) => d.people.filter((p) => p.team === team && able(p)).length;
  const [first, second] = Object.keys(bands).sort((a, b) => count(b) - count(a));
  return count(first) > count(second) ? first : null;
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
function resident(w, p) {
  const rng = new Rng(hash(w.seed, p.id)), r = rng.pick(w.rooms), at = rng.pick(r.open);
  const o = addHostile(w, rng, { ...at, team: p.team, band: bands[p.team], room: r.n, kind: rng.pick(['rifleman', 'militia', 'guard']), beat: [at, rng.pick(r.open)].map((q) => [q.x, q.y]) });
  o.id = p.id;
  muster(w, [o]);
  return o;
}

export function sleep(d, w) {
  d.kept = pack(w);
  d.people = d.kept.people;
}

export function wake(d, seconds) {
  const w = d.kept ? unpack(d.kept) : build(d);
  const gap = seconds - w.time;
  w.steps = Math.round(seconds / DT);
  w.time = w.steps * DT;
  if (gap > 0) {
    w.smokes = w.smokes.filter((s) => seconds - s.born < s.life);
    for (const p of w.people) p.intent = idle();
  }
  for (const p of d.people) {
    const o = w.person(p.id) ?? resident(w, p);
    if (p.lost) die(w, o);
  }
  delete d.kept;
  d.people = w.people;
  return w;
}
