// The land is saved by the host, whole or not at all, and never through the page.

import { keepLand, openLand } from '../land/keep.js';
import { readLand, writeLand } from '../ui/store.js';

/** The land is kept every so often (steps), as nothing else ends there. */
const KEEPS = 60 * 60;
const fresh = () => crypto.getRandomValues(new Uint32Array(4)).join('.');

/** What is kept of the land, and when it is next due. One save is written at a time. */
export class Keeper {
  constructor() {
    /** Which save this one goes on from: none else is written over. */
    this.stamp = undefined;
    this.due = Infinity;
    this.writing = Promise.resolve();
    this.told = null;
  }

  async open(stamp) {
    const { state, died } = await readLand(stamp), s = openLand(state, died);
    this.stamp = stamp;
    this.due = s.world.steps + KEEPS;
    return s;
  }

  /** Keeps it, and tells how that went. */
  save(session, death = false) {
    return (this.writing = this.writing.then(() => this.write(session, death)));
  }

  /** Keeps it if that is due. Nobody waits for it: how the last went is told here, once. */
  now(session) {
    const { told } = this, { over, world: w } = session;
    this.told = null;
    if (!over && !w.sliding && w.steps >= this.due) this.save(session).then((save) => { this.told = save; });
    return told;
  }

  /** A death is marked first, which takes no room: whatever becomes of the rest, nobody comes back to life. */
  async write(session, death) {
    const put = async (state) => { const next = fresh(); await writeLand(this.stamp, next, state); this.stamp = next; };
    try {
      // Whatever comes of it, it is not tried again at once.
      this.due = session.world.steps + KEEPS;
      if (death && this.stamp) await put();
      const start = performance.now(), state = keepLand(session), packed = performance.now();
      await put(state);
      return { stamp: this.stamp, pack: packed - start, write: performance.now() - packed, tiles: state.tiles.size };
    } catch (e) {
      return { stamp: this.stamp, error: e?.name === 'QuotaExceededError' ? 'not enough room for the land' : e?.message || 'the browser refused the save' };
    }
  }
}
