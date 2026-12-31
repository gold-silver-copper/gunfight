// Keeps the whole game for playing with no connection. Everything the page
// asks for is found by reading it, so there is no list to fall out of date.

// It may share its address with others, whose shelves are not its to clear.
const OURS = 'gunfight-', SHELF = `${OURS}1`;

async function gather() {
  const cache = await caches.open(SHELF);
  const seen = new Set(), todo = ['./', 'style.css', 'icon.svg', 'manifest.webmanifest', 'src/main.js', 'src/link/worker.js', 'src/land/layer.js'].map((p) => new URL(p, self.registration.scope).href);
  while (todo.length > 0) {
    const url = todo.pop();
    if (seen.has(url)) continue;
    seen.add(url);
    const r = await fetch(url, { cache: 'no-cache' });
    if (!r.ok) throw new Error(`${url}: ${r.status}`);
    await cache.put(url, r.clone());
    if (!url.endsWith('.js')) continue;
    for (const m of (await r.text()).matchAll(/from '(\.[^']+)'/g)) todo.push(new URL(m[1], url).href);
  }
}

self.addEventListener('install', (e) => e.waitUntil(gather().then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((all) => Promise.all(all.filter((k) => k.startsWith(OURS) && k !== SHELF).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  // The network first, and asked each time whether what is kept is still what
  // there is, so a new version comes whole; the shelf when there is none.
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then((r) => {
    if (r.ok) { const copy = r.clone(); caches.open(SHELF).then((c) => c.put(e.request, copy)); }
    return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: true, cacheName: SHELF }).then((r) => r ?? Response.error())));
});
