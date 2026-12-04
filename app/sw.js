// MK Sports web app: caches the app itself so it opens without a connection. Match data, predictions and photos
// are not touched here: the app keeps its own copies and decides when they're stale.
const CACHE = 'mk-app-db7afbb8198b'; // the build script puts the bundle's hash here, so each release gets a fresh cache
const SCOPE = '/mk-sports/app/';
// every file of this build (scripts, fonts, icons), listed by the build script: on the first visit they load before
// this worker is in charge, so they are fetched again here to make the next start work offline
const PRECACHE = ["/mk-sports/app/_expo/static/js/web/[id]-0ac3d0742ec3bbf8bfa43a0a9bb6af1a.js","/mk-sports/app/_expo/static/js/web/[id]-11a04b03b57e22d806a09a4855156387.js","/mk-sports/app/_expo/static/js/web/[id]-9abc13d10a4fa34a1606d837bd50cf0c.js","/mk-sports/app/_expo/static/js/web/[id]-aabcb39195c12ff1b5bd6838ba00b59c.js","/mk-sports/app/_expo/static/js/web/[id]-e1f0f4c03cb1839b7dde84eb7fa4c975.js","/mk-sports/app/_expo/static/js/web/__common-2851d24bbad1fc9a69a9df0997869106.js","/mk-sports/app/_expo/static/js/web/__expo-metro-runtime-8c088df87a31e4e6accd81c554ec290d.js","/mk-sports/app/_expo/static/js/web/_layout-a0f3be6fa8033da679598c80e34c05eb.js","/mk-sports/app/_expo/static/js/web/_layout-c61ff43c3c94c8c036cf85c842f3201b.js","/mk-sports/app/_expo/static/js/web/accuracy-67fff4db36c0f29edf85610f907b6c24.js","/mk-sports/app/_expo/static/js/web/f1-pick-6c1068b42a1376fbaa3e185ccf6a9fa2.js","/mk-sports/app/_expo/static/js/web/handler-406b4a1ee054d7634c12b7479c029d08.js","/mk-sports/app/_expo/static/js/web/index-4722691c1d8bfc7c41df80ae778c8f2c.js","/mk-sports/app/_expo/static/js/web/index-8452f702a04f327558e6637b3c316698.js","/mk-sports/app/_expo/static/js/web/index-ac093df8c1d154ae917cdc81a3972be0.js","/mk-sports/app/_expo/static/js/web/index-ef118fa4baad652e5e38f53f46d8f881.js","/mk-sports/app/_expo/static/js/web/leaderboard-11b566a94ebe5a5c7ce18127813926e8.js","/mk-sports/app/_expo/static/js/web/news-78b84805641efaecd50d81c32dd505e7.js","/mk-sports/app/_expo/static/js/web/onboarding-15874eb897d252de7682b66463b7a681.js","/mk-sports/app/_expo/static/js/web/pl-74d5c2501a13dac60239ae1bd90401ad.js","/mk-sports/app/_expo/static/js/web/play-fbfa2ed584f303e56e19bc7205828967.js","/mk-sports/app/_expo/static/js/web/predictions-8a05d53da261dbcf9d9f217d7d6b477f.js","/mk-sports/app/_expo/static/js/web/private-leagues-0e97846abec75612c003973ee0ac8aae.js","/mk-sports/app/_expo/static/js/web/profile-e5211d54575be436a4d5a11c3d40b16e.js","/mk-sports/app/_expo/static/js/web/recap-ad584352188ace126cd719ebaca90eb1.js","/mk-sports/app/_expo/static/js/web/search-15f5d2c573e971341fd9a799fbc6acca.js","/mk-sports/app/_expo/static/js/web/settings-fe2fe65352173f99cce2b543a255b5be.js","/mk-sports/app/_expo/static/js/web/sign-in-307927b024731004f177801ec7c86b8a.js","/mk-sports/app/_expo/static/js/web/sports-4653e001e277fb501b9c857f463e28d6.js","/mk-sports/app/_expo/static/js/web/stats-1b396873d47769efac4910155e67f3db.js","/mk-sports/app/_expo/static/js/web/team-4b1d97bb113fce14b3637e775d5a46ab.js","/mk-sports/app/_expo/static/js/web/tennis-pick-d77a3c2eecea16f5ade807c84c76f57c.js","/mk-sports/app/assets/assets/icon.3de11074bf7a597df591302198b78a13.png","/mk-sports/app/assets/node_modules/@expo-google-fonts/barlow-condensed/600SemiBold/BarlowCondensed_600SemiBold.6917d6f7470c1aedebcfa8c66b5c2a37.ttf","/mk-sports/app/assets/node_modules/@expo-google-fonts/barlow-condensed/800ExtraBold/BarlowCondensed_800ExtraBold.c4c21b40e657120ff6bd264de5155962.ttf","/mk-sports/app/assets/node_modules/@expo-google-fonts/barlow-condensed/800ExtraBold_Italic/BarlowCondensed_800ExtraBold_Italic.789b77fd7ccff4079bc230485b366a0d.ttf","/mk-sports/app/assets/node_modules/@expo/vector-icons/build/vendor/react-native-vector-icons/Fonts/MaterialCommunityIcons.6e435534bd35da5fef04168860a9b8fa.ttf","/mk-sports/app/assets/node_modules/expo-router/assets/arrow_down.017bc6ba3fc25503e5eb5e53826d48a8.png","/mk-sports/app/assets/node_modules/expo-router/assets/error.d1ea1496f9057eb392d5bbf3732a61b7.png","/mk-sports/app/assets/node_modules/expo-router/assets/file.19eeb73b9593a38f8e9f418337fc7d10.png","/mk-sports/app/assets/node_modules/expo-router/assets/forward.d8b800c443b8972542883e0b9de2bdc6.png","/mk-sports/app/assets/node_modules/expo-router/assets/pkg.ab19f4cbc543357183a20571f68380a3.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/back-icon-mask.0a328cd9c1afd0afe8e3b1ec5165b1b4.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/back-icon.35ba0eaec5a4f5ed12ca16fabeae451d.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/clear-icon.c94f6478e7ae0cdd9f15de1fcb9e5e55.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/clear-icon.c94f6478e7ae0cdd9f15de1fcb9e5e55@2x.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/clear-icon.c94f6478e7ae0cdd9f15de1fcb9e5e55@3x.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/clear-icon.c94f6478e7ae0cdd9f15de1fcb9e5e55@4x.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/close-icon.808e1b1b9b53114ec2838071a7e6daa7.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/close-icon.808e1b1b9b53114ec2838071a7e6daa7@2x.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/close-icon.808e1b1b9b53114ec2838071a7e6daa7@3x.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/close-icon.808e1b1b9b53114ec2838071a7e6daa7@4x.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/search-icon.286d67d3f74808a60a78d3ebf1a5fb57.png","/mk-sports/app/assets/node_modules/expo-router/assets/sitemap.412dd9275b6b48ad28f5e3d81bb1f626.png","/mk-sports/app/assets/node_modules/expo-router/assets/unmatched.20e71bdf79e3a97bf55fd9e164041578.png","/mk-sports/app/icons/apple-touch-icon.png","/mk-sports/app/icons/icon-192.png","/mk-sports/app/icons/icon-512.png","/mk-sports/app/icons/icon-maskable-512.png"];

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
