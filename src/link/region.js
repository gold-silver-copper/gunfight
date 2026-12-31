// Save on the host, not through the page. Only the time and the result of
// the write need to cross the link back to the player.

import { committed, keepRegion, openRegion } from '../region/keep.js';
import { readRegion, writeRegion } from '../ui/store.js';

const stamp = () => crypto.getRandomValues(new Uint32Array(4)).join('.');

export async function resumeRegion(key) {
  const { state, grounds, died } = await readRegion(key);
  return openRegion(state, grounds, died);
}

export async function saveRegion(host, death) {
  try {
    if (death && host.stamp) {
      const mark = stamp();
      await writeRegion(host.stamp, mark);
      host.stamp = mark;
    }
    const start = performance.now(), key = stamp(), snapshot = keepRegion(host.session, key), packed = performance.now();
    await writeRegion(host.stamp, key, snapshot);
    host.stamp = key;
    committed(host.session, snapshot.state);
    return { stamp: key, pack: packed - start, write: performance.now() - packed, grounds: snapshot.grounds.length };
  } catch (e) {
    return { stamp: host.stamp, error: e?.name === 'QuotaExceededError' ? 'not enough room for the region' : e?.message || 'the browser refused the save' };
  }
}
