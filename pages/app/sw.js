// MK Sports web app: caches the app itself so it opens without a connection. Match data, predictions and photos
// are not touched here: the app keeps its own copies and decides when they're stale.
const CACHE = 'mk-app-e1e95ba0acb8'; // the build script puts the bundle's hash here, so each release gets a fresh cache
const SCOPE = '/mk-sports/app/';
// every file of this build (scripts, fonts, icons), listed by the build script: on the first visit they load before
// this worker is in charge, so they are fetched again here to make the next start work offline
const PRECACHE = ["/mk-sports/app/_expo/static/js/web/[id]-4201a0b25721d20b4eed4f4a81ce5fbf.js","/mk-sports/app/_expo/static/js/web/[id]-5a26e76f2d0e5ecbbb0de301c6feee01.js","/mk-sports/app/_expo/static/js/web/[id]-ad5b42185e7a5ae5d138f9d5dfdc408d.js","/mk-sports/app/_expo/static/js/web/[id]-b88f6ee4800c0cff90270e2cf0d6d720.js","/mk-sports/app/_expo/static/js/web/[id]-f389f1a6f194cbd22d5e4fbd1b68a341.js","/mk-sports/app/_expo/static/js/web/__common-bd0d5a6c1036a0e48b210da3713a1fd5.js","/mk-sports/app/_expo/static/js/web/__expo-metro-runtime-8c088df87a31e4e6accd81c554ec290d.js","/mk-sports/app/_expo/static/js/web/_layout-8e76ba988c39a1f9aab5e6978d1c23f9.js","/mk-sports/app/_expo/static/js/web/_layout-93f3aa9d8b57d9a0b6f9e2d7f0faf27b.js","/mk-sports/app/_expo/static/js/web/accuracy-912750707ee2309da122d48ff5256b18.js","/mk-sports/app/_expo/static/js/web/f1-pick-ae53f53fea3067d4bded5a1f9ed94c63.js","/mk-sports/app/_expo/static/js/web/handler-3237cbfd794b0f9c96137d50c2cbf503.js","/mk-sports/app/_expo/static/js/web/index-243c84c4b5682ffff8729c4b736ed0c0.js","/mk-sports/app/_expo/static/js/web/index-ae3d0c90789b5262d2ec01bd0956a4e6.js","/mk-sports/app/_expo/static/js/web/index-c413a1ca02e3e9f8f58a45f47986b3cc.js","/mk-sports/app/_expo/static/js/web/index-ff7abfe175a74c218f7b75db7cdf1848.js","/mk-sports/app/_expo/static/js/web/leaderboard-2a07803879ec77fdd99e435b54f8df90.js","/mk-sports/app/_expo/static/js/web/news-50657956bb74a7d2d9067804b566a27a.js","/mk-sports/app/_expo/static/js/web/onboarding-507d8d21fdbbf28d73b9be58a93ebcc4.js","/mk-sports/app/_expo/static/js/web/pl-2099acb506e9d4638e75a2fb2d74331f.js","/mk-sports/app/_expo/static/js/web/play-6f5c73065ce6e0527c00ed393cc91287.js","/mk-sports/app/_expo/static/js/web/predictions-a39e18a8f46288be4ad7132fcbfecc13.js","/mk-sports/app/_expo/static/js/web/private-leagues-e87af5154c02272db2b92fa16fac63be.js","/mk-sports/app/_expo/static/js/web/profile-950a6885fd916a04f616a67be6f33a3f.js","/mk-sports/app/_expo/static/js/web/recap-73971a7c6ce427a98aa3d336a842ac73.js","/mk-sports/app/_expo/static/js/web/search-c05dabc6cc083c19bc8feba0c385dfe0.js","/mk-sports/app/_expo/static/js/web/settings-3154c78cd3741899f5378242d6e45cb0.js","/mk-sports/app/_expo/static/js/web/sign-in-04ff5074cca81dbc1d41c7faca6ab832.js","/mk-sports/app/_expo/static/js/web/sports-e9278e744466edf45a8ae6df974493a4.js","/mk-sports/app/_expo/static/js/web/stats-da390c5070c1f59b673afd7aab70319b.js","/mk-sports/app/_expo/static/js/web/survivor-a15ffd6fd8a9be9ece1a9c51f1761ed3.js","/mk-sports/app/_expo/static/js/web/team-6932867c88696e3dbaf7d3af3478977b.js","/mk-sports/app/_expo/static/js/web/tennis-pick-44a7b62f6516e2c281b59f453d9f3e9f.js","/mk-sports/app/_expo/static/js/web/widget-preview-fcf98fd4c7e5329abb4cb09ee61640b4.js","/mk-sports/app/assets/assets/icon.3de11074bf7a597df591302198b78a13.png","/mk-sports/app/assets/node_modules/@expo-google-fonts/barlow-condensed/600SemiBold/BarlowCondensed_600SemiBold.6917d6f7470c1aedebcfa8c66b5c2a37.ttf","/mk-sports/app/assets/node_modules/@expo-google-fonts/barlow-condensed/800ExtraBold/BarlowCondensed_800ExtraBold.c4c21b40e657120ff6bd264de5155962.ttf","/mk-sports/app/assets/node_modules/@expo-google-fonts/barlow-condensed/800ExtraBold_Italic/BarlowCondensed_800ExtraBold_Italic.789b77fd7ccff4079bc230485b366a0d.ttf","/mk-sports/app/assets/node_modules/@expo/vector-icons/build/vendor/react-native-vector-icons/Fonts/MaterialCommunityIcons.6e435534bd35da5fef04168860a9b8fa.ttf","/mk-sports/app/assets/node_modules/expo-router/assets/arrow_down.017bc6ba3fc25503e5eb5e53826d48a8.png","/mk-sports/app/assets/node_modules/expo-router/assets/error.d1ea1496f9057eb392d5bbf3732a61b7.png","/mk-sports/app/assets/node_modules/expo-router/assets/file.19eeb73b9593a38f8e9f418337fc7d10.png","/mk-sports/app/assets/node_modules/expo-router/assets/forward.d8b800c443b8972542883e0b9de2bdc6.png","/mk-sports/app/assets/node_modules/expo-router/assets/pkg.ab19f4cbc543357183a20571f68380a3.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/back-icon-mask.0a328cd9c1afd0afe8e3b1ec5165b1b4.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/back-icon.35ba0eaec5a4f5ed12ca16fabeae451d.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/clear-icon.c94f6478e7ae0cdd9f15de1fcb9e5e55.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/clear-icon.c94f6478e7ae0cdd9f15de1fcb9e5e55@2x.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/clear-icon.c94f6478e7ae0cdd9f15de1fcb9e5e55@3x.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/clear-icon.c94f6478e7ae0cdd9f15de1fcb9e5e55@4x.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/close-icon.808e1b1b9b53114ec2838071a7e6daa7.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/close-icon.808e1b1b9b53114ec2838071a7e6daa7@2x.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/close-icon.808e1b1b9b53114ec2838071a7e6daa7@3x.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/close-icon.808e1b1b9b53114ec2838071a7e6daa7@4x.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/search-icon.286d67d3f74808a60a78d3ebf1a5fb57.png","/mk-sports/app/assets/node_modules/expo-router/assets/sitemap.412dd9275b6b48ad28f5e3d81bb1f626.png","/mk-sports/app/assets/node_modules/expo-router/assets/unmatched.20e71bdf79e3a97bf55fd9e164041578.png","/mk-sports/app/icons/apple-touch-icon.png","/mk-sports/app/icons/icon-192.png","/mk-sports/app/icons/icon-512.png","/mk-sports/app/icons/icon-maskable-512.png"];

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
