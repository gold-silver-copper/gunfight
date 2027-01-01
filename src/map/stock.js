// What is found in the things that open.

import { ofKind } from '../data/catalogue.js';
import { put, room } from '../sim/items.js';

/** What lockers, crates, wardrobes and cabinets hold. */
export function stock(w, rng) {
  const store = (s, item) => {
    const place = room(w.items, item, s);
    if (place) put(item, place);
    else w.items.drop(item);
  };
  const pickOf = (list) => rng.pick(list);
  const clothing = ofKind('clothing').filter((c) => c.slot !== 'band'), packs = ofKind('carry');
  const parts = ofKind('part').filter((p) => p.tier <= 2), ammo = ofKind('ammo').filter((a) => a.tier <= 2);
  const food = ofKind('food'), eats = (make) => () => (rng.chance(0.4) ? pickOf(food) : make());
  const inside = {
    'container.cabinet': () => pickOf(ofKind('medical').filter((m) => m.treats !== 'kit')), 'container.wardrobe': eats(() => (rng.chance(0.3) ? pickOf(packs) : pickOf(clothing))),
    'container.locker': () => (rng.chance(0.4) ? pickOf(parts) : rng.chance(0.4) ? pickOf(ammo) : pickOf(clothing.filter((c) => c.tags.includes('work')))),
    'container.crate': eats(() => (rng.chance(0.5) ? pickOf(ammo) : rng.chance(0.4) ? pickOf(parts) : pickOf(packs))),
    'container.weapons_crate': () => (rng.chance(0.6) ? pickOf(ammo) : pickOf(ofKind('grenade'))),
  };
  for (const s of w.stores) {
    const make = inside[s.def];
    for (let k = rng.int(1, 2); make && k > 0; k--) {
      const what = make();
      store(s, w.items.make(what.id, what.heap ? { n: rng.int(8, Math.min(30, what.heap)) } : {}));
    }
  }
}
