// MK Sports web app: caches the app itself so it opens without a connection. Match data, predictions and photos
// are not touched here: the app keeps its own copies and decides when they're stale.
const CACHE = 'mk-app-3d79c283d4df'; // the build script puts the bundle's hash here, so each release gets a fresh cache
const SCOPE = '/mk-sports/app/';
// every file of this build (scripts, fonts, icons), listed by the build script: on the first visit they load before
// this worker is in charge, so they are fetched again here to make the next start work offline
const PRECACHE = ["/mk-sports/app/_expo/static/js/web/[id]-176fedcb3888905419c8f2c702d6daba.js","/mk-sports/app/_expo/static/js/web/[id]-69d22da9d111164ac1897b17deadb7ac.js","/mk-sports/app/_expo/static/js/web/[id]-6b7bed150bf2d7d8bca0630d5517048d.js","/mk-sports/app/_expo/static/js/web/[id]-6f03fc254d4dfd4c565b05aa95880f1a.js","/mk-sports/app/_expo/static/js/web/[id]-eae91a48a9d9b3ff7aa93ffa431f496c.js","/mk-sports/app/_expo/static/js/web/__common-d4f1c3aa081e3dffa5d6317d581c58e9.js","/mk-sports/app/_expo/static/js/web/__expo-metro-runtime-8c088df87a31e4e6accd81c554ec290d.js","/mk-sports/app/_expo/static/js/web/_layout-498ebadb36d9a2dfeab7acf7ebee914c.js","/mk-sports/app/_expo/static/js/web/_layout-c61ff43c3c94c8c036cf85c842f3201b.js","/mk-sports/app/_expo/static/js/web/accuracy-9e389c8405a15336cb196e135d95bf8f.js","/mk-sports/app/_expo/static/js/web/f1-pick-1c7fa490a2ab4f9c35eb2e7d0b965dd1.js","/mk-sports/app/_expo/static/js/web/handler-04efac0cf2dd0c5dc149d52d3e350645.js","/mk-sports/app/_expo/static/js/web/index-3013a97cbfe6cbefb8b81b23548b2213.js","/mk-sports/app/_expo/static/js/web/index-4c42086fb03d728a08a6cb9fe8414fe5.js","/mk-sports/app/_expo/static/js/web/index-6c2f14f258640ffadfdab2374487b4e2.js","/mk-sports/app/_expo/static/js/web/index-fe428f81821fff052951a0f084cfd4de.js","/mk-sports/app/_expo/static/js/web/leaderboard-ae5a80d3bdee33f0079f28f3bcae52d0.js","/mk-sports/app/_expo/static/js/web/news-78b84805641efaecd50d81c32dd505e7.js","/mk-sports/app/_expo/static/js/web/onboarding-6e9524bd6fa6a8307e8b73e78dd7b996.js","/mk-sports/app/_expo/static/js/web/pl-74d5c2501a13dac60239ae1bd90401ad.js","/mk-sports/app/_expo/static/js/web/play-d4b312df6eaefdd89ed46e38e2649958.js","/mk-sports/app/_expo/static/js/web/predictions-99505868a01052ce6355222295205f20.js","/mk-sports/app/_expo/static/js/web/private-leagues-e6e19c160efc89faadb5deeb432729b4.js","/mk-sports/app/_expo/static/js/web/profile-0fc3080a8c0ec0538cf1168be5efc1e3.js","/mk-sports/app/_expo/static/js/web/recap-ebce8c82e7af28fdf59666fd5de0346b.js","/mk-sports/app/_expo/static/js/web/search-01fcf8f22fdcf46dfe73dadfdc627f5e.js","/mk-sports/app/_expo/static/js/web/settings-dc7119a60f2e6c3760ea34763b7a31ec.js","/mk-sports/app/_expo/static/js/web/sign-in-16ec8911b7baa8e38e1591258786e4a5.js","/mk-sports/app/_expo/static/js/web/sports-50f9982988c667af81d05363e2f784f9.js","/mk-sports/app/_expo/static/js/web/stats-42a72ee4f6fc6e294ad1a7ca64f4509b.js","/mk-sports/app/_expo/static/js/web/team-758576dc23616846ff890e0d332f4345.js","/mk-sports/app/_expo/static/js/web/tennis-pick-5bdb1cd2e9002b4d120efc7158ea18e0.js","/mk-sports/app/assets/assets/icon.3de11074bf7a597df591302198b78a13.png","/mk-sports/app/assets/node_modules/@expo-google-fonts/barlow-condensed/600SemiBold/BarlowCondensed_600SemiBold.6917d6f7470c1aedebcfa8c66b5c2a37.ttf","/mk-sports/app/assets/node_modules/@expo-google-fonts/barlow-condensed/800ExtraBold/BarlowCondensed_800ExtraBold.c4c21b40e657120ff6bd264de5155962.ttf","/mk-sports/app/assets/node_modules/@expo-google-fonts/barlow-condensed/800ExtraBold_Italic/BarlowCondensed_800ExtraBold_Italic.789b77fd7ccff4079bc230485b366a0d.ttf","/mk-sports/app/assets/node_modules/@expo/vector-icons/build/vendor/react-native-vector-icons/Fonts/MaterialCommunityIcons.6e435534bd35da5fef04168860a9b8fa.ttf","/mk-sports/app/assets/node_modules/expo-router/assets/arrow_down.017bc6ba3fc25503e5eb5e53826d48a8.png","/mk-sports/app/assets/node_modules/expo-router/assets/error.d1ea1496f9057eb392d5bbf3732a61b7.png","/mk-sports/app/assets/node_modules/expo-router/assets/file.19eeb73b9593a38f8e9f418337fc7d10.png","/mk-sports/app/assets/node_modules/expo-router/assets/forward.d8b800c443b8972542883e0b9de2bdc6.png","/mk-sports/app/assets/node_modules/expo-router/assets/pkg.ab19f4cbc543357183a20571f68380a3.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/back-icon-mask.0a328cd9c1afd0afe8e3b1ec5165b1b4.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/back-icon.35ba0eaec5a4f5ed12ca16fabeae451d.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/clear-icon.c94f6478e7ae0cdd9f15de1fcb9e5e55.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/clear-icon.c94f6478e7ae0cdd9f15de1fcb9e5e55@2x.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/clear-icon.c94f6478e7ae0cdd9f15de1fcb9e5e55@3x.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/clear-icon.c94f6478e7ae0cdd9f15de1fcb9e5e55@4x.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/close-icon.808e1b1b9b53114ec2838071a7e6daa7.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/close-icon.808e1b1b9b53114ec2838071a7e6daa7@2x.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/close-icon.808e1b1b9b53114ec2838071a7e6daa7@3x.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/close-icon.808e1b1b9b53114ec2838071a7e6daa7@4x.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/search-icon.286d67d3f74808a60a78d3ebf1a5fb57.png","/mk-sports/app/assets/node_modules/expo-router/assets/sitemap.412dd9275b6b48ad28f5e3d81bb1f626.png","/mk-sports/app/assets/node_modules/expo-router/assets/unmatched.20e71bdf79e3a97bf55fd9e164041578.png","/mk-sports/app/icons/apple-touch-icon.png","/mk-sports/app/icons/icon-192.png","/mk-sports/app/icons/icon-512.png","/mk-sports/app/icons/icon-maskable-512.png"];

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
