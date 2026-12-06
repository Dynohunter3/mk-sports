// MK Sports web app: caches the app itself so it opens without a connection. Match data, predictions and photos
// are not touched here: the app keeps its own copies and decides when they're stale.
const CACHE = 'mk-app-231456509f1f'; // the build script puts the bundle's hash here, so each release gets a fresh cache
const SCOPE = '/mk-sports/app/';
// every file of this build (scripts, fonts, icons), listed by the build script: on the first visit they load before
// this worker is in charge, so they are fetched again here to make the next start work offline
const PRECACHE = ["/mk-sports/app/_expo/static/js/web/[id]-49a06d7c74b0e9cb918adde33f824de5.js","/mk-sports/app/_expo/static/js/web/[id]-51dcc7827c7284e90b512c12a97a8a51.js","/mk-sports/app/_expo/static/js/web/[id]-86ee91fd22d23e3848fc1082cb91093e.js","/mk-sports/app/_expo/static/js/web/[id]-923e6c9b88254d7959674765a73df677.js","/mk-sports/app/_expo/static/js/web/[id]-fab4fdf4af6df858488cc1b400a6cff9.js","/mk-sports/app/_expo/static/js/web/__common-3af0410e4a217dae39b3684d8a486e5a.js","/mk-sports/app/_expo/static/js/web/__expo-metro-runtime-8c088df87a31e4e6accd81c554ec290d.js","/mk-sports/app/_expo/static/js/web/_layout-70a3120d1945cacf5d693eb784a10359.js","/mk-sports/app/_expo/static/js/web/_layout-d37c3cdcd10aa83459cae397a579775a.js","/mk-sports/app/_expo/static/js/web/accuracy-f3f37b06493e5e9d64732a09afdfa706.js","/mk-sports/app/_expo/static/js/web/f1-pick-8b1c45c70db472839e640888672de6ad.js","/mk-sports/app/_expo/static/js/web/handler-c29f094c98e798f23b04899f48347b07.js","/mk-sports/app/_expo/static/js/web/index-1d010d4dbfa4b3a7899f46ad75c2d0dc.js","/mk-sports/app/_expo/static/js/web/index-742119b1f4dfad9a546d558d9e173812.js","/mk-sports/app/_expo/static/js/web/index-d765e3dc5e17f12b875f1431545c95e1.js","/mk-sports/app/_expo/static/js/web/index-fe58336988a299f537787616ff985e99.js","/mk-sports/app/_expo/static/js/web/leaderboard-353e1738f827315340c24216ab8ff1b2.js","/mk-sports/app/_expo/static/js/web/news-3c7b60f84c71f1b9ee0ee92bcaa4f9fe.js","/mk-sports/app/_expo/static/js/web/onboarding-0250eccefa0a4210bf2baf22881cfd0a.js","/mk-sports/app/_expo/static/js/web/pl-fc507a6569ab6e8c54f98bca81ce9ebf.js","/mk-sports/app/_expo/static/js/web/play-8863ee23cd3ee841a16b4466eff52eed.js","/mk-sports/app/_expo/static/js/web/predictions-9998743e7171ecf533a70e44f96d7e54.js","/mk-sports/app/_expo/static/js/web/private-leagues-f2ad15613edfb8c53c9e7a547fc58dd1.js","/mk-sports/app/_expo/static/js/web/profile-fc1ba90e54b5dda40c8940e7f1e530fb.js","/mk-sports/app/_expo/static/js/web/recap-ee3d3545755f24efc08cc6ffa1ebb99b.js","/mk-sports/app/_expo/static/js/web/search-b3e34ca887a5102264d9edb43373735e.js","/mk-sports/app/_expo/static/js/web/settings-d73177bc8d12d257c46f7f815ddfad36.js","/mk-sports/app/_expo/static/js/web/sign-in-14fd234fccae5c0a4171e849f5b20929.js","/mk-sports/app/_expo/static/js/web/sports-48e9aa6458d1f9567ee6262a70d2ce51.js","/mk-sports/app/_expo/static/js/web/stats-b6da33555529ce6f9c05d622329381ae.js","/mk-sports/app/_expo/static/js/web/survivor-7c7ed9468d5f50279e3a155d8fd53abd.js","/mk-sports/app/_expo/static/js/web/team-a1a89cb4db69fdf48d3a9af799d8a02f.js","/mk-sports/app/_expo/static/js/web/tennis-pick-ddba740821d6439c283005f392293d9b.js","/mk-sports/app/assets/assets/icon.3de11074bf7a597df591302198b78a13.png","/mk-sports/app/assets/node_modules/@expo-google-fonts/barlow-condensed/600SemiBold/BarlowCondensed_600SemiBold.6917d6f7470c1aedebcfa8c66b5c2a37.ttf","/mk-sports/app/assets/node_modules/@expo-google-fonts/barlow-condensed/800ExtraBold/BarlowCondensed_800ExtraBold.c4c21b40e657120ff6bd264de5155962.ttf","/mk-sports/app/assets/node_modules/@expo-google-fonts/barlow-condensed/800ExtraBold_Italic/BarlowCondensed_800ExtraBold_Italic.789b77fd7ccff4079bc230485b366a0d.ttf","/mk-sports/app/assets/node_modules/@expo/vector-icons/build/vendor/react-native-vector-icons/Fonts/MaterialCommunityIcons.6e435534bd35da5fef04168860a9b8fa.ttf","/mk-sports/app/assets/node_modules/expo-router/assets/arrow_down.017bc6ba3fc25503e5eb5e53826d48a8.png","/mk-sports/app/assets/node_modules/expo-router/assets/error.d1ea1496f9057eb392d5bbf3732a61b7.png","/mk-sports/app/assets/node_modules/expo-router/assets/file.19eeb73b9593a38f8e9f418337fc7d10.png","/mk-sports/app/assets/node_modules/expo-router/assets/forward.d8b800c443b8972542883e0b9de2bdc6.png","/mk-sports/app/assets/node_modules/expo-router/assets/pkg.ab19f4cbc543357183a20571f68380a3.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/back-icon-mask.0a328cd9c1afd0afe8e3b1ec5165b1b4.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/back-icon.35ba0eaec5a4f5ed12ca16fabeae451d.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/clear-icon.c94f6478e7ae0cdd9f15de1fcb9e5e55.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/clear-icon.c94f6478e7ae0cdd9f15de1fcb9e5e55@2x.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/clear-icon.c94f6478e7ae0cdd9f15de1fcb9e5e55@3x.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/clear-icon.c94f6478e7ae0cdd9f15de1fcb9e5e55@4x.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/close-icon.808e1b1b9b53114ec2838071a7e6daa7.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/close-icon.808e1b1b9b53114ec2838071a7e6daa7@2x.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/close-icon.808e1b1b9b53114ec2838071a7e6daa7@3x.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/close-icon.808e1b1b9b53114ec2838071a7e6daa7@4x.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/search-icon.286d67d3f74808a60a78d3ebf1a5fb57.png","/mk-sports/app/assets/node_modules/expo-router/assets/sitemap.412dd9275b6b48ad28f5e3d81bb1f626.png","/mk-sports/app/assets/node_modules/expo-router/assets/unmatched.20e71bdf79e3a97bf55fd9e164041578.png","/mk-sports/app/icons/apple-touch-icon.png","/mk-sports/app/icons/icon-192.png","/mk-sports/app/icons/icon-512.png","/mk-sports/app/icons/icon-maskable-512.png"];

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
