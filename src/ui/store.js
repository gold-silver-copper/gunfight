// What is kept between visits: settings in local storage, journeys in the
// browser's own database. A page that may keep nothing still plays.

import { known } from '../data/looks.js';

const NAME = 'gunfight', SHELF = 'saves';
const DEFAULTS = { volume: 0.8, steady: false, calmAudio: false, contrast: false, uiScale: 1, bindings: {}, seenHelp: false, best: {}, look: {} };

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

/**
 * Writes a save, keeping the one before it as `${key}.old`. One before it that
 * cannot be opened, as `opens` has it, is set aside under a key of its own.
 */
export async function put(key, value, opens = () => true) {
  const old = await get(key);
  await shelf('readwrite', (s) => {
    if (old) s.put(old, opens(old) ? `${key}.old` : `${key}.unopened.${Date.now()}`);
    return s.put(value, key);
  });
}

export const get = (key) => shelf('readonly', (s) => s.get(key));

