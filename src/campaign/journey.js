// Ten days out: a journey drawn whole from one seed. Each day is one scenario
// from that day's pool, and the road obeys a few laws (see `follows`).

import { Rng, hash } from '../core/rng.js';
import { BUILDINGS, POOLS, WAYS } from './scenarios.js';

export const DAYS = 10;
const CAPS = [16, 12, 10, 8, 7, 6, 5, 4, 3, 1];
const STOREY_CAPS = { 3: 4, 4: 4, 5: 3, 8: 2 };
const TIERS = [0, 0.05, 0.1, 0.15, 0.21, 0.27, 0.33, 0.39, 0.45, 0.6];

/** A count of people as a road has it: the emptier road halves, rounding up. */
export const thin = (column, n) => (column ? Math.ceil(n / 2) : n);

/** The most hostiles on one ground of a day. */
export function cap(day, { column = false, pass = false, floor = 0 } = {}) {
  if (day.number === DAYS) return 1;
  const n = day.building ? STOREY_CAPS[day.number] ?? 4 : CAPS[day.number - 1];
  const less = pass && (!day.building || floor === 0) ? thin(column, 4) : 0;
  return Math.max(2, thin(column, n) - less);
}

/** Whether a day may come after those before it. */
export function follows(days, day) {
  const last = days[days.length - 1];
  if (day.thing === 'pass' && days.some((d) => d.thing === 'pass')) return false;
  if (day.building && days.filter((d) => d.building).length >= 2) return false;
  if (last && day.sites && last.sites && last.sites.join() === day.sites.join()) return false;
  return !(last && last.number >= 4 && day.number <= 9 && last.goal === day.goal);
}

/** The journey of a seed: { seed, way, out, bearing, days }. */
export function journey(seed) {
  const rng = new Rng(hash(seed, 'journey'));
  const way = rng.pick(Object.keys(WAYS));
  const bearing = rng.int(0, 3);
  const days = [];
  const go = () => {
    if (days.length === DAYS) return ['clear', 'eliminate'].every((g) => days.some((d) => d.goal === g));
    const pool = POOLS[days.length].filter((s) => !s.toward || s.toward === way);
    for (const s of rng.shuffle([...pool])) {
      for (const ask of rng.shuffle([...s.asks])) {
        const day = draw(rng, seed, way, bearing, days, s, ask);
        if (!follows(days, day)) continue;
        days.push(day);
        if (go()) return true;
        days.pop();
      }
    }
    return false;
  };
  if (!go()) throw new Error(`journey ${seed}: no road`);
  return { seed, way, out: WAYS[way], bearing, days };
}

function draw(rng, seed, way, bearing, days, s, ask) {
  const number = days.length + 1;
  const last = days[days.length - 1];
  const heading = last ? last.leaves : bearing;
  const shape = s.building ? 'row' : rng.pick(s.shapes);
  let mirrored = rng.chance(0.5);
  // A road that has turned off its bearing turns back onto it.
  if (shape === 'elbow' && heading !== bearing) mirrored = ((heading + 3) & 3) === bearing;
  const leaves = shape === 'elbow' ? (heading + (mirrored ? 3 : 1)) & 3 : heading;
  const b = s.building ? BUILDINGS[s.building] : null;
  return {
    number, title: s.title, place: s.place, said: s.said, region: s.region, wakes: s.wakes, goal: ask.goal, what: ask.what, thing: ask.thing,
    brief: ask.brief.replaceAll('{out}', WAYS[way]), building: s.building, floors: b ? rng.int(...b.storeys) : 1,
    sites: s.sites ? s.sites.map((k) => rng.pick(k)) : null, shape, heading, mirrored, leaves, seed: hash(seed, 'day', number), gear: TIERS[number - 1],
  };
}

/** What a day asks, as an order. */
export function order(day) {
  if (day.goal === 'clear') return 'Clear the map';
  return `${{ eliminate: 'Eliminate', recover: 'Recover', reach: 'Reach' }[day.goal]} ${day.what}`;
}

const SKIES = {
  home: [['first light', 0.3, 0.1, 0.3, 0.4], ['a grey dawn', 0.36, 0.8, -0.2, 0.1]],
  city: [['a grey noon', 0.9, 0.95, -0.1, -0.3], ['late afternoon', 0.68, 0.15, 0.5, -0.2]],
  country: [['a clear morning', 0.9, 0.05, 0.4, 0.8], ['autumn haze', 0.8, 0.5, 0, -0.9]],
  industry: [['overcast and cold', 0.75, 1, -0.7, -0.5], ['a low sun', 0.42, 0.1, 0.2, -0.4]],
  landing: [['dusk', 0.36, 0.05, 0.4, -0.3], ['the last of the light', 0.32, 0.6, -0.2, -0.2]],
};

/** The light and weather over a day, or over one storey of it. */
export function skyOf(day, floor = 0) {
  const make = ([name, daylight, cloud, warmth, green], more) => ({ name, daylight, cloud, warmth, green, fog: 0, rain: 0, snow: 0, indoors: false, ...more });
  if (day.building) {
    const b = BUILDINGS[day.building];
    if (floor === day.floors - 1) return make([b.light[1], 0.95, 1, -0.6, 0], { indoors: true });
    return make(b.down ? [b.light[0], 0.42, 0.9, 0.1, 0.1] : [b.light[0], 0.5, 0, 0.8, 0], { indoors: true });
  }
  const odd = day.seed & 1;
  const sky = make(SKIES[day.region][odd]);
  if (sky.name === 'autumn haze') sky.fog = 0.22;
  if (day.region === 'industry' && !odd && day.seed & 2) sky.rain = 0.55;
  if (day.region === 'city' && !odd && day.seed & 4) sky.rain = 0.35;
  return sky;
}
