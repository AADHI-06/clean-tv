/* Personal TV offline shell.
 *
 * Cache-first for same-origin GETs, with a cached index.html for navigations,
 * so the dashboard starts with no network at all after its first load. There
 * is no background sync and nothing is sent anywhere: the only job here is to
 * make a cold start on a disconnected television work.
 */
const CACHE = 'personal-tv-shell-v3';
const CORE = ['./', './index.html'];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(CORE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // weather etc. stay online-only

  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          caches.open(CACHE).then((c) => c.put('./index.html', res.clone()));
          return res;
        })
        .catch(() =>
          caches.match('./index.html', { ignoreVary: true }).then((r) => r || Response.error()),
        ),
    );
    return;
  }

  // Icons and the two manifests describe content that is meant to change:
  // an app redesigning its icon, or a republished wallpaper library. Serving
  // those cache-first would pin the television to whatever it saw first, so
  // they go network-first and fall back to the cache only when offline.
  const isLive = /\/icons\//.test(url.pathname) || url.pathname.endsWith('manifest.json');
  if (isLive) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) caches.open(CACHE).then((c) => c.put(req, res.clone()));
          return res;
        })
        .catch(() => caches.match(req, { ignoreVary: true }).then((r) => r || Response.error())),
    );
    return;
  }

  // ignoreVary matters: Vite serves assets with `crossorigin`, so the page
  // requests them in CORS mode and a strict Vary match would miss the copy
  // stored at install time, leaving the TV with a blank screen offline.
  const lookup = caches.match(req, { ignoreVary: true, ignoreSearch: true });

  event.respondWith(
    lookup.then((hit) => {
      if (hit) return hit;
      return fetch(req)
        .then((res) => {
          if (res.ok) caches.open(CACHE).then((c) => c.put(req, res.clone()));
          return res;
        })
        .catch(() => caches.match(req.url, { ignoreVary: true }).then((r) => r || Response.error()));
    }),
  );
});
