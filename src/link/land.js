// The land is saved by the host, whole or not at all, and never through the page.

import { keepLand, openLand } from '../land/keep.js';
import { readLand, writeLand } from '../ui/store.js';

const stamp = () => crypto.getRandomValues(new Uint32Array(4)).join('.');

export const resumeLand = async (key) => openLand(await readLand(key));

export async function saveLand(host) {
  // Whatever comes of it, it is not tried again at once.
  host.savedAt = host.session.world.steps;
  try {
    const start = performance.now(), key = stamp(), state = keepLand(host.session), packed = performance.now();
    await writeLand(host.stamp, key, state);
    host.stamp = key;
    return { stamp: key, pack: packed - start, write: performance.now() - packed, tiles: state.tiles.size };
  } catch (e) {
    return { stamp: host.stamp, error: e?.name === 'QuotaExceededError' ? 'not enough room for the land' : e?.message || 'the browser refused the save' };
  }
}
