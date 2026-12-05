// MK Sports web app: caches the app itself so it opens without a connection. Match data, predictions and photos
// are not touched here: the app keeps its own copies and decides when they're stale.
const CACHE = 'mk-app-e0165557175f'; // the build script puts the bundle's hash here, so each release gets a fresh cache
const SCOPE = '/mk-sports/app/';
// every file of this build (scripts, fonts, icons), listed by the build script: on the first visit they load before
// this worker is in charge, so they are fetched again here to make the next start work offline
const PRECACHE = ["/mk-sports/app/_expo/static/js/web/[id]-3b16c65391af878686c11da9bf6262c4.js","/mk-sports/app/_expo/static/js/web/[id]-3f12e98ae57c444d8944184572687570.js","/mk-sports/app/_expo/static/js/web/[id]-b970f2a9fe597f150db8232864703fa9.js","/mk-sports/app/_expo/static/js/web/[id]-c64f2bb400510ef7bff30340b65ae5cd.js","/mk-sports/app/_expo/static/js/web/[id]-ed2f4f55406445e25da4b69f957b2258.js","/mk-sports/app/_expo/static/js/web/__common-e4d8c66dcc539f493fff94b47732b446.js","/mk-sports/app/_expo/static/js/web/__expo-metro-runtime-8c088df87a31e4e6accd81c554ec290d.js","/mk-sports/app/_expo/static/js/web/_layout-100ff909a2091dbf90a6f8d9819dc845.js","/mk-sports/app/_expo/static/js/web/_layout-af9309104898c7c98940c682cfd3233a.js","/mk-sports/app/_expo/static/js/web/accuracy-22c05d357c4b40fa1d124eff0244d1f9.js","/mk-sports/app/_expo/static/js/web/f1-pick-d3db6111fd08a310e954be1f0eea791d.js","/mk-sports/app/_expo/static/js/web/handler-a08f24b2a8e85b79b2f339a8337ae2d4.js","/mk-sports/app/_expo/static/js/web/index-31dd1b3bca126a1019514fb4d52e69fb.js","/mk-sports/app/_expo/static/js/web/index-52b370c7864b5584698ac40603efa579.js","/mk-sports/app/_expo/static/js/web/index-ed931809b345c9f2dc4bbd829ca6b03d.js","/mk-sports/app/_expo/static/js/web/index-f5c58fae41d573e87fb8dcdfe823edab.js","/mk-sports/app/_expo/static/js/web/leaderboard-ed67a4d2b2d6eb2f6f0231943d3b55ef.js","/mk-sports/app/_expo/static/js/web/news-e5571ab51fd97f38fc70284a587d9aeb.js","/mk-sports/app/_expo/static/js/web/onboarding-8d5458bb87cdf4dc66b7dd597ca82be4.js","/mk-sports/app/_expo/static/js/web/pl-4400bf5f4c00e7f3e5589b3f3f507de9.js","/mk-sports/app/_expo/static/js/web/play-62058cff54abb85239e44f2b44bf7653.js","/mk-sports/app/_expo/static/js/web/predictions-b25767fba3ebd386b755c4002836d61f.js","/mk-sports/app/_expo/static/js/web/private-leagues-a34daa42bdd38bc26e3176e9d370831d.js","/mk-sports/app/_expo/static/js/web/profile-7bc11b08745226c28931bee726a006af.js","/mk-sports/app/_expo/static/js/web/recap-38cbbd6b0ddc1ef863e35a27f7d1b862.js","/mk-sports/app/_expo/static/js/web/search-d9785dc777e150e5fdc85e311e6656f0.js","/mk-sports/app/_expo/static/js/web/settings-a551f0c1282b59e94fd7f9351f9944ed.js","/mk-sports/app/_expo/static/js/web/sign-in-6ab4dd502c6ea931eff8b743e69a5fae.js","/mk-sports/app/_expo/static/js/web/sports-08b736e2984903d817ed39dcc3e2a8d5.js","/mk-sports/app/_expo/static/js/web/stats-767a0ff36ca9d73538030c1746b20337.js","/mk-sports/app/_expo/static/js/web/survivor-211554539f9792fe29b8de64db7ee2bb.js","/mk-sports/app/_expo/static/js/web/team-03e0a899770831f0a854305729e44b71.js","/mk-sports/app/_expo/static/js/web/tennis-pick-21167b46fe8296ebd25161496efdae25.js","/mk-sports/app/assets/assets/icon.3de11074bf7a597df591302198b78a13.png","/mk-sports/app/assets/node_modules/@expo-google-fonts/barlow-condensed/600SemiBold/BarlowCondensed_600SemiBold.6917d6f7470c1aedebcfa8c66b5c2a37.ttf","/mk-sports/app/assets/node_modules/@expo-google-fonts/barlow-condensed/800ExtraBold/BarlowCondensed_800ExtraBold.c4c21b40e657120ff6bd264de5155962.ttf","/mk-sports/app/assets/node_modules/@expo-google-fonts/barlow-condensed/800ExtraBold_Italic/BarlowCondensed_800ExtraBold_Italic.789b77fd7ccff4079bc230485b366a0d.ttf","/mk-sports/app/assets/node_modules/@expo/vector-icons/build/vendor/react-native-vector-icons/Fonts/MaterialCommunityIcons.6e435534bd35da5fef04168860a9b8fa.ttf","/mk-sports/app/assets/node_modules/expo-router/assets/arrow_down.017bc6ba3fc25503e5eb5e53826d48a8.png","/mk-sports/app/assets/node_modules/expo-router/assets/error.d1ea1496f9057eb392d5bbf3732a61b7.png","/mk-sports/app/assets/node_modules/expo-router/assets/file.19eeb73b9593a38f8e9f418337fc7d10.png","/mk-sports/app/assets/node_modules/expo-router/assets/forward.d8b800c443b8972542883e0b9de2bdc6.png","/mk-sports/app/assets/node_modules/expo-router/assets/pkg.ab19f4cbc543357183a20571f68380a3.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/back-icon-mask.0a328cd9c1afd0afe8e3b1ec5165b1b4.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/back-icon.35ba0eaec5a4f5ed12ca16fabeae451d.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/clear-icon.c94f6478e7ae0cdd9f15de1fcb9e5e55.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/clear-icon.c94f6478e7ae0cdd9f15de1fcb9e5e55@2x.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/clear-icon.c94f6478e7ae0cdd9f15de1fcb9e5e55@3x.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/clear-icon.c94f6478e7ae0cdd9f15de1fcb9e5e55@4x.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/close-icon.808e1b1b9b53114ec2838071a7e6daa7.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/close-icon.808e1b1b9b53114ec2838071a7e6daa7@2x.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/close-icon.808e1b1b9b53114ec2838071a7e6daa7@3x.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/close-icon.808e1b1b9b53114ec2838071a7e6daa7@4x.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/search-icon.286d67d3f74808a60a78d3ebf1a5fb57.png","/mk-sports/app/assets/node_modules/expo-router/assets/sitemap.412dd9275b6b48ad28f5e3d81bb1f626.png","/mk-sports/app/assets/node_modules/expo-router/assets/unmatched.20e71bdf79e3a97bf55fd9e164041578.png","/mk-sports/app/icons/apple-touch-icon.png","/mk-sports/app/icons/icon-192.png","/mk-sports/app/icons/icon-512.png","/mk-sports/app/icons/icon-maskable-512.png"];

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
