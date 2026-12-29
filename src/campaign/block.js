// A building gone through a storey at a time: a corridor with a stairwell at
// each end and rooms off both sides. The stairs alternate ends, so every
// storey is crossed going in and crossed again coming out.

import { World } from '../sim/world.js';
import { Lay } from '../map/lay.js';
import { THEMES } from '../data/themes.js';
import { furnish, scatter } from '../map/sites.js';
import { BUILDINGS } from './scenarios.js';

const HALF_CORRIDOR = 1.3, STAIR = 4;
const FITS = {
  flats: { theme: 'home', rooms: ['living', 'bedroom', 'kitchen', 'bath'], floor: ['parquet', 'carpet'], dragged: ['armchair', 'coffee_table', 'crate', 'nightstand'] },
  offices: { theme: 'office', rooms: ['office', 'meeting', 'office'], floor: ['carpet', 'linoleum'], dragged: ['desk', 'filing', 'copier', 'chair'] },
  wards: { theme: 'ward', rooms: ['office', 'meeting'], floor: ['tile', 'linoleum'], dragged: ['single_bed', 'lockers', 'chair'] },
  stores: { theme: 'cells', rooms: ['store'], floor: ['concrete'], dragged: ['crate', 'pallet', 'drum'] },
};
const STORES = { store: [['crate', 1, 3, 1], ['pallet', 1, 2, 1], ['barrel', 0, 2, 1], ['lockers', 0, 1, 1]] };

/** A builder for `makeGround`: storey `floor` of a day's building. */
export function storey(day, floor) {
  const b = BUILDINGS[day.building];
  const last = floor === day.floors - 1;
  const fit = FITS[b.fit[last ? 1 : 0]];
  return (rng, { seed, quarter, mirrored }) => {
    const theme = THEMES[fit.theme];
    const w = b.half * 2 + 4, h = b.north + b.south + 4;
    const L = new Lay(w, h, quarter, mirrored);
    const world = new World({ w: L.size[0], h: L.size[1], seed });
    L.world = world;
    const x0 = 2, x1 = w - 2, y0 = 2, y1 = h - 2, mid = y0 + b.south;
    L.surface(0, 0, w, h, 'concrete', 1);
    L.surface(x0, y0, x1, y1, rng.pick(fit.floor), 1);
    // The shell, thick, with the ground filled in solid beyond it.
    L.box(0, 0, 0, w, y0, 2.9, 'brick'); L.box(0, y1, 0, w, h, 2.9, 'brick');
    L.box(0, 0, 0, x0, h, 2.9, 'brick'); L.box(x1, 0, 0, w, h, 2.9, 'brick');
    // Flights: up at the end this storey is entered by, on at the other.
    const flip = floor % 2 === 1;
    const ends = [stairs(L, x0, mid, 1), stairs(L, x1, mid, -1)];
    const [inEnd, onEnd] = flip ? [ends[1], ends[0]] : ends;
    const inner = fit.theme === 'home' ? ['drywall', 0.03] : fit.theme === 'cells' ? ['block', 0.1] : fit.theme === 'ward' ? ['block', 0.1] : ['drywall', 0.03];
    const bays = Math.max(2, b.bays - (fit.theme === 'ward' ? 1 : 0));
    const zones = L.zones;
    zones.push({ name: 'corridor', r: [x0 + STAIR, mid - HALF_CORRIDOR, x1 - STAIR, mid + HALF_CORRIDOR], inside: true });
    for (const side of [0, 1]) {
      const a = side ? mid + HALF_CORRIDOR : y0, c = side ? y1 : mid - HALF_CORRIDOR, edge = side ? a : c;
      const from = x0 + STAIR, wide = (x1 - x0 - STAIR * 2) / bays;
      // Beside the stairwells the building is solid but for a cupboard.
      L.box(x0, a, 0, from, c, 2.9, 'brick');
      L.box(x1 - STAIR, a, 0, x1, c, 2.9, 'brick');
      const deep = c - a >= 8;
      for (let k = 0; k < bays; k++) {
        const p = from + wide * k, q = p + wide;
        const at = rng.range(1.2, wide - 1.2);
        const openings = [{ at, wide: 1, kind: 'door', leaf: leaf(rng, floor) }];
        if (fit.theme !== 'home' && fit.theme !== 'cells' && wide > 5) {
          const g = at > wide / 2 ? at / 2 - 0.3 : (at + wide) / 2 + 0.3;
          openings.push({ at: g, wide: 1.8, kind: 'window', sill: 1.05 });
        }
        L.wall(p, edge, q, edge, inner[1], inner[0], { openings });
        if (k < bays - 1) L.wall(q, a, q, c, inner[1], inner[0], { openings: rng.chance(0.45) ? [{ at: rng.range(1.2, c - a - 1.2), wide: 1, kind: 'door', leaf: leaf(rng, floor) }] : [] });
        const name = rng.pick(fit.rooms);
        if (deep) {
          const cut = side ? a + (c - a) * 0.55 : a + (c - a) * 0.45;
          L.wall(p, cut, q, cut, inner[1], inner[0], { openings: [{ at: rng.range(1.1, wide - 1.1), wide: 1, kind: 'door', leaf: leaf(rng, floor) }] });
          zones.push({ name, r: [p, a, q, cut], inside: true }, { name: rng.pick(fit.rooms), r: [p, cut, q, c], inside: true });
        } else zones.push({ name, r: [p, a, q, c], inside: true });
      }
    }
    for (const z of zones) {
      if (z.name === 'corridor') continue;
      furnish(L, rng, z, z.name === 'store' ? STORES.store : theme.furniture[z.name]);
      L.lamp((z.r[0] + z.r[2]) / 2, (z.r[1] + z.r[3]) / 2, { kind: last ? 'cool' : 'warm', on: rng.chance(last ? 0.95 : 0.7) });
    }
    for (let x = x0 + STAIR + 2; x < x1 - STAIR; x += 6) L.lamp(x, mid, { kind: last ? 'cool' : 'warm', on: rng.chance(0.75) });
    // What was dragged into the corridor is cover for whoever gets there first.
    for (let k = 0; k < rng.int(3, 5); k++) scatter(L, rng, [x0 + STAIR + 2, mid - HALF_CORRIDOR + 0.1, x1 - STAIR - 2, mid + HALF_CORRIDOR - 0.1], rng.pick(fit.dragged), 1, 0.12);
    const sites = [{ name: fit.theme, x: x0 + STAIR, y: y0, w: x1 - x0 - STAIR * 2, h: y1 - y0, zones: zones.slice() }];
    return { world, L, start: inEnd, exit: last ? inEnd : onEnd, back: inEnd, on: last ? null : onEnd, sites, plan: { w, h, sites }, last };
  };
}

function stairs(L, x, mid, way) {
  // Steps drawn as thin treads; the flight itself is walked by F.
  for (let k = 0; k < 6; k++) L.box(x + way * (0.1 + k * 0.28), mid - HALF_CORRIDOR + 0.05, 0, x + way * (0.32 + k * 0.28), mid + HALF_CORRIDOR - 0.05, Math.max(0.03, 0.28 - k * 0.05), 'concrete');
  L.lamp(x + way * 2.2, mid, { kind: 'cool' });
  return { x: x + way * 2.4, y: mid };
}

const leaf = (rng, floor) => (rng.chance(0.2 + 0.2 * floor) ? 'none' : rng.chance(0.25) ? 'broken' : 'hinged');
