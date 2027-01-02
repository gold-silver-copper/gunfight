// Every item definition by id, checked once as the game loads.

import { hash } from '../core/rng.js';
import { AMMO_ITEMS, CARTRIDGES, GUN_ITEMS, LOADS, MAGAZINE_ITEMS } from './guns.js';
import { ARMOUR, GEAR_ITEMS } from './gear.js';

export const ITEMS = new Map();

/** Says what is wrong with a set of definitions, one line each. */
export function faults(list) {
  const out = [];
  const seen = new Set();
  const families = new Set(list.filter((d) => d.kind === 'magazine').map((d) => `${d.family}/${d.cartridge}`));
  const ammo = new Set(list.filter((d) => d.kind === 'ammo').map((d) => d.cartridge));
  for (const d of list) {
    const bad = (why) => out.push(`${d.id}: ${why}`);
    if (!d.id || seen.has(d.id)) bad('id missing or used twice');
    seen.add(d.id);
    if (!d.name) bad('no name');
    if (!(d.kg > 0)) bad(`mass ${d.kg}`);
    if (!d.cells || !(d.cells[0] > 0 && d.cells[1] > 0)) bad('no footprint');
    if (d.cartridge && !CARTRIDGES[d.cartridge]) bad(`unknown cartridge ${d.cartridge}`);
    if (d.armour && !ARMOUR[d.armour]) bad(`unknown armour ${d.armour}`);
    if (d.kind === 'ammo' && !LOADS[d.load]) bad(`unknown load ${d.load}`);
    if (d.kind === 'gun') {
      if (d.family && !families.has(`${d.family}/${d.cartridge}`)) bad('nothing feeds it');
      if (!d.family && !(d.holds > 0)) bad('holds no rounds');
      if (!ammo.has(d.cartridge)) bad('nothing to fire');
      if (!(d.every > 0 && d.moa > 0 && d.length > 0)) bad('figures missing');
    }
    for (const g of d.grids ?? []) if (!(g[0] > 0 && g[1] > 0)) bad('empty grid');
  }
  return out;
}

const all = [...GUN_ITEMS, ...MAGAZINE_ITEMS, ...AMMO_ITEMS, ...GEAR_ITEMS];
const wrong = faults(all);
if (wrong.length > 0) throw new Error(`item data:\n${wrong.join('\n')}`);
for (const d of all) ITEMS.set(d.id, d);

export function def(id) {
  const d = ITEMS.get(id);
  if (!d) throw new Error(`no item called ${id}`);
  return d;
}

/** What an item is: its row in the catalogue. */
export const spec = (item) => ITEMS.get(item.def);

export const ofKind = (kind) => all.filter((d) => d.kind === kind);

/** Changes whenever an item is added, dropped or changed: what was kept with others is not opened. */
export const CONTENT = hash(...[...ITEMS.values()].map((d) => JSON.stringify(d)));
