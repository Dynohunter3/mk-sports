// MK Sports web app: caches the app itself so it opens without a connection. Match data, predictions and photos
// are not touched here: the app keeps its own copies and decides when they're stale.
const CACHE = 'mk-app-c86a647b3332'; // the build script puts the bundle's hash here, so each release gets a fresh cache
const SCOPE = '/mk-sports/app/';
// every file of this build (scripts, fonts, icons), listed by the build script: on the first visit they load before
// this worker is in charge, so they are fetched again here to make the next start work offline
const PRECACHE = ["/mk-sports/app/_expo/static/js/web/[id]-09a8a61ce0f38c0fa4ba8c8e48b3c4da.js","/mk-sports/app/_expo/static/js/web/[id]-0ab2bfc5c509cf014187ce722a6cbda2.js","/mk-sports/app/_expo/static/js/web/[id]-1ca79bd909bc5e969d575e0a351a08c5.js","/mk-sports/app/_expo/static/js/web/[id]-227fd2290253f3f2e8832720e5badb5b.js","/mk-sports/app/_expo/static/js/web/[id]-f3acf7f5af3d109e2f7934e5050dd183.js","/mk-sports/app/_expo/static/js/web/__common-81f15f52a4794806e3bf8fe48a8fc039.js","/mk-sports/app/_expo/static/js/web/__expo-metro-runtime-8c088df87a31e4e6accd81c554ec290d.js","/mk-sports/app/_expo/static/js/web/_layout-7292fa99375987bccedd26d71c8c6823.js","/mk-sports/app/_expo/static/js/web/_layout-8e76ba988c39a1f9aab5e6978d1c23f9.js","/mk-sports/app/_expo/static/js/web/accuracy-6f8fae3268ce55e118e4b126d64ba88b.js","/mk-sports/app/_expo/static/js/web/f1-pick-ae53f53fea3067d4bded5a1f9ed94c63.js","/mk-sports/app/_expo/static/js/web/handler-9fe74906fe0efb1dcba82b5697b00696.js","/mk-sports/app/_expo/static/js/web/index-7c75c698b1fa3af3c35db6192686df49.js","/mk-sports/app/_expo/static/js/web/index-91b9d86340cae8a8f3fd20daca8faaa6.js","/mk-sports/app/_expo/static/js/web/index-ad29ac9995435855dc5eb7c137d5df90.js","/mk-sports/app/_expo/static/js/web/index-ae3d0c90789b5262d2ec01bd0956a4e6.js","/mk-sports/app/_expo/static/js/web/leaderboard-a45c4be5a9856df8cd52396ccba5dbda.js","/mk-sports/app/_expo/static/js/web/news-50657956bb74a7d2d9067804b566a27a.js","/mk-sports/app/_expo/static/js/web/onboarding-e2664f594d994fda10d73276a2a9605f.js","/mk-sports/app/_expo/static/js/web/pl-2099acb506e9d4638e75a2fb2d74331f.js","/mk-sports/app/_expo/static/js/web/play-013989dc4d2d0beeb49cf7fcd46ac6d7.js","/mk-sports/app/_expo/static/js/web/predictions-91c40cda5ddf8369646ff4ec9cb81946.js","/mk-sports/app/_expo/static/js/web/private-leagues-b802429601d0fd67d55a363f57db7b68.js","/mk-sports/app/_expo/static/js/web/profile-950a6885fd916a04f616a67be6f33a3f.js","/mk-sports/app/_expo/static/js/web/recap-ba91ab372fc4cb1f623897b5c18b5537.js","/mk-sports/app/_expo/static/js/web/search-11d1cbc7d9bf2bb7ef3b9789d841c217.js","/mk-sports/app/_expo/static/js/web/settings-6fd815adb6c33d4e5795496667d0d1b7.js","/mk-sports/app/_expo/static/js/web/sign-in-a75bbbe3f88344ce9194a347a4c46175.js","/mk-sports/app/_expo/static/js/web/sports-307481d8903a18ccce11ca424a762ff9.js","/mk-sports/app/_expo/static/js/web/stats-fa80a459fb60f1c82d07df2dfe06500a.js","/mk-sports/app/_expo/static/js/web/survivor-3238dbbe3310bfecf9505cbb8ef8d164.js","/mk-sports/app/_expo/static/js/web/team-18759b9c86c0a4e27b8fcf71b6d358b3.js","/mk-sports/app/_expo/static/js/web/tennis-pick-44a7b62f6516e2c281b59f453d9f3e9f.js","/mk-sports/app/_expo/static/js/web/widget-preview-99f2213f0a822a06222f9af10819d47f.js","/mk-sports/app/assets/assets/icon.3de11074bf7a597df591302198b78a13.png","/mk-sports/app/assets/node_modules/@expo-google-fonts/barlow-condensed/600SemiBold/BarlowCondensed_600SemiBold.6917d6f7470c1aedebcfa8c66b5c2a37.ttf","/mk-sports/app/assets/node_modules/@expo-google-fonts/barlow-condensed/800ExtraBold/BarlowCondensed_800ExtraBold.c4c21b40e657120ff6bd264de5155962.ttf","/mk-sports/app/assets/node_modules/@expo-google-fonts/barlow-condensed/800ExtraBold_Italic/BarlowCondensed_800ExtraBold_Italic.789b77fd7ccff4079bc230485b366a0d.ttf","/mk-sports/app/assets/node_modules/@expo/vector-icons/build/vendor/react-native-vector-icons/Fonts/MaterialCommunityIcons.6e435534bd35da5fef04168860a9b8fa.ttf","/mk-sports/app/assets/node_modules/expo-router/assets/arrow_down.017bc6ba3fc25503e5eb5e53826d48a8.png","/mk-sports/app/assets/node_modules/expo-router/assets/error.d1ea1496f9057eb392d5bbf3732a61b7.png","/mk-sports/app/assets/node_modules/expo-router/assets/file.19eeb73b9593a38f8e9f418337fc7d10.png","/mk-sports/app/assets/node_modules/expo-router/assets/forward.d8b800c443b8972542883e0b9de2bdc6.png","/mk-sports/app/assets/node_modules/expo-router/assets/pkg.ab19f4cbc543357183a20571f68380a3.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/back-icon-mask.0a328cd9c1afd0afe8e3b1ec5165b1b4.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/back-icon.35ba0eaec5a4f5ed12ca16fabeae451d.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/clear-icon.c94f6478e7ae0cdd9f15de1fcb9e5e55.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/clear-icon.c94f6478e7ae0cdd9f15de1fcb9e5e55@2x.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/clear-icon.c94f6478e7ae0cdd9f15de1fcb9e5e55@3x.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/clear-icon.c94f6478e7ae0cdd9f15de1fcb9e5e55@4x.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/close-icon.808e1b1b9b53114ec2838071a7e6daa7.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/close-icon.808e1b1b9b53114ec2838071a7e6daa7@2x.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/close-icon.808e1b1b9b53114ec2838071a7e6daa7@3x.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/close-icon.808e1b1b9b53114ec2838071a7e6daa7@4x.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/search-icon.286d67d3f74808a60a78d3ebf1a5fb57.png","/mk-sports/app/assets/node_modules/expo-router/assets/sitemap.412dd9275b6b48ad28f5e3d81bb1f626.png","/mk-sports/app/assets/node_modules/expo-router/assets/unmatched.20e71bdf79e3a97bf55fd9e164041578.png","/mk-sports/app/icons/apple-touch-icon.png","/mk-sports/app/icons/icon-192.png","/mk-sports/app/icons/icon-512.png","/mk-sports/app/icons/icon-maskable-512.png"];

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
