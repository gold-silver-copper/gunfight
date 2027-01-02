// Ten days on the road, drawn whole from one seed: what each day is, what it
// asks, who is there, and the nights on which somebody trades.

import { Rng, hash } from '../core/rng.js';

export const DAYS = 10;
/** After which days there is a camp with traders in it. */
const CAMPS = new Set([2, 5, 8]);

/** A day: its name, what is said of it, what it may ask, its ground and who is on it. */
const day = (title, brief, asks, ground, who, more = {}) => ({ title, brief, asks, ...ground, living: [0, 0], dead: [0, 0], ...who, ...more });
const row = (...names) => ({ names }), place = (size, more) => ({ size, ...more });

/**
 * What each day may be. It gets worse: more of them, better armed, and from
 * the third day on the dead in numbers. Every other day asks something else.
 */
const POOLS = [
  [
    day('The last quiet street', 'Everyone who could has gone. The dead are slow, and you have a few rounds.', ['reach'], place('hamlet'), { dead: [6, 8] }),
    day('The farm', 'Somebody got here first. They have what you need, and they have seen your smoke.', ['clear', 'reach'], row('farmhouse', 'home'), { living: [2, 2] }),
    day('The woods', 'Two walls and a lot of trees between you and the road.', ['reach'], row('woods', 'camp'), { living: [2, 2] }),
  ],
  [
    day('Back to back', 'Four houses, and men in all of them. Nobody gets by while they are there.', ['clear'], row('home', 'terrace'), { living: [3, 3] }),
    day('The shops', 'They keep a case in there that buys passage further on.', ['take'], row('market'), { living: [3, 3] }, { sky: ['rain', 'cloud'] }),
  ],
  [
    day('What is left of the town', 'It burned for a week. What walks there now does not mind the ash.', ['reach', 'take'], place('village', { ruin: 'burnt' }), { dead: [18, 24] }),
    day('The hospital', 'The doctors left last, and left the case behind. The patients stayed.', ['take'], row('ward', 'ward'), { dead: [14, 18] }, { sky: ['night', 'evening'] }),
  ],
  [
    day('The offices', 'Third floor of nothing, and riflemen at the windows.', ['take', 'clear'], row('office', 'cqb'), { living: [4, 4] }),
    day('The works', 'They hold the gate because it is the only one.', ['clear', 'reach'], row('works', 'warehouse'), { living: [4, 4] }, { sky: ['cloud', 'fog', 'rain'] }),
  ],
  [
    day('The crossing', 'One bridge, and somebody has always held it.', ['clear'], row('roadblock', 'bridge'), { living: [4, 5] }, { sky: ['morning', 'fog'] }),
    day('The siding', 'The line runs west. So do they.', ['reach', 'take'], row('railyard', 'warehouse'), { living: [4, 5] }),
  ],
  [
    day('Green streets', 'The trees have come back into town. So has everyone who died there.', ['reach'], place('town', { ruin: 'overgrown' }), { dead: [30, 38] }, { sky: ['evening', 'fog', 'morning'] }),
    day('Hold the yard', 'They heard you come. There is no way out until it is light.', ['hold'], row('compound'), { dead: [28, 34] }, { sky: ['night'] }),
  ],
  [
    day('The bunker', 'What is in the case is worth more than they know.', ['take'], row('shelter', 'cells'), { living: [5, 6] }, { sky: ['night', 'snow'] }),
    day('The quarry', 'They can see everything that crosses it.', ['clear', 'reach'], row('quarry', 'camp'), { living: [5, 6] }),
  ],
  [
    day('Between two fires', 'They are fighting the dead, and losing. Use it.', ['reach', 'take'], place('village', { ruin: 'burnt' }), { living: [5, 6], dead: [22, 28] }, { sky: ['evening', 'night'] }),
    day('The old quarter', 'Street by street. There is no other way through.', ['clear'], place('village'), { living: [5, 6] }),
  ],
  [
    day('The base', 'Soldiers, once. They still know how.', ['clear', 'take'], row('base', 'compound'), { living: [6, 7] }),
    day('The cells', 'The way on is through the yard, and the yard is theirs.', ['clear'], row('cells', 'base'), { living: [6, 7] }, { sky: ['night', 'rain'] }),
  ],
  [
    day('The last night', 'The trucks leave at first light, from here. Be here, and be alive.', ['hold'], place('village', { ruin: 'overgrown' }), { living: [4, 5], dead: [46, 54] }, { sky: ['night'], last: true }),
  ],
];
/** How much better what they have is from one day to the next, and how much worse than usual on the first. */
const BETTER = 0.1, POOR = -0.9;
const SKIES = ['sun', 'morning', 'evening', 'cloud', 'rain', 'fog', 'snow'];

/** What a day asks, as an order. */
export const ORDERS = { reach: 'Get through to the far side', clear: 'Leave nobody in your way', take: 'Take the case, and get out', hold: 'Hold out until the way opens', rest: 'Trade, and move on when you are ready' };

/** The whole road: every stop on it, { n, day, camp, title, brief, asks, living, dead, sky, seed, ... }. */
export function planRoad(seed) {
  const rng = new Rng(hash(seed, 'road')), out = [], asked = [];
  POOLS.forEach((pool, k) => {
    // Not the same twice running, where there is a choice.
    const all = pool.flatMap((d) => d.asks.map((a) => [d, a])), fresh = all.filter(([, a]) => a !== asked.at(-1)), [d, asks] = rng.pick(fresh.length > 0 ? fresh : all), number = k + 1;
    asked.push(asks);
    out.push({ ...d, asks, day: number, living: rng.int(...d.living), dead: rng.int(...d.dead), boost: POOR + k * BETTER, sky: rng.pick(d.sky ?? SKIES), seed: hash(seed, 'day', number) });
    if (CAMPS.has(number)) out.push({ title: 'A fire, and company', brief: 'A doctor and a man who sells guns. They want goods for goods, and no trouble.', asks: 'rest', camp: true, day: number, names: ['farmhouse'], living: 0, dead: 0, boost: 0, sky: 'night', seed: hash(seed, 'camp', number) });
  });
  return out.map((s, n) => ({ n, ...s }));
}
