// The ground of each stop, with everyone and everything on it.

import { apart } from '../core/math.js';
import { Rng, hash } from '../core/rng.js';
import { townOf } from '../map/district.js';
import { addHostile, garrison, makeGround, skyFor } from '../map/ground.js';
import { harmOf, ruin } from '../map/ruin.js';
import { stock, supply } from '../map/stock.js';
import { put } from '../sim/items.js';
import { MAT } from '../sim/materials.js';
import { addUndead } from '../sim/undead.js';

/** How far from where one comes in nobody is (m), and how near each other the dead stand. */
const CLEAR = 16, CLOSE = 1.3;
/** How much room a counter needs about it (m), and how far behind its middle whoever keeps it stands. */
const ROOM = [1.4, 1.2], BEHIND = 0.75;

/** Standing places that cannot be seen from a point, nor are within `far` metres of it, in no order. */
export function hiddenFrom(g, rng, from, far) {
  return rng.shuffle(g.rooms.flatMap((r) => r.open)).filter((q) => apart(q, from) > far && !g.world.clearLine(from.x, from.y, 1.6, q.x, q.y, 1.5)).map(({ x, y }) => ({ x, y }));
}

/** { world, rooms, start, exit, case? } of a stop. */
export function groundOf(stop) {
  const { seed, size, names } = stop, rng = new Rng(hash(seed, 'people')), g = size ? townOf({ seed, size }) : makeGround({ seed, names }), { world: w } = g;
  if (stop.ruin) {
    ruin(w, seed, stop.ruin);
    w.ready();
  }
  stock(w, rng, 0.3 + stop.day * 0.06);
  if (stop.camp) ['doctor', 'arms'].forEach((trade) => counter(g, rng, trade));
  else {
    const counts = g.rooms.map(() => 0);
    for (let k = 0; k < stop.living; k++) counts[(k * 7 + 1) % counts.length]++;
    garrison(g, { rng, counts, minimum: CLEAR, boost: stop.boost });
    // In ruins the dead are where it went worst.
    const harm = stop.ruin ? harmOf(seed) : () => 0, here = [];
    for (const q of hiddenFrom(g, rng, g.start, CLEAR).sort((a, b) => (harm(b) > 0.5) - (harm(a) > 0.5))) {
      if (here.length >= (stop.asks === 'hold' ? 0 : stop.dead)) break;
      if (here.every((p) => apart(p, q) > CLOSE)) here.push(addUndead(w, { ...q, id: w.nextId++, seed }));
    }
    if (stop.asks === 'take') {
      const spots = g.rooms.flatMap((r) => r.open), inside = spots.filter((q) => q.inside), far = (q) => apart(q, g.start) - 0.4 * apart(q, g.exit), at = (inside.length > 0 ? inside : spots).reduce((a, b) => (far(b) > far(a) ? b : a));
      g.case = w.items.make('goal.case');
      put(g.case, { at: 'floor', x: at.x, y: at.y, a: rng.range(0, 6) });
    }
  }
  w.sky = skyFor(seed, stop.sky);
  if (w.sky.daylight < 0.2) for (const p of w.people) p.torch = !p.undead;
  return g;
}

/** Sets a trader up behind a counter, inside if there is room. */
function counter({ world: w, rooms, start }, rng, trade) {
  const spots = rng.shuffle(rooms.flatMap((r) => r.open)).sort((a, b) => b.inside - a.inside);
  const clear = ({ x, y }) => {
    for (let b = -ROOM[1]; b <= ROOM[1]; b += 0.12) for (let a = -ROOM[0]; a <= ROOM[0]; a += 0.12) if (w.nav.fineAt(x + a, y + b) !== 0) return false;
    return apart({ x, y }, start) > 5 && w.doors.every((d) => apart(d, { x, y }) > 2.2) && w.stores.every((s) => !s.trade || apart(s.place, { x, y }) > 3.5);
  };
  const { x, y } = spots.find(clear) ?? spots[0];
  w.vox.box(x - 0.9, y - 0.25, 0, x + 0.9, y + 0.25, 0.9, MAT.wood);
  w.ready();
  const keeper = addHostile(w, rng, { x, y: y + BEHIND, kind: 'guard', posture: 'guard', team: 'others', band: 'armband.white' });
  keeper.home = 'camp';
  const shop = w.items.make('container.counter', { trade, keeper: keeper.id, owes: null, owed: 0 });
  put(shop, { at: 'fixture', x, y });
  w.stores.push(shop);
  supply(w, rng, shop);
}
