// MK Sports web app: caches the app itself so it opens without a connection. Match data, predictions and photos
// are not touched here: the app keeps its own copies and decides when they're stale.
const CACHE = 'mk-app-45f27afd8286'; // the build script puts the bundle's hash here, so each release gets a fresh cache
const SCOPE = '/mk-sports/app/';
// every file of this build (scripts, fonts, icons), listed by the build script: on the first visit they load before
// this worker is in charge, so they are fetched again here to make the next start work offline
const PRECACHE = ["/mk-sports/app/_expo/static/js/web/[id]-585035cc6336d7c3c8af759c3be6a715.js","/mk-sports/app/_expo/static/js/web/[id]-6fb9b3646735b8fb46cefdc5084da8d2.js","/mk-sports/app/_expo/static/js/web/[id]-9dedacbf90cc123d390d927e9b9f2e6f.js","/mk-sports/app/_expo/static/js/web/[id]-d09a1768dd509783573eb2fce3d5599b.js","/mk-sports/app/_expo/static/js/web/[id]-ed0a51b333b545ac306b84a2d65ab9de.js","/mk-sports/app/_expo/static/js/web/__common-2e388d4020de736d4029223eb759ddaa.js","/mk-sports/app/_expo/static/js/web/__expo-metro-runtime-8c088df87a31e4e6accd81c554ec290d.js","/mk-sports/app/_expo/static/js/web/_layout-50a9c4d3ad4d603504d951276eb16f15.js","/mk-sports/app/_expo/static/js/web/_layout-69408a1fb605524560d4b1ddce443e25.js","/mk-sports/app/_expo/static/js/web/accuracy-31d1781a87bc7d6f3926b1537498bdbc.js","/mk-sports/app/_expo/static/js/web/f1-pick-6e516e5c4a463eda26b89104e79f09b7.js","/mk-sports/app/_expo/static/js/web/handler-3237cbfd794b0f9c96137d50c2cbf503.js","/mk-sports/app/_expo/static/js/web/index-3f7681733b210f75930c4381efa3906c.js","/mk-sports/app/_expo/static/js/web/index-80d7ee181f3745f2e6c0e1322dac86a5.js","/mk-sports/app/_expo/static/js/web/index-b0138d21ad355fecfd510cb53e741068.js","/mk-sports/app/_expo/static/js/web/index-c8fb7af88922c11dac65c52e0aebeabc.js","/mk-sports/app/_expo/static/js/web/leaderboard-17ad666b5f11d2110010661b99927c10.js","/mk-sports/app/_expo/static/js/web/news-cf4484d233d659f9b77ca2d04394170a.js","/mk-sports/app/_expo/static/js/web/onboarding-14e4b6ce353d3513c928b62034043a3f.js","/mk-sports/app/_expo/static/js/web/pl-42ab7aa121df142c89a94d1510c69038.js","/mk-sports/app/_expo/static/js/web/play-dac99132b9895656c5529b0e6dccf1c7.js","/mk-sports/app/_expo/static/js/web/predictions-7f2fc2ee6fb9b75f17086f5d8c23103f.js","/mk-sports/app/_expo/static/js/web/private-leagues-8b59eaeefa04112b0b605882a7c75b1e.js","/mk-sports/app/_expo/static/js/web/profile-a671f5321579a56874d8fb5a9f1cfd49.js","/mk-sports/app/_expo/static/js/web/recap-071d1c85877a4a961d2fbba887906801.js","/mk-sports/app/_expo/static/js/web/search-189b7b062895c3f9f14f352b027d1dfd.js","/mk-sports/app/_expo/static/js/web/settings-c0043f3620845c4600451dddacc42c64.js","/mk-sports/app/_expo/static/js/web/sign-in-a24cfc0c840f4222c3261efd44a56924.js","/mk-sports/app/_expo/static/js/web/sports-81284ee208c0647e09c7c255e39e98b0.js","/mk-sports/app/_expo/static/js/web/stats-1e57315a51ac752c740d832e181a0775.js","/mk-sports/app/_expo/static/js/web/survivor-960c5d7dcd21b18ae70e920091f4295b.js","/mk-sports/app/_expo/static/js/web/team-0ff52d2f9f7718c9c2868afb9663fbcd.js","/mk-sports/app/_expo/static/js/web/tennis-pick-d977b4d6f828eaefa7f896155215c4f8.js","/mk-sports/app/_expo/static/js/web/widget-preview-659e2dcf4797d138ce438a3102b43fc6.js","/mk-sports/app/assets/assets/icon.3de11074bf7a597df591302198b78a13.png","/mk-sports/app/assets/node_modules/@expo-google-fonts/barlow-condensed/600SemiBold/BarlowCondensed_600SemiBold.6917d6f7470c1aedebcfa8c66b5c2a37.ttf","/mk-sports/app/assets/node_modules/@expo-google-fonts/barlow-condensed/800ExtraBold/BarlowCondensed_800ExtraBold.c4c21b40e657120ff6bd264de5155962.ttf","/mk-sports/app/assets/node_modules/@expo-google-fonts/barlow-condensed/800ExtraBold_Italic/BarlowCondensed_800ExtraBold_Italic.789b77fd7ccff4079bc230485b366a0d.ttf","/mk-sports/app/assets/node_modules/@expo-google-fonts/figtree/400Regular/Figtree_400Regular.fde4a0ff6b61f88efd09f91f41c9a6da.ttf","/mk-sports/app/assets/node_modules/@expo-google-fonts/figtree/500Medium/Figtree_500Medium.0493473149844cee7b601ff24ef1479d.ttf","/mk-sports/app/assets/node_modules/@expo-google-fonts/figtree/600SemiBold/Figtree_600SemiBold.0aea8911a39371620ecd59ab2a49e642.ttf","/mk-sports/app/assets/node_modules/@expo-google-fonts/figtree/700Bold/Figtree_700Bold.c35c3ee5c1bab1acfe1e0d71549dd501.ttf","/mk-sports/app/assets/node_modules/@expo-google-fonts/figtree/800ExtraBold/Figtree_800ExtraBold.2960d6e099892183db5484444ed152c0.ttf","/mk-sports/app/assets/node_modules/@expo/vector-icons/build/vendor/react-native-vector-icons/Fonts/MaterialCommunityIcons.6e435534bd35da5fef04168860a9b8fa.ttf","/mk-sports/app/assets/node_modules/expo-router/assets/arrow_down.017bc6ba3fc25503e5eb5e53826d48a8.png","/mk-sports/app/assets/node_modules/expo-router/assets/error.d1ea1496f9057eb392d5bbf3732a61b7.png","/mk-sports/app/assets/node_modules/expo-router/assets/file.19eeb73b9593a38f8e9f418337fc7d10.png","/mk-sports/app/assets/node_modules/expo-router/assets/forward.d8b800c443b8972542883e0b9de2bdc6.png","/mk-sports/app/assets/node_modules/expo-router/assets/pkg.ab19f4cbc543357183a20571f68380a3.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/back-icon-mask.0a328cd9c1afd0afe8e3b1ec5165b1b4.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/back-icon.35ba0eaec5a4f5ed12ca16fabeae451d.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/clear-icon.c94f6478e7ae0cdd9f15de1fcb9e5e55.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/clear-icon.c94f6478e7ae0cdd9f15de1fcb9e5e55@2x.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/clear-icon.c94f6478e7ae0cdd9f15de1fcb9e5e55@3x.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/clear-icon.c94f6478e7ae0cdd9f15de1fcb9e5e55@4x.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/close-icon.808e1b1b9b53114ec2838071a7e6daa7.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/close-icon.808e1b1b9b53114ec2838071a7e6daa7@2x.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/close-icon.808e1b1b9b53114ec2838071a7e6daa7@3x.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/close-icon.808e1b1b9b53114ec2838071a7e6daa7@4x.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/search-icon.286d67d3f74808a60a78d3ebf1a5fb57.png","/mk-sports/app/assets/node_modules/expo-router/assets/sitemap.412dd9275b6b48ad28f5e3d81bb1f626.png","/mk-sports/app/assets/node_modules/expo-router/assets/unmatched.20e71bdf79e3a97bf55fd9e164041578.png","/mk-sports/app/icons/apple-touch-icon.png","/mk-sports/app/icons/icon-192.png","/mk-sports/app/icons/icon-512.png","/mk-sports/app/icons/icon-maskable-512.png"];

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
