// The region as plain data. A sleeping ground's matter never changes until
// it wakes. Keep its people with the clock, where they can still take a road.

import { Rng } from '../core/rng.js';
import { die } from '../sim/health.js';
import { CONTENT, packState, unpack } from '../sim/save.js';
import { Region } from './clock.js';
import { compress, restore } from './matter.js';
import { Roam } from './play.js';
import { Sky } from './sky.js';

const FORMAT = 1;

/** Take one snapshot without putting the current fight to sleep. */
export function keepRegion(s, stamp) {
  const { region, options, chart, born, over } = s, grounds = [];
  const places = region.places.map((d) => {
    const here = d === s.here, data = here ? s.world : d.kept;
    if (!data) return d;
    const { edits } = data.vox;
    const saved = d.saved?.edits === edits ? d.saved : { stamp, edits };
    if (saved.stamp === stamp) {
      const { vox, ground, roof } = here ? compress({ vox: data.vox, ground: data.ground, roof: data.roof }) : data;
      grounds.push({ n: d.n, stamp, vox, ground, roof });
    }
    if (here) {
      const kept = packState(data);
      return { ...d, kept, saved, people: kept.people };
    }
    const { vox, ground, roof, ...kept } = data;
    return { ...d, kept, saved };
  });
  // Clone once: the roster and the packed ground share the very same people.
  const state = structuredClone({ format: FORMAT, content: CONTENT, stamp, options, chart, born, over, here: s.here.n, gates: s.g.gates, region: { ...region, places } });
  return { state, grounds };
}

/** Remember only committed writes. A failed write must be tried again. */
export function committed(s, state) {
  for (const d of s.region.places) if (d.kept || d === s.here) d.saved = state.region.places[d.n].saved;
}

export function openRegion(data, grounds, died = false) {
  if (data?.format !== FORMAT || data.content !== CONTENT) throw new Error('this region belongs to another version');
  const { options, chart, born, over, here, gates, region } = structuredClone(data);
  Object.setPrototypeOf(region, Region.prototype);
  Object.setPrototypeOf(region.sky, Sky.prototype);
  for (const o of [region, region.sky]) o.rng = new Rng(o.rng.s);
  for (const d of region.places) {
    if (!d.kept) continue;
    const part = grounds.find((g) => g?.n === d.n);
    if (!part || part.stamp !== d.saved?.stamp) throw new Error(`the region save is incomplete at ${d.name}`);
    const { vox, ground, roof } = part;
    Object.assign(d.kept, { vox, ground, roof });
  }
  const s = Object.assign(Object.create(Roam.prototype), { kind: 'region', begun: true, options, chart, born, over, region, here: region.places[here] });
  const w = unpack(restore(s.here.kept));
  if (!w.player || (w.player.state === 'dead') !== (over === 'dead')) throw new Error('the saved person is missing or damaged');
  delete s.here.kept;
  s.here.people = w.people;
  s.attach(w, gates);
  if (died) {
    die(w, s.me);
    s.over = 'dead';
  }
  return s;
}
