// Draws a person's kit: a gun its feeds and rounds fit, clothes, armour, what
// is carried. Everything goes on them by the same moves the player makes.

import { GUN_ITEMS } from '../data/guns.js';
import { def, ofKind } from '../data/catalogue.js';
import { HAIR, KITS, SKINS } from '../data/kits.js';
import { clamp } from '../core/math.js';
import { addRound, chamberless, combine, count, hold, refresh, room, stow, wear } from './items.js';
import { chamber } from './weapon.js';

/** Items near a tier are likelier than those far under it; none is over it. */
export function byTier(rng, list, tier) {
  const open = list.filter((d) => d.tier <= tier + 0.05);
  const from = open.length > 0 ? open : [...list].sort((a, b) => a.tier - b.tier).slice(0, 1);
  return from.length === 0 ? null : rng.weighted(from.map((d) => [d, 1 / (0.35 + Math.abs(tier - d.tier))]));
}

/** A round for a gun or feed: mostly plain, now and then something better. */
export function roundFor(rng, cartridge, tier) {
  const all = ofKind('ammo').filter((a) => a.cartridge === cartridge);
  return byTier(rng, all, rng.chance(0.3) ? tier : Math.min(tier, 0.8));
}

export function fullFeed(world, d, ammo) {
  const mag = world.items.make(d.id);
  addRound(mag, ammo.id, d.rounds);
  return mag;
}

/** Makes a gun, fed and ready; returns { gun, ammo, feed }. */
export function makeGun(world, rng, d, tier) {
  const gun = world.items.make(d.id);
  const ammo = roundFor(rng, d.cartridge, tier);
  let feed = null;
  if (d.family) {
    feed = byTier(rng, ofKind('magazine').filter((m) => m.family === d.family && m.cartridge === d.cartridge), tier);
    const mag = fullFeed(world, feed, ammo);
    gun.mag = mag.id;
    mag.place = { at: 'mag', in: gun.id };
  } else addRound(gun, ammo.id, d.holds);
  if (!chamberless(d.action)) {
    chamber(world, gun);
    const seated = d.family ? world.items.get(gun.mag) : gun;
    addRound(seated, ammo.id, 1);
  }
  gun.clean = rng.range(clamp(0.55 + tier * 0.12, 0.5, 0.95), 1);
  const share = clamp(0.06 + tier * 0.11, 0, 0.5);
  for (const [socket, fits] of Object.entries(d.sockets)) {
    if (!rng.chance(share)) continue;
    const part = byTier(rng, ofKind('part').filter((p) => p.fits === fits && p.tier <= tier + 0.1), tier);
    if (!part || part.tier > tier + 0.1) continue;
    const i = world.items.make(part.id);
    gun.parts[socket] = i.id;
    i.place = { at: 'part', in: gun.id, socket };
  }
  return { gun, ammo, feed };
}

const tagged = (list, tags) => {
  if (!tags) return list;
  const some = list.filter((d) => d.tags.some((t) => tags.includes(t)));
  return some.length > 0 ? some : list;
};

/** Gives a person everything a kit draws. */
export function issue(world, p, name, { rng, boost = 0, band = null }) {
  const kit = KITS[name];
  const tier = Math.max(0, rng.range(...kit.tier) + boost);
  p.look = { skin: rng.pick(SKINS), hair: rng.pick(HAIR), style: rng.int(0, 4), ...p.look };
  const put = (d, more) => {
    const i = world.items.make(d.id, more);
    return wear(world, p, i).ok ? i : (world.items.drop(i), null);
  };
  const clothes = (slot, tags = kit.clothes) => tagged(ofKind('clothing').filter((c) => c.slot === slot), tags);
  const camo = rng.chance(0.6);
  let top = null;
  for (const slot of ['under', 'top', 'legs', 'feet']) {
    let list = clothes(slot);
    // Shirt and trousers of one pattern, when there is one.
    if (slot === 'legs' && top && top.look === 'camo') {
      const cloth = top.id.split('_').pop();
      const same = list.filter((c) => c.id.endsWith(cloth));
      if (same.length > 0) list = same;
    } else if (slot === 'top' && camo && kit.clothes.includes('mil')) list = list.filter((c) => c.look === 'camo').concat(list);
    const c = rng.pick(list);
    if (slot === 'top') top = c;
    put(c);
  }
  if (rng.chance(0.45) && !kit.clothes.includes('office')) put(rng.pick(clothes('coat')));
  if (rng.chance(0.5)) put(rng.pick(clothes('hands')));
  const w = kit.wears;
  const armour = (slot) => byTier(rng, ofKind('armour').filter((a) => a.slot === slot && tagged([a], kit.clothes).length > 0), tier);
  if (rng.chance(w.head ?? 0)) put(armour('head'));
  else if (rng.chance(w.hat ?? 0)) put(rng.pick(clothes('hat')));
  if (rng.chance(w.face ?? 0)) put(armour('face'));
  if (rng.chance(w.vest ?? 0) && !(w.carrier === 1)) put(armour('vest'));
  if (rng.chance(w.carrier ?? 0)) {
    const c = put(armour('carrier'));
    const plate = c && byTier(rng, ofKind('armour').filter((a) => a.slot === 'plate'), tier);
    if (c && plate) {
      combine(world, p, world.items.make(plate.id, { place: { at: 'floor', x: p.x, y: p.y } }), c);
      if (rng.chance(0.75)) combine(world, p, world.items.make(plate.id, { place: { at: 'floor', x: p.x, y: p.y } }), c);
    }
  }
  const carry = (slot) => byTier(rng, tagged(ofKind('carry').filter((a) => a.slot === slot), [...kit.clothes, 'mil']), tier);
  if (rng.chance(w.rig ?? 0)) put(carry('rig'));
  if (rng.chance(w.pack ?? 0)) put(carry('pack'));
  if (band && rng.chance(w.band ?? 0)) put(def(band));

  let first = null;
  for (const g of kit.guns) {
    if (g.chance !== undefined && !rng.chance(g.chance)) continue;
    const cls = rng.weighted(g.of);
    const d = byTier(rng, tagged(GUN_ITEMS.filter((x) => x.cls === cls), g.tags), tier);
    const { gun, ammo, feed } = makeGun(world, rng, d, tier);
    if (!first) {
      hold(world, p, gun);
      first = gun;
      p.lastGun = gun.id;
    } else {
      const n = d.long ? 0 : 2;
      p.slots[n] = gun.id;
      gun.place = { at: 'sling', by: p.id, n };
    }
    const spare = rng.int(...(kit.feeds ?? [1, 3]));
    if (feed) for (let k = 0; k < spare; k++) give(world, p, fullFeed(world, feed, ammo));
    else {
      let n = spare * d.holds;
      while (n > 0) {
        const pile = world.items.make(ammo.id, { n: Math.min(n, ammo.heap) });
        n -= pile.n;
        give(world, p, pile);
      }
    }
  }
  const meds = ofKind('medical').filter((m) => m.treats !== 'kit' || tier > 0.9);
  for (let k = rng.int(...kit.medical); k > 0; k--) give(world, p, world.items.make((k === 1 ? def('med.bandage') : byTier(rng, meds, tier)).id));
  for (let k = rng.int(...kit.grenades); k > 0; k--) give(world, p, world.items.make(byTier(rng, ofKind('grenade'), tier).id));
  bindQuick(world, p);
  refresh(world, p);
  return tier;
}

/** Puts a thing on a person, or gives it up if there is no room. */
function give(world, p, item) {
  if (stow(world, p, item)) return true;
  if (item.rounds) item.rounds = [];
  world.items.drop(item);
  return false;
}

/** Binds keys 4 to 0 to what is carried: dressings first, then what is thrown. */
export function bindQuick(world, p) {
  const have = [...new Set(world.items.ownedBy(p).map((i) => i.def))].map(def);
  const order = { dress: 0, kit: 1, tourniquet: 2 };
  const want = [
    ...have.filter((d) => d.kind === 'medical').sort((a, b) => order[a.treats] - order[b.treats]),
    ...have.filter((d) => d.kind === 'grenade'), ...have.filter((d) => d.kind === 'food'),
  ].map((d) => d.id);
  const kept = p.quick.map((id) => (want.includes(id) ? id : null));
  for (const id of want) if (!kept.includes(id)) {
    const n = kept.indexOf(null);
    if (n >= 0) kept[n] = id;
  }
  p.quick = kept;
}

export { count, room };
