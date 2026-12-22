// MK Sports web app: caches the app itself so it opens without a connection. Match data, predictions and photos
// are not touched here: the app keeps its own copies and decides when they're stale.
const CACHE = 'mk-app-c8b6033e095c'; // the build script puts the bundle's hash here, so each release gets a fresh cache
const SCOPE = '/mk-sports/app/';
// every file of this build (scripts, fonts, icons), listed by the build script: on the first visit they load before
// this worker is in charge, so they are fetched again here to make the next start work offline
const PRECACHE = ["/mk-sports/app/_expo/static/js/web/[id]-0e71d817d085d12dabf3d66ba10d28dd.js","/mk-sports/app/_expo/static/js/web/[id]-27fdffdf58ef4e826af52521454611d6.js","/mk-sports/app/_expo/static/js/web/[id]-66d1c63c5dd54215d93c036a2ea2a858.js","/mk-sports/app/_expo/static/js/web/[id]-a1ab6335bbe8179730853c2dfee90ff5.js","/mk-sports/app/_expo/static/js/web/[id]-fb3d938a033c25585daac36c5279cba6.js","/mk-sports/app/_expo/static/js/web/__common-965a42adaa32824b96938fce2d256c15.js","/mk-sports/app/_expo/static/js/web/__expo-metro-runtime-8c088df87a31e4e6accd81c554ec290d.js","/mk-sports/app/_expo/static/js/web/_layout-4acb4e9f05803f6b5bf5600b91dd4458.js","/mk-sports/app/_expo/static/js/web/_layout-dc2a746777fede85038814f9e7013229.js","/mk-sports/app/_expo/static/js/web/accuracy-ec03c79f657293ff089b5b7f188b8889.js","/mk-sports/app/_expo/static/js/web/alerts-check-54c88976d9390ed79e404bccda6c1bc3.js","/mk-sports/app/_expo/static/js/web/f1-pick-ad84f89935bd7cfe7fe4f9617828689b.js","/mk-sports/app/_expo/static/js/web/handler-123f29fda1f4ec2096338a4e509614d1.js","/mk-sports/app/_expo/static/js/web/index-08ef60b24038a8c0217f68babfd801c0.js","/mk-sports/app/_expo/static/js/web/index-5df69c56829073c945ff7e839becf64c.js","/mk-sports/app/_expo/static/js/web/index-bdfa707577684f3720c417a4cb7415f5.js","/mk-sports/app/_expo/static/js/web/index-e0417637d9c49d068a4285ea34bb0dac.js","/mk-sports/app/_expo/static/js/web/leaderboard-b35065565a6978e3fef426e8613c7b3d.js","/mk-sports/app/_expo/static/js/web/news-6ab5f18d39b5cc01d89797d6e2416e04.js","/mk-sports/app/_expo/static/js/web/onboarding-d3b0c02b35760eab93db41ec492a8e22.js","/mk-sports/app/_expo/static/js/web/pl-52c0378a4116b29403ab59fccdc81471.js","/mk-sports/app/_expo/static/js/web/play-c48381dbb0f55769dc30479b1234919b.js","/mk-sports/app/_expo/static/js/web/predictions-ed4fd8148c5fa7913377fb1e18a95240.js","/mk-sports/app/_expo/static/js/web/private-leagues-ea6455bde56740c8a3db52263cdf2d65.js","/mk-sports/app/_expo/static/js/web/profile-42404a07aee6bc4920ef4b1ecef81d69.js","/mk-sports/app/_expo/static/js/web/recap-c4382ad75318f6623261044521718a87.js","/mk-sports/app/_expo/static/js/web/search-2ca1a4cd7156599cc13ecd7b8fe2c4ff.js","/mk-sports/app/_expo/static/js/web/settings-6facb30a74ede561977ba69ed6fcb83f.js","/mk-sports/app/_expo/static/js/web/sign-in-317a293ace904ad8421f656595fa969d.js","/mk-sports/app/_expo/static/js/web/sports-de8a5ade14246c22f818d7b41a436457.js","/mk-sports/app/_expo/static/js/web/stats-190d31fd4a2939cc6b2c3883e3bcd5c9.js","/mk-sports/app/_expo/static/js/web/survivor-348fb277d56e070be294e6f3c97d2361.js","/mk-sports/app/_expo/static/js/web/team-f924a8886e25824729888512f27594bf.js","/mk-sports/app/_expo/static/js/web/tennis-pick-301121635f7d71dc0dbbc7ab51e212ca.js","/mk-sports/app/_expo/static/js/web/widget-preview-c7ec6dc8e3b551bf0d00fd1148e7a3e2.js","/mk-sports/app/assets/assets/icon.3de11074bf7a597df591302198b78a13.png","/mk-sports/app/assets/node_modules/@expo-google-fonts/barlow-condensed/600SemiBold/BarlowCondensed_600SemiBold.6917d6f7470c1aedebcfa8c66b5c2a37.ttf","/mk-sports/app/assets/node_modules/@expo-google-fonts/barlow-condensed/800ExtraBold/BarlowCondensed_800ExtraBold.c4c21b40e657120ff6bd264de5155962.ttf","/mk-sports/app/assets/node_modules/@expo-google-fonts/barlow-condensed/800ExtraBold_Italic/BarlowCondensed_800ExtraBold_Italic.789b77fd7ccff4079bc230485b366a0d.ttf","/mk-sports/app/assets/node_modules/@expo-google-fonts/figtree/400Regular/Figtree_400Regular.fde4a0ff6b61f88efd09f91f41c9a6da.ttf","/mk-sports/app/assets/node_modules/@expo-google-fonts/figtree/500Medium/Figtree_500Medium.0493473149844cee7b601ff24ef1479d.ttf","/mk-sports/app/assets/node_modules/@expo-google-fonts/figtree/600SemiBold/Figtree_600SemiBold.0aea8911a39371620ecd59ab2a49e642.ttf","/mk-sports/app/assets/node_modules/@expo-google-fonts/figtree/700Bold/Figtree_700Bold.c35c3ee5c1bab1acfe1e0d71549dd501.ttf","/mk-sports/app/assets/node_modules/@expo-google-fonts/figtree/800ExtraBold/Figtree_800ExtraBold.2960d6e099892183db5484444ed152c0.ttf","/mk-sports/app/assets/node_modules/@expo/vector-icons/build/vendor/react-native-vector-icons/Fonts/MaterialCommunityIcons.6e435534bd35da5fef04168860a9b8fa.ttf","/mk-sports/app/assets/node_modules/expo-router/assets/arrow_down.017bc6ba3fc25503e5eb5e53826d48a8.png","/mk-sports/app/assets/node_modules/expo-router/assets/error.d1ea1496f9057eb392d5bbf3732a61b7.png","/mk-sports/app/assets/node_modules/expo-router/assets/file.19eeb73b9593a38f8e9f418337fc7d10.png","/mk-sports/app/assets/node_modules/expo-router/assets/forward.d8b800c443b8972542883e0b9de2bdc6.png","/mk-sports/app/assets/node_modules/expo-router/assets/pkg.ab19f4cbc543357183a20571f68380a3.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/back-icon-mask.0a328cd9c1afd0afe8e3b1ec5165b1b4.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/back-icon.35ba0eaec5a4f5ed12ca16fabeae451d.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/clear-icon.c94f6478e7ae0cdd9f15de1fcb9e5e55.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/clear-icon.c94f6478e7ae0cdd9f15de1fcb9e5e55@2x.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/clear-icon.c94f6478e7ae0cdd9f15de1fcb9e5e55@3x.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/clear-icon.c94f6478e7ae0cdd9f15de1fcb9e5e55@4x.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/close-icon.808e1b1b9b53114ec2838071a7e6daa7.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/close-icon.808e1b1b9b53114ec2838071a7e6daa7@2x.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/close-icon.808e1b1b9b53114ec2838071a7e6daa7@3x.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/close-icon.808e1b1b9b53114ec2838071a7e6daa7@4x.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/search-icon.286d67d3f74808a60a78d3ebf1a5fb57.png","/mk-sports/app/assets/node_modules/expo-router/assets/sitemap.412dd9275b6b48ad28f5e3d81bb1f626.png","/mk-sports/app/assets/node_modules/expo-router/assets/unmatched.20e71bdf79e3a97bf55fd9e164041578.png","/mk-sports/app/icons/apple-touch-icon.png","/mk-sports/app/icons/icon-192.png","/mk-sports/app/icons/icon-512.png","/mk-sports/app/icons/icon-maskable-512.png"];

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
