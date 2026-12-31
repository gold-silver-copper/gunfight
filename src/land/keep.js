// The land as plain data: the tiles somebody changed, everyone and all they
// have, and the clock. What nobody touched is laid again from its seed.

import { Rng } from '../core/rng.js';
import { Sky } from '../region/sky.js';
import { die } from '../sim/health.js';
import { CONTENT, packState, unpackState } from '../sim/save.js';
import { World } from '../sim/world.js';
import { Ahead, key } from './ahead.js';
import { Life } from './life.js';
import { SMALL, planLand } from './plan.js';
import { SPAN, Walk } from './walk.js';

const FORMAT = 1;
const OF_WALK = ['left', 'asleep', 'holds', 'barred', 'over', 'born'], OF_LIFE = ['time', 'away', 'trips', 'gone', 'placed', 'lost', 'gathered', 'next', 'names', 'comes'];
const only = (o, names) => Object.fromEntries(names.map((k) => [k, o[k]]));

/** Takes one snapshot. A window on its way is brought to rest first. */
export function keepLand(s) {
  s.rest();
  const { world: w, life } = s, tiles = new Map(s.changed);
  for (const r of s.tiles()) if (w.touched(r) || tiles.has(key(r))) tiles.set(key(r), w.tile(r));
  return {
    world: packState(w),
    ...structuredClone({ format: FORMAT, content: CONTENT, seed: s.options.seed, size: s.options.size, x: w.x, y: w.y, tiles, ...only(s, OF_WALK), sky: s.sky, life: { ...only(life, OF_LIFE), rng: life.rng.s }, towns: life.towns.map((t) => t.at) }),
  };
}

export function openLand(data, died = false) {
  if (data?.format !== FORMAT || data.content !== CONTENT) throw new Error('this land belongs to another version');
  const { seed, size = SMALL, x, y, tiles, sky, life, towns, world, ...own } = structuredClone(data);
  const s = Object.assign(Object.create(Walk.prototype), { kind: 'land', options: { seed, size }, g: {}, land: planLand(seed, size), changed: tiles, coming: [], waiting: [], met: [], ahead: new Ahead(seed, size), ...own });
  s.sky = Object.assign(Object.create(Sky.prototype), sky, { rng: new Rng(sky.rng.s) });
  s.life = Object.assign(new Life(s), life, { rng: new Rng(data.life.rng) });
  s.life.towns.forEach((t, n) => { t.at = towns[n]; });
  // The ground first, then the people on it.
  const bare = new World({ w: SPAN, h: SPAN, x, y, seed });
  bare.load({ read: (r) => tiles.get(key(r)) ?? s.ahead.take(r) });
  s.world = unpackState(world, bare);
  s.world.source = s.source();
  if (!s.me || (s.me.state === 'dead') !== (s.over === 'dead')) throw new Error('the saved person is missing or damaged');
  if (died && s.over !== 'dead') {
    die(s.world, s.me);
    s.over = 'dead';
  }
  return s;
}
