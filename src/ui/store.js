// What is kept between visits: settings in local storage, a region in the
// browser's own database. A page that may keep nothing still plays.

import { known } from '../data/looks.js';

const NAME = 'gunfight', SHELF = 'saves';
const DEFAULTS = { volume: 0.8, steady: false, calmAudio: false, contrast: false, uiScale: 1, bindings: {}, seenHelp: false, look: {} };

export function loadSettings() {
  let kept = {};
  try {
    kept = JSON.parse(localStorage.getItem(NAME) ?? '{}');
  } catch {
    kept = {};
  }
  const out = { ...DEFAULTS };
  for (const [k, v] of Object.entries(DEFAULTS)) if (typeof kept?.[k] === typeof v && kept[k] !== null) out[k] = kept[k];
  if (!(out.volume >= 0 && out.volume <= 1)) out.volume = DEFAULTS.volume;
  if (!(out.uiScale >= 0.75 && out.uiScale <= 2)) out.uiScale = 1;
  out.look = known(out.look);
  return out;
}

export function saveSettings(s) {
  try {
    localStorage.setItem(NAME, JSON.stringify(s));
  } catch {
    // A private window keeps nothing; the settings last as long as the page.
  }
}

const db = () => new Promise((done, fail) => {
  if (!globalThis.indexedDB) return void fail(new Error('this browser keeps no saves'));
  const r = indexedDB.open(NAME, 1);
  r.onupgradeneeded = () => r.result.createObjectStore(SHELF);
  r.onsuccess = () => done(r.result);
  r.onerror = () => fail(r.error);
});

async function shelf(mode, work) {
  const d = await db();
  try {
    return await new Promise((done, fail) => {
      const t = d.transaction(SHELF, mode), r = work(t.objectStore(SHELF));
      t.oncomplete = () => done(r?.result);
      t.onerror = () => fail(t.error);
      t.onabort = () => fail(t.error ?? new Error('the save was not written'));
    });
  } finally {
    d.close();
  }
}

export const get = (key) => shelf('readonly', (s) => s.get(key));

// The land is one record and its title, written together.
const LAND = 'land', LAND_STATE = 'land.state';
export const landTitle = () => get(LAND);

export async function readLand(stamp) {
  const kept = await get(LAND_STATE), title = await landTitle();
  if (!kept) throw new Error('the land save is incomplete');
  if (title?.stamp !== stamp || kept.stamp !== (title.snapshot ?? stamp)) throw new Error('another tab changed the land');
  return { state: kept.state, died: !!title.died };
}

/** Without a state it only marks a death, on the last whole one. */
export async function writeLand(previous, stamp, state = null) {
  let stale = false;
  await shelf('readwrite', (s) => {
    const check = s.get(LAND);
    check.onsuccess = () => {
      stale = check.result?.stamp !== previous;
      if (stale) return;
      if (!state) {
        s.put({ ...check.result, stamp, snapshot: check.result.snapshot ?? previous, died: true, over: 'dead' }, LAND);
        return;
      }
      s.put({ stamp, state }, LAND_STATE);
      s.put({ stamp, over: state.over, time: state.world.time }, LAND);
    };
  });
  if (stale) throw new Error('another tab changed the land');
}

/** What is kept of a session, by kind. */
export const KEPT = { region: 'region', land: 'land' };

// A death advances the fence against stale tabs but still points to the
// last whole snapshot until the new one commits.
const REGION = 'region', STATE = 'region.state';
const groundKey = (n) => `region.ground.${n}`;
export const regionTitle = () => get(REGION);

export async function readRegion(stamp) {
  const state = await get(STATE);
  if (!state) throw new Error('the region save is incomplete');
  const grounds = await Promise.all(state.region.places.filter((d) => d.kept).map((d) => get(groundKey(d.n))));
  const title = await regionTitle();
  if (!title || title.stamp !== stamp || state.stamp !== (title.snapshot ?? stamp)) throw new Error('the region changed while opening');
  return { state, grounds, died: title.died };
}

/** All changed grounds and the roster commit together, or none does. */
export async function writeRegion(previous, stamp, snapshot = null) {
  let stale = false;
  await shelf('readwrite', (s) => {
    const check = s.get(REGION);
    check.onsuccess = () => {
      if (check.result?.stamp !== previous) {
        stale = true;
        return;
      }
      if (!snapshot) {
        s.put({ ...check.result, stamp, snapshot: check.result.snapshot ?? previous, died: true, over: 'dead' }, REGION);
        return;
      }
      const { state, grounds } = snapshot;
      for (const d of state.region.places) if (!d.kept) s.delete(groundKey(d.n));
      for (const g of grounds) s.put(g, groundKey(g.n));
      s.put(state, STATE);
      s.put({ stamp, over: state.over, name: state.region.places[state.here].name }, REGION);
    };
  });
  if (stale) throw new Error('another tab changed the region');
}
