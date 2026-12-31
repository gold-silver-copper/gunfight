// The land is saved by the host, whole or not at all, and never through the page.

import { keepLand, openLand } from '../land/keep.js';
import { readLand, writeLand } from '../ui/store.js';

const stamp = () => crypto.getRandomValues(new Uint32Array(4)).join('.');

export const resumeLand = async (key) => {
  const { state, died } = await readLand(key);
  return openLand(state, died);
};

/** A death is marked first, which takes no room: whatever becomes of the rest, nobody comes back to life. */
export async function saveLand(host, death = false) {
  // Whatever comes of it, it is not tried again at once.
  host.savedAt = host.session.world.steps;
  try {
    if (death && host.stamp) {
      const mark = stamp();
      await writeLand(host.stamp, mark);
      host.stamp = mark;
    }
    const start = performance.now(), key = stamp(), state = keepLand(host.session), packed = performance.now();
    await writeLand(host.stamp, key, state);
    host.stamp = key;
    return { stamp: key, pack: packed - start, write: performance.now() - packed, tiles: state.tiles.size };
  } catch (e) {
    return { stamp: host.stamp, error: e?.name === 'QuotaExceededError' ? 'not enough room for the land' : e?.message || 'the browser refused the save' };
  }
}
