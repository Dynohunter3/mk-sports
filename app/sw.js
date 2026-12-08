// MK Sports web app: caches the app itself so it opens without a connection. Match data, predictions and photos
// are not touched here: the app keeps its own copies and decides when they're stale.
const CACHE = 'mk-app-82d013edbc0a'; // the build script puts the bundle's hash here, so each release gets a fresh cache
const SCOPE = '/mk-sports/app/';
// every file of this build (scripts, fonts, icons), listed by the build script: on the first visit they load before
// this worker is in charge, so they are fetched again here to make the next start work offline
const PRECACHE = ["/mk-sports/app/_expo/static/js/web/[id]-5a26e76f2d0e5ecbbb0de301c6feee01.js","/mk-sports/app/_expo/static/js/web/[id]-6f02581ffb9ba6a06f264a625dab862c.js","/mk-sports/app/_expo/static/js/web/[id]-a36183cdd23a8c70cb64d3b36fc4a659.js","/mk-sports/app/_expo/static/js/web/[id]-ad5b42185e7a5ae5d138f9d5dfdc408d.js","/mk-sports/app/_expo/static/js/web/[id]-ff5b29732c09692d79bf2d128a6921e7.js","/mk-sports/app/_expo/static/js/web/__common-e4fe68b9a5a197ffa704ae6055f0ca2d.js","/mk-sports/app/_expo/static/js/web/__expo-metro-runtime-8c088df87a31e4e6accd81c554ec290d.js","/mk-sports/app/_expo/static/js/web/_layout-8e76ba988c39a1f9aab5e6978d1c23f9.js","/mk-sports/app/_expo/static/js/web/_layout-ba2fbf5be9acb4faf7710e6651dfc7a8.js","/mk-sports/app/_expo/static/js/web/accuracy-411d70473dfa279982bede59667a2ae2.js","/mk-sports/app/_expo/static/js/web/f1-pick-ae53f53fea3067d4bded5a1f9ed94c63.js","/mk-sports/app/_expo/static/js/web/handler-9fe74906fe0efb1dcba82b5697b00696.js","/mk-sports/app/_expo/static/js/web/index-185694e859b04e77d5cdd5c7d3891959.js","/mk-sports/app/_expo/static/js/web/index-2dae1afebb117ba659274e1544f90d63.js","/mk-sports/app/_expo/static/js/web/index-ae3d0c90789b5262d2ec01bd0956a4e6.js","/mk-sports/app/_expo/static/js/web/index-fc1cb1756f4ff3f6a5c62608e3c2169f.js","/mk-sports/app/_expo/static/js/web/leaderboard-a45c4be5a9856df8cd52396ccba5dbda.js","/mk-sports/app/_expo/static/js/web/news-50657956bb74a7d2d9067804b566a27a.js","/mk-sports/app/_expo/static/js/web/onboarding-507d8d21fdbbf28d73b9be58a93ebcc4.js","/mk-sports/app/_expo/static/js/web/pl-2099acb506e9d4638e75a2fb2d74331f.js","/mk-sports/app/_expo/static/js/web/play-285e15ac6cc91a2a4ac92d15ae545f03.js","/mk-sports/app/_expo/static/js/web/predictions-91c40cda5ddf8369646ff4ec9cb81946.js","/mk-sports/app/_expo/static/js/web/private-leagues-4dc9a2e21bf03e2f198d6a9fbf9fb99f.js","/mk-sports/app/_expo/static/js/web/profile-950a6885fd916a04f616a67be6f33a3f.js","/mk-sports/app/_expo/static/js/web/recap-ba91ab372fc4cb1f623897b5c18b5537.js","/mk-sports/app/_expo/static/js/web/search-20e47cb9149d4623fd35746d80fcba23.js","/mk-sports/app/_expo/static/js/web/settings-ce49973fa3747ba905aad90212da71d6.js","/mk-sports/app/_expo/static/js/web/sign-in-c274d36d008a4f92d4d1df8df221be7b.js","/mk-sports/app/_expo/static/js/web/sports-e9278e744466edf45a8ae6df974493a4.js","/mk-sports/app/_expo/static/js/web/stats-da390c5070c1f59b673afd7aab70319b.js","/mk-sports/app/_expo/static/js/web/survivor-59f47b9f17426991ecff4aaf2fb6e820.js","/mk-sports/app/_expo/static/js/web/team-6932867c88696e3dbaf7d3af3478977b.js","/mk-sports/app/_expo/static/js/web/tennis-pick-44a7b62f6516e2c281b59f453d9f3e9f.js","/mk-sports/app/_expo/static/js/web/widget-preview-c7847fa288f83591c13507ea35b90b8b.js","/mk-sports/app/assets/assets/icon.3de11074bf7a597df591302198b78a13.png","/mk-sports/app/assets/node_modules/@expo-google-fonts/barlow-condensed/600SemiBold/BarlowCondensed_600SemiBold.6917d6f7470c1aedebcfa8c66b5c2a37.ttf","/mk-sports/app/assets/node_modules/@expo-google-fonts/barlow-condensed/800ExtraBold/BarlowCondensed_800ExtraBold.c4c21b40e657120ff6bd264de5155962.ttf","/mk-sports/app/assets/node_modules/@expo-google-fonts/barlow-condensed/800ExtraBold_Italic/BarlowCondensed_800ExtraBold_Italic.789b77fd7ccff4079bc230485b366a0d.ttf","/mk-sports/app/assets/node_modules/@expo/vector-icons/build/vendor/react-native-vector-icons/Fonts/MaterialCommunityIcons.6e435534bd35da5fef04168860a9b8fa.ttf","/mk-sports/app/assets/node_modules/expo-router/assets/arrow_down.017bc6ba3fc25503e5eb5e53826d48a8.png","/mk-sports/app/assets/node_modules/expo-router/assets/error.d1ea1496f9057eb392d5bbf3732a61b7.png","/mk-sports/app/assets/node_modules/expo-router/assets/file.19eeb73b9593a38f8e9f418337fc7d10.png","/mk-sports/app/assets/node_modules/expo-router/assets/forward.d8b800c443b8972542883e0b9de2bdc6.png","/mk-sports/app/assets/node_modules/expo-router/assets/pkg.ab19f4cbc543357183a20571f68380a3.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/back-icon-mask.0a328cd9c1afd0afe8e3b1ec5165b1b4.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/back-icon.35ba0eaec5a4f5ed12ca16fabeae451d.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/clear-icon.c94f6478e7ae0cdd9f15de1fcb9e5e55.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/clear-icon.c94f6478e7ae0cdd9f15de1fcb9e5e55@2x.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/clear-icon.c94f6478e7ae0cdd9f15de1fcb9e5e55@3x.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/clear-icon.c94f6478e7ae0cdd9f15de1fcb9e5e55@4x.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/close-icon.808e1b1b9b53114ec2838071a7e6daa7.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/close-icon.808e1b1b9b53114ec2838071a7e6daa7@2x.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/close-icon.808e1b1b9b53114ec2838071a7e6daa7@3x.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/close-icon.808e1b1b9b53114ec2838071a7e6daa7@4x.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/search-icon.286d67d3f74808a60a78d3ebf1a5fb57.png","/mk-sports/app/assets/node_modules/expo-router/assets/sitemap.412dd9275b6b48ad28f5e3d81bb1f626.png","/mk-sports/app/assets/node_modules/expo-router/assets/unmatched.20e71bdf79e3a97bf55fd9e164041578.png","/mk-sports/app/icons/apple-touch-icon.png","/mk-sports/app/icons/icon-192.png","/mk-sports/app/icons/icon-512.png","/mk-sports/app/icons/icon-maskable-512.png"];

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
