// MK Sports web app: caches the app itself so it opens without a connection. Match data, predictions and photos
// are not touched here: the app keeps its own copies and decides when they're stale.
const CACHE = 'mk-app-78b5e280ae60'; // the build script puts the bundle's hash here, so each release gets a fresh cache
const SCOPE = '/mk-sports/app/';
// every file of this build (scripts, fonts, icons), listed by the build script: on the first visit they load before
// this worker is in charge, so they are fetched again here to make the next start work offline
const PRECACHE = ["/mk-sports/app/_expo/static/js/web/[id]-3ade6013b6838d50fbcfb1cb086f18bc.js","/mk-sports/app/_expo/static/js/web/[id]-92ec33424f72bd84b78cf882c374c978.js","/mk-sports/app/_expo/static/js/web/[id]-c53e5937c5452f162f520901d400e99b.js","/mk-sports/app/_expo/static/js/web/[id]-d28f9a9ee5fb83ebb66599435f092819.js","/mk-sports/app/_expo/static/js/web/[id]-fe5f2e3c042bc983f49d6c62e61e0bd6.js","/mk-sports/app/_expo/static/js/web/__common-1f7a76cecf42107081471439b2915706.js","/mk-sports/app/_expo/static/js/web/__expo-metro-runtime-8c088df87a31e4e6accd81c554ec290d.js","/mk-sports/app/_expo/static/js/web/_layout-5796ad96bbee7104bcaf108944bc51aa.js","/mk-sports/app/_expo/static/js/web/_layout-642b49a681419f0e290b3634be62d4d1.js","/mk-sports/app/_expo/static/js/web/accuracy-b5a2c0b05e2e20a245891d4dd53acc69.js","/mk-sports/app/_expo/static/js/web/f1-pick-6dff528d3a74344f8b4a7d6b5d9e6c5f.js","/mk-sports/app/_expo/static/js/web/handler-64545aa8ccea537843e61dee2d2fa9e5.js","/mk-sports/app/_expo/static/js/web/index-05547984c648f2e9c897f1f94f68fef1.js","/mk-sports/app/_expo/static/js/web/index-1e6f0aba2eecda90565b0d788c3a0658.js","/mk-sports/app/_expo/static/js/web/index-45b3eeff53d63e095f24f7bfebe54305.js","/mk-sports/app/_expo/static/js/web/index-ea5151c6bc1529631462d30d15ea763b.js","/mk-sports/app/_expo/static/js/web/leaderboard-6b09b46528362b7a2de8afe584c4fb43.js","/mk-sports/app/_expo/static/js/web/news-7788cf72cca729f137e0f5e29ceececc.js","/mk-sports/app/_expo/static/js/web/onboarding-669662559afe2d9e55236be3f1cd1a5f.js","/mk-sports/app/_expo/static/js/web/pl-8acb05a9a83bb1bafb1c97afd188f311.js","/mk-sports/app/_expo/static/js/web/play-f9b7ea102de90d02f20d9c7c91320185.js","/mk-sports/app/_expo/static/js/web/predictions-4318094e14ec9c801707d8f1b0bc59e5.js","/mk-sports/app/_expo/static/js/web/private-leagues-c5ba155e53ed26753e9ab927bd12172e.js","/mk-sports/app/_expo/static/js/web/profile-9fe1574f2b1995cd55dfd706f06144a2.js","/mk-sports/app/_expo/static/js/web/recap-c669e3155cd8059a022f74836c53b9ea.js","/mk-sports/app/_expo/static/js/web/search-b81d7a0c3e093f4510f9fb2ac5ee73c0.js","/mk-sports/app/_expo/static/js/web/settings-2f6dbd1ab37dd2ad53c3e92f2038fbec.js","/mk-sports/app/_expo/static/js/web/sign-in-1311fc7228619c5b518f1ad9e68d97cd.js","/mk-sports/app/_expo/static/js/web/sports-63194347564e895fa566295624a28390.js","/mk-sports/app/_expo/static/js/web/stats-62d335f7d1815ed7e0c09c0fab562dee.js","/mk-sports/app/_expo/static/js/web/survivor-9bc7ea135cd6aa088b1a461b0ea32705.js","/mk-sports/app/_expo/static/js/web/team-8cef8fde2c3507c89d924b12b6fd6d68.js","/mk-sports/app/_expo/static/js/web/tennis-pick-7d70ea0bf4abe1f433212887f5bcee70.js","/mk-sports/app/_expo/static/js/web/widget-preview-95777da1a525799d8de5eab5e0d3e38a.js","/mk-sports/app/assets/assets/icon.3de11074bf7a597df591302198b78a13.png","/mk-sports/app/assets/node_modules/@expo-google-fonts/barlow-condensed/600SemiBold/BarlowCondensed_600SemiBold.6917d6f7470c1aedebcfa8c66b5c2a37.ttf","/mk-sports/app/assets/node_modules/@expo-google-fonts/barlow-condensed/800ExtraBold/BarlowCondensed_800ExtraBold.c4c21b40e657120ff6bd264de5155962.ttf","/mk-sports/app/assets/node_modules/@expo-google-fonts/barlow-condensed/800ExtraBold_Italic/BarlowCondensed_800ExtraBold_Italic.789b77fd7ccff4079bc230485b366a0d.ttf","/mk-sports/app/assets/node_modules/@expo-google-fonts/figtree/400Regular/Figtree_400Regular.fde4a0ff6b61f88efd09f91f41c9a6da.ttf","/mk-sports/app/assets/node_modules/@expo-google-fonts/figtree/500Medium/Figtree_500Medium.0493473149844cee7b601ff24ef1479d.ttf","/mk-sports/app/assets/node_modules/@expo-google-fonts/figtree/600SemiBold/Figtree_600SemiBold.0aea8911a39371620ecd59ab2a49e642.ttf","/mk-sports/app/assets/node_modules/@expo-google-fonts/figtree/700Bold/Figtree_700Bold.c35c3ee5c1bab1acfe1e0d71549dd501.ttf","/mk-sports/app/assets/node_modules/@expo-google-fonts/figtree/800ExtraBold/Figtree_800ExtraBold.2960d6e099892183db5484444ed152c0.ttf","/mk-sports/app/assets/node_modules/@expo/vector-icons/build/vendor/react-native-vector-icons/Fonts/MaterialCommunityIcons.6e435534bd35da5fef04168860a9b8fa.ttf","/mk-sports/app/assets/node_modules/expo-router/assets/arrow_down.017bc6ba3fc25503e5eb5e53826d48a8.png","/mk-sports/app/assets/node_modules/expo-router/assets/error.d1ea1496f9057eb392d5bbf3732a61b7.png","/mk-sports/app/assets/node_modules/expo-router/assets/file.19eeb73b9593a38f8e9f418337fc7d10.png","/mk-sports/app/assets/node_modules/expo-router/assets/forward.d8b800c443b8972542883e0b9de2bdc6.png","/mk-sports/app/assets/node_modules/expo-router/assets/pkg.ab19f4cbc543357183a20571f68380a3.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/back-icon-mask.0a328cd9c1afd0afe8e3b1ec5165b1b4.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/back-icon.35ba0eaec5a4f5ed12ca16fabeae451d.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/clear-icon.c94f6478e7ae0cdd9f15de1fcb9e5e55.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/clear-icon.c94f6478e7ae0cdd9f15de1fcb9e5e55@2x.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/clear-icon.c94f6478e7ae0cdd9f15de1fcb9e5e55@3x.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/clear-icon.c94f6478e7ae0cdd9f15de1fcb9e5e55@4x.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/close-icon.808e1b1b9b53114ec2838071a7e6daa7.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/close-icon.808e1b1b9b53114ec2838071a7e6daa7@2x.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/close-icon.808e1b1b9b53114ec2838071a7e6daa7@3x.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/close-icon.808e1b1b9b53114ec2838071a7e6daa7@4x.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/search-icon.286d67d3f74808a60a78d3ebf1a5fb57.png","/mk-sports/app/assets/node_modules/expo-router/assets/sitemap.412dd9275b6b48ad28f5e3d81bb1f626.png","/mk-sports/app/assets/node_modules/expo-router/assets/unmatched.20e71bdf79e3a97bf55fd9e164041578.png","/mk-sports/app/icons/apple-touch-icon.png","/mk-sports/app/icons/icon-192.png","/mk-sports/app/icons/icon-512.png","/mk-sports/app/icons/icon-maskable-512.png"];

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
