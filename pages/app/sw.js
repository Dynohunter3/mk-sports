// MK Sports web app: caches the app itself so it opens without a connection. Match data, predictions and photos
// are not touched here: the app keeps its own copies and decides when they're stale.
const CACHE = 'mk-app-801541b3f43f'; // the build script puts the bundle's hash here, so each release gets a fresh cache
const SCOPE = '/mk-sports/app/';
// every file of this build (scripts, fonts, icons), listed by the build script: on the first visit they load before
// this worker is in charge, so they are fetched again here to make the next start work offline
const PRECACHE = ["/mk-sports/app/_expo/static/js/web/[id]-1e35ba80990d90cf4616d70283a5ad6a.js","/mk-sports/app/_expo/static/js/web/[id]-22273e790cef5a54bd509da8a37c3f6a.js","/mk-sports/app/_expo/static/js/web/[id]-8f6a6bbcc1e7ae7f7f3564fb74fb0e90.js","/mk-sports/app/_expo/static/js/web/[id]-b084025bee1861a59fa996f77231a7f6.js","/mk-sports/app/_expo/static/js/web/[id]-bc314304fc0a4cc168faa8c124ec6e98.js","/mk-sports/app/_expo/static/js/web/__common-263547a8253a26fbcbbeb60eea077e73.js","/mk-sports/app/_expo/static/js/web/__expo-metro-runtime-8c088df87a31e4e6accd81c554ec290d.js","/mk-sports/app/_expo/static/js/web/_layout-5dce876547cf7892311fa2aa33b081d8.js","/mk-sports/app/_expo/static/js/web/_layout-e4a2f9591b347df72b1c98e65fa9620b.js","/mk-sports/app/_expo/static/js/web/accuracy-c49941183b98bc0d920ee791ec4bd33d.js","/mk-sports/app/_expo/static/js/web/f1-pick-f9b5090bb6fb6ee3270c310c3fc86a0a.js","/mk-sports/app/_expo/static/js/web/handler-b8617c468612ccd2aae39cee24c68b95.js","/mk-sports/app/_expo/static/js/web/index-13b23859d06b0eb29748ea2181f3511e.js","/mk-sports/app/_expo/static/js/web/index-21798b09b405a0c08e1d67f8e811f12c.js","/mk-sports/app/_expo/static/js/web/index-841ad1a82b07b8f26b2af230da1527d5.js","/mk-sports/app/_expo/static/js/web/index-f160f177ab539ebe299a57c1e539e6cb.js","/mk-sports/app/_expo/static/js/web/leaderboard-84f1eea559ceb47d6e988428c7a68f3c.js","/mk-sports/app/_expo/static/js/web/news-21199782fdd44348dd3db369ef65fb6e.js","/mk-sports/app/_expo/static/js/web/onboarding-48996701738fba0f45178643c6cd4a30.js","/mk-sports/app/_expo/static/js/web/pl-1224c3a2160496f143b971e1e2c12b3d.js","/mk-sports/app/_expo/static/js/web/play-09922da98242fe231d6cbd135d387d54.js","/mk-sports/app/_expo/static/js/web/predictions-c748d523ce5e81cdb7bdc3e07c1f5fa1.js","/mk-sports/app/_expo/static/js/web/private-leagues-d7754cca95d7c0183645d98fe502e712.js","/mk-sports/app/_expo/static/js/web/profile-af9912317c3dae82fd7241c8b4b1485a.js","/mk-sports/app/_expo/static/js/web/recap-f0c484499cc5bd2456962c0ddfa2ea8f.js","/mk-sports/app/_expo/static/js/web/search-3e3f8c08dbc9ee6806d7498265585303.js","/mk-sports/app/_expo/static/js/web/settings-d2211255f30f88819cb2bffca1dd2ef8.js","/mk-sports/app/_expo/static/js/web/sign-in-68a3a07116b2089afb10c3eee2d8e11c.js","/mk-sports/app/_expo/static/js/web/sports-d41c4e85045bdc1574df9cf9c499f97c.js","/mk-sports/app/_expo/static/js/web/stats-dc4d08552645798f6d7f926e0a04edcb.js","/mk-sports/app/_expo/static/js/web/survivor-184d43c1ef1a78f5368000a4c4b80ff7.js","/mk-sports/app/_expo/static/js/web/team-0207155ee9b246d04473c7b8dc656755.js","/mk-sports/app/_expo/static/js/web/tennis-pick-6aaf8ee4cbedde0beb13390f010e80a0.js","/mk-sports/app/assets/assets/icon.3de11074bf7a597df591302198b78a13.png","/mk-sports/app/assets/node_modules/@expo-google-fonts/barlow-condensed/600SemiBold/BarlowCondensed_600SemiBold.6917d6f7470c1aedebcfa8c66b5c2a37.ttf","/mk-sports/app/assets/node_modules/@expo-google-fonts/barlow-condensed/800ExtraBold/BarlowCondensed_800ExtraBold.c4c21b40e657120ff6bd264de5155962.ttf","/mk-sports/app/assets/node_modules/@expo-google-fonts/barlow-condensed/800ExtraBold_Italic/BarlowCondensed_800ExtraBold_Italic.789b77fd7ccff4079bc230485b366a0d.ttf","/mk-sports/app/assets/node_modules/@expo/vector-icons/build/vendor/react-native-vector-icons/Fonts/MaterialCommunityIcons.6e435534bd35da5fef04168860a9b8fa.ttf","/mk-sports/app/assets/node_modules/expo-router/assets/arrow_down.017bc6ba3fc25503e5eb5e53826d48a8.png","/mk-sports/app/assets/node_modules/expo-router/assets/error.d1ea1496f9057eb392d5bbf3732a61b7.png","/mk-sports/app/assets/node_modules/expo-router/assets/file.19eeb73b9593a38f8e9f418337fc7d10.png","/mk-sports/app/assets/node_modules/expo-router/assets/forward.d8b800c443b8972542883e0b9de2bdc6.png","/mk-sports/app/assets/node_modules/expo-router/assets/pkg.ab19f4cbc543357183a20571f68380a3.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/back-icon-mask.0a328cd9c1afd0afe8e3b1ec5165b1b4.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/back-icon.35ba0eaec5a4f5ed12ca16fabeae451d.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/clear-icon.c94f6478e7ae0cdd9f15de1fcb9e5e55.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/clear-icon.c94f6478e7ae0cdd9f15de1fcb9e5e55@2x.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/clear-icon.c94f6478e7ae0cdd9f15de1fcb9e5e55@3x.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/clear-icon.c94f6478e7ae0cdd9f15de1fcb9e5e55@4x.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/close-icon.808e1b1b9b53114ec2838071a7e6daa7.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/close-icon.808e1b1b9b53114ec2838071a7e6daa7@2x.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/close-icon.808e1b1b9b53114ec2838071a7e6daa7@3x.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/close-icon.808e1b1b9b53114ec2838071a7e6daa7@4x.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/search-icon.286d67d3f74808a60a78d3ebf1a5fb57.png","/mk-sports/app/assets/node_modules/expo-router/assets/sitemap.412dd9275b6b48ad28f5e3d81bb1f626.png","/mk-sports/app/assets/node_modules/expo-router/assets/unmatched.20e71bdf79e3a97bf55fd9e164041578.png","/mk-sports/app/icons/apple-touch-icon.png","/mk-sports/app/icons/icon-192.png","/mk-sports/app/icons/icon-512.png","/mk-sports/app/icons/icon-maskable-512.png"];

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
