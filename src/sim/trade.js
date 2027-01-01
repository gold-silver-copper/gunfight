// Barter. What a trader has lies on a counter, which is a store like any other.
// What is put on it is owed for, and what is taken off is paid out of that:
// there is no money. This is the one way anything crosses a counter.

import { apart } from '../core/math.js';
import { ARMOUR } from '../data/gear.js';
import { ITEMS, spec } from '../data/catalogue.js';
import { resent } from './bots.js';
import { move, outermost, refuse } from './items.js';
import { shows } from './sight.js';

/** Who trades: what they are called, and what share of its worth they give for each kind of thing. */
export const TRADES = {
  food: { title: 'Food seller', gives: { food: 0.7, medical: 0.6, ammo: 0.45, melee: 0.5, carry: 0.5, clothing: 0.5, salvage: 0.6, phone: 0.6 }, other: 0.3 },
  doctor: { title: 'Doctor', gives: { medical: 0.8, food: 0.6, clothing: 0.4, salvage: 0.5, phone: 0.5, ammo: 0.35 }, other: 0.25 },
  arms: { title: 'Arms dealer', gives: { gun: 0.6, ammo: 0.7, magazine: 0.6, part: 0.6, grenade: 0.7, armour: 0.6, melee: 0.4, medical: 0.5, food: 0.5 }, other: 0.2 },
};
/** What they ask for a thing, as a share of its worth. */
const ASKS = 1.5;
/** From how near its counter one still minds it (m). */
const MINDS = 3.5;
/** How long one who has been told that it is theft may go on with it (s). */
const SURE = 6;

/** What one of a kind is worth, whole and clean. A day's food is about thirty. */
const WORTH = {
  food: (d) => 4 + 30 * d.eat + 14 * Math.max(0, d.drink),
  medical: (d) => (8 + 12 * d.tier) * ({ rot: 2, kit: 2 }[d.treats] ?? 1),
  ammo: (d) => 0.7 * (1 + d.tier),
  magazine: (d) => 5 + 4 * d.tier,
  gun: (d) => 25 + 45 * d.tier + (d.long ? 15 : 0),
  armour: (d) => (d.armour ? 15 + 30 * d.tier : 10),
  grenade: (d) => 30 + 10 * d.tier,
  part: (d) => 12 + 14 * d.tier,
  melee: (d) => 4 + d.blow / 4 + 8 * d.tier,
  carry: (d) => 6 + 14 * d.tier,
  phone: () => 6,
};

/** What a thing is worth by itself, and with each thing in it, by what `share` gives for its kind. */
function worth(items, item, share) {
  const d = spec(item);
  let n = (WORTH[d.kind]?.(d) ?? 3) * item.n;
  if (d.uses) n *= item.uses / d.uses;
  if (d.kind === 'gun') n *= 0.4 + 0.6 * item.clean;
  if (d.armour) n *= Math.max(0.15, 1 - item.wear / ARMOUR[d.armour].hits);
  n *= share(d.kind);
  for (const [ammo, k] of [...(item.rounds ?? []), ...(item.chamber ? [[item.chamber, 1]] : [])]) n += WORTH.ammo(ITEMS.get(ammo)) * k * share('ammo');
  return items.where((p) => p.in === item).reduce((sum, i) => sum + worth(items, i, share), n);
}

/** What is asked for a thing on a counter, and what is given for one put there. */
export const asked = (items, item) => Math.ceil(worth(items, item, () => ASKS));
export const given = (items, shop, item) => Math.floor(worth(items, item, (kind) => TRADES[shop.trade].gives[kind] ?? TRADES[shop.trade].other));

/** The counter a thing lies on, or null. */
export const shopOf = (item) => (item && outermost(item).trade ? outermost(item) : null);
/** What somebody is owed at a counter. */
export const owed = (shop, person) => (shop.owes === person.id ? shop.owed : 0);

/** Whoever keeps a counter and deals with this one, or null: then it is there for the taking. */
export function dealer(world, person, shop) {
  const p = world.person(shop.keeper);
  return p && p.state === 'up' && !p.surrendered && !p.mind?.grudges?.has(person.id) ? p : null;
}

/** Whether whoever keeps a counter is at it. */
export function minded(world, shop) {
  const p = world.person(shop.keeper);
  return !!p && apart(p, shop.place) < MINDS;
}

/** Moves a thing as `move` does. Over a counter it is bought or sold. */
export function deal(world, person, item, to) {
  const from = shopOf(item), into = shopOf(to.in ?? to.item), shop = from ?? into, keeper = shop && from !== into ? dealer(world, person, shop) : null;
  if (!keeper) return move(world, person, item, to);
  const { hands } = person, has = owed(shop, person), { items } = world;
  if (from && into) return refuse('one counter at a time');
  if (hands && hands !== item && spec(hands).kind === 'gun') return refuse('put your gun away first');
  if (from && to.at === 'on' && spec(item).kind === 'ammo') return refuse('buy it first');
  const price = () => (from ? asked(items, item) : given(items, into, item)), was = price();
  if (into && !minded(world, shop)) return refuse('nobody is at the counter');
  if (from && was > has) {
    if (minded(world, shop)) return refuse(`that is ${was}, and you are owed ${has}`);
    // Nobody steals by mistake.
    if (!(world.time < shop.sure)) {
      shop.sure = world.time + SURE;
      return refuse('not paid for. again, to steal it');
    }
  }
  const r = move(world, person, item, to);
  if (!r.ok) return r;
  // A heap may have gone over in part.
  const went = was - (item.place && shopOf(item) === from ? price() : 0);
  Object.assign(shop, { owes: person.id, owed: Math.max(0, has + (from ? -went : went)) });
  if (from && went > has) {
    // Taken behind their back. Whoever of theirs sees it tells the others.
    const saw = world.people.find((o) => o.team === keeper.team && o.mind && o.state === 'up' && shows(world, o, person) > 0);
    if (saw) resent(world, saw, person.id);
  }
  return r;
}
