// What is left in the things that open. Others have been here before: much is
// empty, and what there is is what somebody would have kept there.

import { GUN_ITEMS } from '../data/guns.js';
import { def, ofKind } from '../data/catalogue.js';
import { put, room } from '../sim/items.js';

const food = ofKind('food'), med = ofKind('medical'), ammo = ofKind('ammo'), clothing = ofKind('clothing').filter((c) => c.slot !== 'band');
const named = (...ids) => ids.map((id) => def(id));
const KINDS = {
  fresh: named('provision.cola', 'provision.juice', 'provision.water', 'provision.peaches', 'provision.chocolate'),
  kept: food.filter((f) => !['provision.cola', 'provision.juice', 'provision.ration'].includes(f.id)),
  rations: named('provision.ration', 'provision.water'),
  home: med.filter((m) => ['med.bandage', 'med.gauze', 'med.antiseptic'].includes(m.id)), med: med.filter((m) => m.tier < 2), pills: named('med.antibiotics'),
  civil: ammo.filter((a) => a.tier < 1 && ['.22', '.38', '9x19', '.380', '.40', '.45', '12ga', '20ga'].includes(a.cartridge)), army: ammo.filter((a) => a.tier <= 2),
  clothes: clothing, work: clothing.filter((c) => c.tags.includes('work')), packs: ofKind('carry'), parts: ofKind('part').filter((p) => p.tier <= 2),
  grenades: ofKind('grenade'), tools: ofKind('melee').filter((m) => m.tier < 1), blades: named('melee.kitchen_knife', 'melee.kitchen_knife', 'melee.cleaver', 'melee.pan'), junk: [...ofKind('salvage'), ...ofKind('phone')],
  handguns: GUN_ITEMS.filter((g) => !g.long && g.tier < 1.6 && g.tags.some((t) => ['civ', 'old', 'police'].includes(t))),
  longs: GUN_ITEMS.filter((g) => g.long && g.tier < 1.2 && g.tags.some((t) => ['civ', 'old'].includes(t))), arms: GUN_ITEMS.filter((g) => g.long && g.tier < 2.6 && g.tags.includes('mil')),
};
/** By what it is: how likely it holds nothing, how many things at most, and of what kinds, how likely each. */
const HOLDS = {
  'container.fridge': [0.68, 2, [['fresh', 4], ['kept', 1]]],
  'container.cupboard': [0.66, 1, [['kept', 5], ['junk', 0.7], ['blades', 1.3]]],
  'container.shelf': [0.66, 2, [['kept', 4], ['fresh', 2], ['junk', 1], ['home', 0.6]]],
  'container.washstand': [0.6, 1, [['home', 5], ['pills', 0.7]]],
  'container.cabinet': [0.3, 3, [['med', 5], ['home', 3], ['pills', 1.4]]],
  'container.nightstand': [0.74, 1, [['junk', 1.6], ['civil', 1.4], ['home', 1], ['handguns', 0.6]]],
  'container.desk': [0.75, 1, [['junk', 4], ['kept', 1], ['civil', 0.5], ['handguns', 0.12]]],
  'container.bookshelf': [0.93, 1, [['junk', 1]]],
  'container.filing': [0.92, 1, [['junk', 3], ['civil', 0.3]]],
  'container.wardrobe': [0.3, 2, [['clothes', 6], ['packs', 1], ['longs', 0.15], ['civil', 0.4]]],
  'container.locker': [0.45, 2, [['work', 4], ['kept', 1], ['tools', 1], ['civil', 1], ['parts', 0.7], ['home', 0.8]]],
  'container.boot': [0.72, 2, [['tools', 2], ['junk', 1], ['fresh', 1], ['packs', 0.5], ['longs', 0.1]]],
  'container.crate': [0.62, 2, [['kept', 1.2], ['work', 1], ['tools', 1], ['civil', 0.8], ['parts', 0.5]]],
  'container.weapons_crate': [0.15, 3, [['army', 5], ['rations', 1.5], ['grenades', 0.8], ['parts', 1.2], ['arms', 0.8]]],
};
/** How many rounds lie together. */
const ROUNDS = [3, 14];

/** What each trader deals in, how likely each. */
const DEALS = {
  food: [['kept', 6], ['fresh', 3], ['rations', 1.5]],
  doctor: [['med', 6], ['home', 3], ['pills', 2]],
  arms: [['civil', 4], ['army', 3], ['handguns', 1.6], ['longs', 1], ['arms', 0.5], ['parts', 0.8], ['grenades', 0.6], ['tools', 0.5]],
};
/** How many things a trader has at most, and gets in a day. */
const WARES = 14, LOT = 3;

/** What nobody came for where it is bad, and how likely at the worst one of these lies in a thing that opens. */
const LEFT = [['army', 5], ['handguns', 1.6], ['med', 2.4], ['pills', 1], ['longs', 0.8], ['rations', 2], ['grenades', 0.7], ['arms', 0.5], ['parts', 1]], BEST = 0.15;

/** What lockers, fridges, drawers and the rest hold. Where the `risk` is high, fewer have been there before. */
export function stock(w, rng, risk = 0.5) {
  for (const s of w.stores) {
    const row = HOLDS[s.def];
    if (!row) continue;
    if (!rng.chance(row[0] * (1.2 - 0.4 * risk))) lay(w, rng, s, rng.int(1, row[1]), row[2]);
    if (rng.chance(BEST * risk ** 1.7)) lay(w, rng, s, 1, LEFT);
  }
}

/** Brings a trader's counter new goods, all there is room for at first and some each day; what nobody wants goes to make room. */
export function supply(w, rng, shop, first = false) {
  const has = w.items.inGrid(shop);
  for (const i of first ? [] : rng.shuffle(has).slice(0, Math.max(0, has.length + LOT - WARES))) {
    for (const q of w.items.ownedBy(i)) w.items.drop(q);
    w.items.drop(i);
  }
  lay(w, rng, shop, first ? WARES : LOT, DEALS[shop.trade]);
}

/** Puts `n` things of some kinds in a store, as far as there is room. */
function lay(w, rng, s, n, kinds) {
  for (let k = n; k > 0; k--) {
    const d = rng.pick(KINDS[rng.weighted(kinds)]), item = w.items.make(d.id, d.heap ? { n: rng.int(ROUNDS[0], Math.min(ROUNDS[1], d.heap)) } : {});
    if (d.uses > 1) item.uses = rng.int(1, d.uses);
    if (d.kind === 'gun') item.clean = rng.range(0.4, 0.9);
    const place = room(w.items, item, s);
    if (place) put(item, place);
    else w.items.drop(item);
    // No trader sells a gun with nothing to feed it.
    const feed = s.trade && d.family && ofKind('magazine').find((m) => m.family === d.family && m.cartridge === d.cartridge), mag = feed && w.items.make(feed.id);
    if (mag) put(mag, { at: 'mag', in: item });
  }
}
