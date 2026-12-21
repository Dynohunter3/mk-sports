// MK Sports web app: caches the app itself so it opens without a connection. Match data, predictions and photos
// are not touched here: the app keeps its own copies and decides when they're stale.
const CACHE = 'mk-app-5b4596053adb'; // the build script puts the bundle's hash here, so each release gets a fresh cache
const SCOPE = '/mk-sports/app/';
// every file of this build (scripts, fonts, icons), listed by the build script: on the first visit they load before
// this worker is in charge, so they are fetched again here to make the next start work offline
const PRECACHE = ["/mk-sports/app/_expo/static/js/web/[id]-30b2bc0c8885d39770f2bf7a1ca720d4.js","/mk-sports/app/_expo/static/js/web/[id]-44f7493bdda9c919961762829bc16698.js","/mk-sports/app/_expo/static/js/web/[id]-6fb06c396be888471c26762a4484e5a2.js","/mk-sports/app/_expo/static/js/web/[id]-8077f34d7232c31d08407b50ad6200e3.js","/mk-sports/app/_expo/static/js/web/[id]-f705919fd2e74eb235c04aa322302a81.js","/mk-sports/app/_expo/static/js/web/__common-baaedc35be750f1fa055311f976e88a4.js","/mk-sports/app/_expo/static/js/web/__expo-metro-runtime-8c088df87a31e4e6accd81c554ec290d.js","/mk-sports/app/_expo/static/js/web/_layout-12ae91c0c446eedabeaddf75471ac0ee.js","/mk-sports/app/_expo/static/js/web/_layout-50cb77d8383c59cca22eabb22632f3f3.js","/mk-sports/app/_expo/static/js/web/accuracy-9442908b758a0e9ab7781e2958ffc2a5.js","/mk-sports/app/_expo/static/js/web/alerts-check-556c0b07a31591e7237243b4a14cefd2.js","/mk-sports/app/_expo/static/js/web/f1-pick-11389f988aaac7e4a788d4d804c32f14.js","/mk-sports/app/_expo/static/js/web/handler-123f29fda1f4ec2096338a4e509614d1.js","/mk-sports/app/_expo/static/js/web/index-1fe528f4cb9ff7804e3e9df6340559c5.js","/mk-sports/app/_expo/static/js/web/index-ab793d8d290ad562a87caa38c21c0697.js","/mk-sports/app/_expo/static/js/web/index-b00ba47a05d2b3d6041c351afdf200db.js","/mk-sports/app/_expo/static/js/web/index-c633a43127e7aa859ef2751de916eeb7.js","/mk-sports/app/_expo/static/js/web/leaderboard-91ff43777ffdef018d3429b129f04ef1.js","/mk-sports/app/_expo/static/js/web/news-1e3c294c284548f44e6046f605c1a976.js","/mk-sports/app/_expo/static/js/web/onboarding-288cf262e08b86ee47a27afbbb26b4a4.js","/mk-sports/app/_expo/static/js/web/pl-6ac3eb55194bc0d8460cb3604518a251.js","/mk-sports/app/_expo/static/js/web/play-d07ed30d34a94fa28726490b6a070180.js","/mk-sports/app/_expo/static/js/web/predictions-2cd387dbd8cec6e5408a9cc9b7ca14b0.js","/mk-sports/app/_expo/static/js/web/private-leagues-c3b9a1341e5a22ab0915e7b547bacfd3.js","/mk-sports/app/_expo/static/js/web/profile-cadcebcaefcb2c2ea1f75f780cd81bc0.js","/mk-sports/app/_expo/static/js/web/recap-e23746090688143f0f5898125514756a.js","/mk-sports/app/_expo/static/js/web/search-961b8371797a9e055e8bfb889e53f2b0.js","/mk-sports/app/_expo/static/js/web/settings-7a98920d021be1b48a7ce657294e360d.js","/mk-sports/app/_expo/static/js/web/sign-in-675e6f5e626e856335502639f908e996.js","/mk-sports/app/_expo/static/js/web/sports-81fcedabebf0490b11ae36214d30506a.js","/mk-sports/app/_expo/static/js/web/stats-568bcd9dac128778551c218639e85830.js","/mk-sports/app/_expo/static/js/web/survivor-b5bf2d5dff83cc012d7ec6716767cdb2.js","/mk-sports/app/_expo/static/js/web/team-b3f71b08c0845c700b9f33c878b37acf.js","/mk-sports/app/_expo/static/js/web/tennis-pick-466e40e0524208811b6e17e03468ce70.js","/mk-sports/app/_expo/static/js/web/widget-preview-1e72e29b2ecf25347eb34b2d0c72f638.js","/mk-sports/app/assets/assets/icon.3de11074bf7a597df591302198b78a13.png","/mk-sports/app/assets/node_modules/@expo-google-fonts/barlow-condensed/600SemiBold/BarlowCondensed_600SemiBold.6917d6f7470c1aedebcfa8c66b5c2a37.ttf","/mk-sports/app/assets/node_modules/@expo-google-fonts/barlow-condensed/800ExtraBold/BarlowCondensed_800ExtraBold.c4c21b40e657120ff6bd264de5155962.ttf","/mk-sports/app/assets/node_modules/@expo-google-fonts/barlow-condensed/800ExtraBold_Italic/BarlowCondensed_800ExtraBold_Italic.789b77fd7ccff4079bc230485b366a0d.ttf","/mk-sports/app/assets/node_modules/@expo-google-fonts/figtree/400Regular/Figtree_400Regular.fde4a0ff6b61f88efd09f91f41c9a6da.ttf","/mk-sports/app/assets/node_modules/@expo-google-fonts/figtree/500Medium/Figtree_500Medium.0493473149844cee7b601ff24ef1479d.ttf","/mk-sports/app/assets/node_modules/@expo-google-fonts/figtree/600SemiBold/Figtree_600SemiBold.0aea8911a39371620ecd59ab2a49e642.ttf","/mk-sports/app/assets/node_modules/@expo-google-fonts/figtree/700Bold/Figtree_700Bold.c35c3ee5c1bab1acfe1e0d71549dd501.ttf","/mk-sports/app/assets/node_modules/@expo-google-fonts/figtree/800ExtraBold/Figtree_800ExtraBold.2960d6e099892183db5484444ed152c0.ttf","/mk-sports/app/assets/node_modules/@expo/vector-icons/build/vendor/react-native-vector-icons/Fonts/MaterialCommunityIcons.6e435534bd35da5fef04168860a9b8fa.ttf","/mk-sports/app/assets/node_modules/expo-router/assets/arrow_down.017bc6ba3fc25503e5eb5e53826d48a8.png","/mk-sports/app/assets/node_modules/expo-router/assets/error.d1ea1496f9057eb392d5bbf3732a61b7.png","/mk-sports/app/assets/node_modules/expo-router/assets/file.19eeb73b9593a38f8e9f418337fc7d10.png","/mk-sports/app/assets/node_modules/expo-router/assets/forward.d8b800c443b8972542883e0b9de2bdc6.png","/mk-sports/app/assets/node_modules/expo-router/assets/pkg.ab19f4cbc543357183a20571f68380a3.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/back-icon-mask.0a328cd9c1afd0afe8e3b1ec5165b1b4.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/back-icon.35ba0eaec5a4f5ed12ca16fabeae451d.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/clear-icon.c94f6478e7ae0cdd9f15de1fcb9e5e55.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/clear-icon.c94f6478e7ae0cdd9f15de1fcb9e5e55@2x.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/clear-icon.c94f6478e7ae0cdd9f15de1fcb9e5e55@3x.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/clear-icon.c94f6478e7ae0cdd9f15de1fcb9e5e55@4x.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/close-icon.808e1b1b9b53114ec2838071a7e6daa7.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/close-icon.808e1b1b9b53114ec2838071a7e6daa7@2x.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/close-icon.808e1b1b9b53114ec2838071a7e6daa7@3x.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/close-icon.808e1b1b9b53114ec2838071a7e6daa7@4x.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/search-icon.286d67d3f74808a60a78d3ebf1a5fb57.png","/mk-sports/app/assets/node_modules/expo-router/assets/sitemap.412dd9275b6b48ad28f5e3d81bb1f626.png","/mk-sports/app/assets/node_modules/expo-router/assets/unmatched.20e71bdf79e3a97bf55fd9e164041578.png","/mk-sports/app/icons/apple-touch-icon.png","/mk-sports/app/icons/icon-192.png","/mk-sports/app/icons/icon-512.png","/mk-sports/app/icons/icon-maskable-512.png"];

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
