// MK Sports web app: caches the app itself so it opens without a connection. Match data, predictions and photos
// are not touched here: the app keeps its own copies and decides when they're stale.
const CACHE = 'mk-app-1fa2917c550e'; // the build script puts the bundle's hash here, so each release gets a fresh cache
const SCOPE = '/mk-sports/app/';
// every file of this build (scripts, fonts, icons), listed by the build script: on the first visit they load before
// this worker is in charge, so they are fetched again here to make the next start work offline
const PRECACHE = ["/mk-sports/app/_expo/static/js/web/[id]-0b13dd3b5ce46baabdd03912656f6e54.js","/mk-sports/app/_expo/static/js/web/[id]-27af6f78a8af535dbf4b6c40b4762194.js","/mk-sports/app/_expo/static/js/web/[id]-cda7e2d36b587f42f5a0d4b65fe76c38.js","/mk-sports/app/_expo/static/js/web/[id]-e563556cd3d1175fc0d010de0bbfb456.js","/mk-sports/app/_expo/static/js/web/[id]-e5a64753bb790f4a6a698bc0874637b1.js","/mk-sports/app/_expo/static/js/web/__common-986e6520dd56a1c68c46fb60e676509b.js","/mk-sports/app/_expo/static/js/web/__expo-metro-runtime-8c088df87a31e4e6accd81c554ec290d.js","/mk-sports/app/_expo/static/js/web/_layout-45f221b1c86c8ad86dea492b9451bc94.js","/mk-sports/app/_expo/static/js/web/_layout-fa2b66e7baa7a7d678cf03af8ba7fe75.js","/mk-sports/app/_expo/static/js/web/accuracy-fd5e5079cc7408888f47bac7b0d21ebb.js","/mk-sports/app/_expo/static/js/web/f1-pick-5873d7aa0c33c9d9676982eb439f1864.js","/mk-sports/app/_expo/static/js/web/handler-b3897f89d71848d31194c891085c7a97.js","/mk-sports/app/_expo/static/js/web/index-337ffd3fc45a1e9772e1c1385936e67e.js","/mk-sports/app/_expo/static/js/web/index-36c89d065afdff4452de6573535a68dd.js","/mk-sports/app/_expo/static/js/web/index-5bd707cbd03d2d80ff46b9aac958b47e.js","/mk-sports/app/_expo/static/js/web/index-a0ad9cb88ce70c6f18ca2bf2d789109f.js","/mk-sports/app/_expo/static/js/web/leaderboard-23e6645258db1c25d6be2d2af06255af.js","/mk-sports/app/_expo/static/js/web/news-f0e1322ffae88354945b8a9baf577054.js","/mk-sports/app/_expo/static/js/web/onboarding-e3161dd71e9b0d295f9ad19fa5c24123.js","/mk-sports/app/_expo/static/js/web/pl-6f3120814a64e71057802c62276b06d7.js","/mk-sports/app/_expo/static/js/web/play-89e5ec2d6ff5295f52ec57ba072f8dcd.js","/mk-sports/app/_expo/static/js/web/predictions-1c7118bbac479631efda194b95c9a6d2.js","/mk-sports/app/_expo/static/js/web/private-leagues-7f873057855d2cef5fccc0be5b4ee663.js","/mk-sports/app/_expo/static/js/web/profile-57695d5e929bc723baccb8dd24232889.js","/mk-sports/app/_expo/static/js/web/recap-5a9cff9d92566817eaa049937d474456.js","/mk-sports/app/_expo/static/js/web/search-1e2f7cbf62b0ba1cf46f93f019fa374f.js","/mk-sports/app/_expo/static/js/web/settings-d2a813b8ee390fc78f7e00122e67c989.js","/mk-sports/app/_expo/static/js/web/sign-in-b2aa239d80506c88ad435daf1fb9d7ec.js","/mk-sports/app/_expo/static/js/web/sports-9bbfc694b4afbfc1a6b3fe3129704c40.js","/mk-sports/app/_expo/static/js/web/stats-adac6a2656781b731ea1f2d081647024.js","/mk-sports/app/_expo/static/js/web/survivor-27565443b810316fd625814301a8c618.js","/mk-sports/app/_expo/static/js/web/team-4d3f5548b14c5e076e36962e8bbf7bdc.js","/mk-sports/app/_expo/static/js/web/tennis-pick-1055181976ad65835560b7fbefe43ca7.js","/mk-sports/app/_expo/static/js/web/widget-preview-585949485f381be0c81776f19cdcf232.js","/mk-sports/app/assets/assets/icon.3de11074bf7a597df591302198b78a13.png","/mk-sports/app/assets/node_modules/@expo-google-fonts/barlow-condensed/600SemiBold/BarlowCondensed_600SemiBold.6917d6f7470c1aedebcfa8c66b5c2a37.ttf","/mk-sports/app/assets/node_modules/@expo-google-fonts/barlow-condensed/800ExtraBold/BarlowCondensed_800ExtraBold.c4c21b40e657120ff6bd264de5155962.ttf","/mk-sports/app/assets/node_modules/@expo-google-fonts/barlow-condensed/800ExtraBold_Italic/BarlowCondensed_800ExtraBold_Italic.789b77fd7ccff4079bc230485b366a0d.ttf","/mk-sports/app/assets/node_modules/@expo/vector-icons/build/vendor/react-native-vector-icons/Fonts/MaterialCommunityIcons.6e435534bd35da5fef04168860a9b8fa.ttf","/mk-sports/app/assets/node_modules/expo-router/assets/arrow_down.017bc6ba3fc25503e5eb5e53826d48a8.png","/mk-sports/app/assets/node_modules/expo-router/assets/error.d1ea1496f9057eb392d5bbf3732a61b7.png","/mk-sports/app/assets/node_modules/expo-router/assets/file.19eeb73b9593a38f8e9f418337fc7d10.png","/mk-sports/app/assets/node_modules/expo-router/assets/forward.d8b800c443b8972542883e0b9de2bdc6.png","/mk-sports/app/assets/node_modules/expo-router/assets/pkg.ab19f4cbc543357183a20571f68380a3.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/back-icon-mask.0a328cd9c1afd0afe8e3b1ec5165b1b4.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/back-icon.35ba0eaec5a4f5ed12ca16fabeae451d.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/clear-icon.c94f6478e7ae0cdd9f15de1fcb9e5e55.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/clear-icon.c94f6478e7ae0cdd9f15de1fcb9e5e55@2x.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/clear-icon.c94f6478e7ae0cdd9f15de1fcb9e5e55@3x.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/clear-icon.c94f6478e7ae0cdd9f15de1fcb9e5e55@4x.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/close-icon.808e1b1b9b53114ec2838071a7e6daa7.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/close-icon.808e1b1b9b53114ec2838071a7e6daa7@2x.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/close-icon.808e1b1b9b53114ec2838071a7e6daa7@3x.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/close-icon.808e1b1b9b53114ec2838071a7e6daa7@4x.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/search-icon.286d67d3f74808a60a78d3ebf1a5fb57.png","/mk-sports/app/assets/node_modules/expo-router/assets/sitemap.412dd9275b6b48ad28f5e3d81bb1f626.png","/mk-sports/app/assets/node_modules/expo-router/assets/unmatched.20e71bdf79e3a97bf55fd9e164041578.png","/mk-sports/app/icons/apple-touch-icon.png","/mk-sports/app/icons/icon-192.png","/mk-sports/app/icons/icon-512.png","/mk-sports/app/icons/icon-maskable-512.png"];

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
