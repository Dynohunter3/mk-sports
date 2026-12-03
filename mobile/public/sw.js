// MK Sports web app: caches the app itself so it opens without a connection. Match data, predictions and photos
// are not touched here: the app keeps its own copies and decides when they're stale.
const CACHE = 'mk-app-__BUILD__'; // the build script puts the bundle's hash here, so each release gets a fresh cache
const SCOPE = '/mk-sports/app/';
// every file of this build (scripts, fonts, icons), listed by the build script: on the first visit they load before
// this worker is in charge, so they are fetched again here to make the next start work offline
const PRECACHE = __PRECACHE__;

self.addEventListener('install', (e) => {
  self.skipWaiting();
  // one by one: a single missing file must not stop the worker from installing (addAll fails on any error)
  e.waitUntil(caches.open(CACHE).then((c) => Promise.allSettled([SCOPE, ...PRECACHE].map((u) => c.add(u)))));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('mk-app-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin || !url.pathname.startsWith(SCOPE)) return;
  if (e.request.mode === 'navigate') {
    // the page: fresh when online, the cached copy when not
    e.respondWith(
      fetch(e.request)
        .then((r) => {
          const copy = r.clone();
          if (r.ok) caches.open(CACHE).then((c) => c.put(SCOPE, copy));
          return r;
        })
        .catch(() => caches.match(SCOPE)),
    );
    return;
  }
  // scripts, fonts, images and icons have unique names per build: cache first
  e.respondWith(
    caches.match(e.request).then(
      (hit) =>
        hit ||
        fetch(e.request).then((r) => {
          if (r.ok) {
            const copy = r.clone();
            caches.open(CACHE).then((c) => c.put(e.request, copy));
          }
          return r;
        }),
    ),
  );
});

// Alerts from MK Sports' server (live leagues: kick-off reminders, full-time results, friends' league alerts).
// The message is encrypted for this browser; it holds a title, a body, the app path to open and a tag.
self.addEventListener('push', (e) => {
  let m = {};
  try {
    m = e.data ? e.data.json() : {};
  } catch (err) {
    m = { title: 'MK Sports', body: e.data ? e.data.text() : '' };
  }
  const title = typeof m.title === 'string' && m.title ? m.title : 'MK Sports';
  e.waitUntil(
    self.registration.showNotification(title, {
      body: typeof m.body === 'string' ? m.body : '',
      tag: typeof m.tag === 'string' ? m.tag : undefined,
      icon: SCOPE + 'icons/icon-192.png',
      badge: SCOPE + 'icons/icon-192.png',
      data: { url: typeof m.url === 'string' && m.url.startsWith('/') && !m.url.startsWith('//') ? m.url : '/' },
    }),
  );
});

// tapping an alert: bring an open MK Sports window to that screen, or open the app there
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const path = (e.notification.data && e.notification.data.url) || '/';
  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      const open = list.find((c) => new URL(c.url).pathname.startsWith(SCOPE));
      if (open) {
        open.postMessage({ open: path });
        return open.focus();
      }
      return self.clients.openWindow(SCOPE + '?open=' + encodeURIComponent(path));
    }),
  );
});
