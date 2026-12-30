// What is found in the things that open.

import { ofKind } from '../data/catalogue.js';
import { GUN_ITEMS } from '../data/guns.js';
import { put, room } from '../sim/items.js';
import { byTier, fullFeed, makeGun } from '../sim/loadout.js';

/** How good what the armoury keeps is, against the 0 to 4 of all there is. */
const BEST = 3.6;

/** A gun as good as any here with three feeds or as many rounds, and something to throw or to wear under it. */
function armoury(w, rng) {
  const d = byTier(rng, GUN_ITEMS.filter((g) => ['carbine', 'rifle', 'battle', 'dmr', 'lmg'].includes(g.cls) && g.tags.includes('mil')), BEST), { gun, ammo, feed } = makeGun(w, rng, d, BEST);
  const feeds = feed ? Array.from({ length: 3 }, () => fullFeed(w, feed, ammo)) : [w.items.make(ammo.id, { n: ammo.heap })];
  const more = rng.chance(0.5) ? ofKind('grenade').filter((g) => g.blast) : ofKind('armour').filter((a) => a.slot === 'plate');
  return [gun, ...feeds, ...Array.from({ length: 2 }, () => w.items.make(byTier(rng, more, BEST).id))];
}

/** Enough to be made whole again. */
const aid = (w) => ['med.trauma_kit', 'med.medkit', 'med.tourniquet', 'med.hemostatic'].map((id) => w.items.make(id));

/** What lockers, crates, wardrobes and cabinets hold, those of the key buildings first. */
export function stock(w, rng, holds = []) {
  const within = (s, r) => s.place.x > r.x0 && s.place.x < r.x1 && s.place.y > r.y0 && s.place.y < r.y1;
  const store = (s, item) => {
    const place = room(w.items, item, s);
    if (place) put(item, place);
    else w.items.drop(item);
  };
  const pickOf = (list) => rng.pick(list);
  const clothing = ofKind('clothing').filter((c) => c.slot !== 'band'), packs = ofKind('carry');
  const parts = ofKind('part').filter((p) => p.tier <= 2), ammo = ofKind('ammo').filter((a) => a.tier <= 2);
  const inside = {
    'container.cabinet': () => pickOf(ofKind('medical').filter((m) => m.treats !== 'kit')), 'container.wardrobe': () => (rng.chance(0.3) ? pickOf(packs) : pickOf(clothing)),
    'container.locker': () => (rng.chance(0.4) ? pickOf(parts) : rng.chance(0.4) ? pickOf(ammo) : pickOf(clothing.filter((c) => c.tags.includes('work')))),
    'container.crate': () => (rng.chance(0.5) ? pickOf(ammo) : rng.chance(0.4) ? pickOf(parts) : pickOf(packs)),
    'container.weapons_crate': () => (rng.chance(0.6) ? pickOf(ammo) : pickOf(ofKind('grenade'))),
  };
  for (const s of w.stores) {
    const role = holds.find((r) => within(s, r))?.hold.role;
    if (role === 'arms' && s.def === 'container.weapons_crate') { for (const i of armoury(w, rng)) store(s, i); continue; }
    if (role === 'aid' && s.def === 'container.cabinet') { for (const i of aid(w)) store(s, i); continue; }
    const make = inside[s.def];
    for (let k = rng.int(1, 2); make && k > 0; k--) {
      const what = make();
      store(s, w.items.make(what.id, what.heap ? { n: rng.int(8, Math.min(30, what.heap)) } : {}));
    }
  }
}
