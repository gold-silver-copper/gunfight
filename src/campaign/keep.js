// A journey to plain data and back.

import { CONTENT, FORMAT, pack, refused, unpack } from '../sim/save.js';
import { Journey } from './run.js';
import { journey } from './journey.js';

const PLAIN = ['seed', 'column', 'practice', 'day', 'floor', 'coming', 'answered', 'hasPass', 'posts', 'post', 'postAt', 'log', 'clock', 'dayClock', 'over', 'met', 'lines', 'begun', 'woke', 'ending'];
const GROUND = ['start', 'exit', 'back', 'on', 'arrived', 'post', 'wanted', 'quarry', 'search', 'band', 'last', 'reach', 'plan'];

function packGround(g, floor) {
  const out = { floor, world: pack(g.world), rooms: g.rooms };
  for (const k of GROUND) if (g[k] !== undefined) out[k] = g[k];
  // Zones hold only numbers and names, so they clone as they are.
  return structuredClone(out);
}

export function keepJourney(j) {
  const out = { format: FORMAT, content: CONTENT, at: Date.now() };
  for (const k of PLAIN) out[k] = structuredClone(j[k]);
  out.storeys = j.today.building ? [...j.storeys].map(([n, g]) => packGround(g, n)) : [packGround(j.g, j.floor)];
  return out;
}

export function openJourney(data) {
  const why = refused(data);
  if (why) throw new Error(why);
  const j = Object.create(Journey.prototype);
  for (const k of PLAIN) j[k] = structuredClone(data[k]);
  j.road = journey(j.seed);
  j.storeys = new Map();
  for (const s of data.storeys) {
    const g = { ...structuredClone({ ...s, world: null }), world: unpack(s.world) };
    g.world.rooms = g.rooms;
    g.world.onInteract = (p) => j.use(p);
    if (j.today.building) j.storeys.set(s.floor, g);
    if (s.floor === j.floor) j.g = g;
  }
  if (!j.g || !j.g.world.player) throw new Error('the save is damaged');
  return j;
}
