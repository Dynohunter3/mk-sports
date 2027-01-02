// MK Sports web app: caches the app itself so it opens without a connection. Match data, predictions and photos
// are not touched here: the app keeps its own copies and decides when they're stale.
const CACHE = 'mk-app-a7ecf0019e5d'; // the build script puts the bundle's hash here, so each release gets a fresh cache
const SCOPE = '/mk-sports/app/';
// every file of this build (scripts, fonts, icons), listed by the build script: on the first visit they load before
// this worker is in charge, so they are fetched again here to make the next start work offline
const PRECACHE = ["/mk-sports/app/_expo/static/js/web/[id]-07b593f19c0d0070d196d615a6156bc5.js","/mk-sports/app/_expo/static/js/web/[id]-0cb2f88e8c0cd057a45fccf400d0441d.js","/mk-sports/app/_expo/static/js/web/[id]-3f662cb43ee1cf17694789518a12db14.js","/mk-sports/app/_expo/static/js/web/[id]-731b64e3a9a1616b7a82cb72625cc2e7.js","/mk-sports/app/_expo/static/js/web/[id]-bb3df95c26c70876d8dce0d9b9198652.js","/mk-sports/app/_expo/static/js/web/__common-a03d5f8423f72597f43c31a4cbe0a2a4.js","/mk-sports/app/_expo/static/js/web/__expo-metro-runtime-8c088df87a31e4e6accd81c554ec290d.js","/mk-sports/app/_expo/static/js/web/_layout-7d9d6e3c29e9c9b091209d16ce0bfd04.js","/mk-sports/app/_expo/static/js/web/_layout-8e49b4790df9dfba79edc100a8c30b77.js","/mk-sports/app/_expo/static/js/web/accuracy-954e36cd870dc97c8bead54cd542a38d.js","/mk-sports/app/_expo/static/js/web/alerts-check-5824133eeec029f5ae30a8693f1fbe9a.js","/mk-sports/app/_expo/static/js/web/f1-pick-bd30268c3aa5e45ff4263b7aa6260c8d.js","/mk-sports/app/_expo/static/js/web/handler-123f29fda1f4ec2096338a4e509614d1.js","/mk-sports/app/_expo/static/js/web/index-230d969a3600af5ab27d4bcab64b194c.js","/mk-sports/app/_expo/static/js/web/index-d2b50ba4f8e52c4aa4198bf5a30d0a14.js","/mk-sports/app/_expo/static/js/web/index-eb05ac42971c0ec563add21cb7f3f07c.js","/mk-sports/app/_expo/static/js/web/index-fb1f1a92d44285bb2ed13d633f0835d0.js","/mk-sports/app/_expo/static/js/web/leaderboard-a03190d1696cd41602d98fb89398bce5.js","/mk-sports/app/_expo/static/js/web/news-4ad024771197de8058070eb7a6a75f31.js","/mk-sports/app/_expo/static/js/web/onboarding-9b81ccc62304af3ace537bfe28664ad6.js","/mk-sports/app/_expo/static/js/web/pl-4bf4e1698c248c1380a7f9f30c09ea3d.js","/mk-sports/app/_expo/static/js/web/play-bd6925dd158a6f01277ee2dd278c874e.js","/mk-sports/app/_expo/static/js/web/predictions-c891f88d688828dc0bf6d64c975f93bf.js","/mk-sports/app/_expo/static/js/web/private-leagues-e082c60bf252b8d3f2588716df2ea219.js","/mk-sports/app/_expo/static/js/web/profile-62b7d8b0d1866bd1f90b1e8ed89eef09.js","/mk-sports/app/_expo/static/js/web/recap-569bc7f14b2bfeec8e272432ba981a46.js","/mk-sports/app/_expo/static/js/web/search-0f7982e2f3d8d9e94bae61046b6e634e.js","/mk-sports/app/_expo/static/js/web/settings-f31a6e70875baecfc202cb023f958903.js","/mk-sports/app/_expo/static/js/web/sign-in-9330b4f5908eeedf161f42a37b314e81.js","/mk-sports/app/_expo/static/js/web/sports-d1b896dd88e8b2e8901e32679c6f4fd5.js","/mk-sports/app/_expo/static/js/web/stats-be8d829a47945727e8cd80941615ba94.js","/mk-sports/app/_expo/static/js/web/survivor-3fd70929546abfce54dcddf269485e72.js","/mk-sports/app/_expo/static/js/web/team-4336d44d9f4720fad02bd0053b60d4ac.js","/mk-sports/app/_expo/static/js/web/tennis-pick-cc4068704461cea4cf616ccfbc13e16f.js","/mk-sports/app/_expo/static/js/web/widget-preview-05c40c9e452d888f17390f3ff3fd617f.js","/mk-sports/app/assets/assets/icon.3de11074bf7a597df591302198b78a13.png","/mk-sports/app/assets/node_modules/@expo-google-fonts/barlow-condensed/600SemiBold/BarlowCondensed_600SemiBold.6917d6f7470c1aedebcfa8c66b5c2a37.ttf","/mk-sports/app/assets/node_modules/@expo-google-fonts/barlow-condensed/800ExtraBold/BarlowCondensed_800ExtraBold.c4c21b40e657120ff6bd264de5155962.ttf","/mk-sports/app/assets/node_modules/@expo-google-fonts/barlow-condensed/800ExtraBold_Italic/BarlowCondensed_800ExtraBold_Italic.789b77fd7ccff4079bc230485b366a0d.ttf","/mk-sports/app/assets/node_modules/@expo-google-fonts/figtree/400Regular/Figtree_400Regular.fde4a0ff6b61f88efd09f91f41c9a6da.ttf","/mk-sports/app/assets/node_modules/@expo-google-fonts/figtree/500Medium/Figtree_500Medium.0493473149844cee7b601ff24ef1479d.ttf","/mk-sports/app/assets/node_modules/@expo-google-fonts/figtree/600SemiBold/Figtree_600SemiBold.0aea8911a39371620ecd59ab2a49e642.ttf","/mk-sports/app/assets/node_modules/@expo-google-fonts/figtree/700Bold/Figtree_700Bold.c35c3ee5c1bab1acfe1e0d71549dd501.ttf","/mk-sports/app/assets/node_modules/@expo-google-fonts/figtree/800ExtraBold/Figtree_800ExtraBold.2960d6e099892183db5484444ed152c0.ttf","/mk-sports/app/assets/node_modules/@expo/vector-icons/build/vendor/react-native-vector-icons/Fonts/MaterialCommunityIcons.6e435534bd35da5fef04168860a9b8fa.ttf","/mk-sports/app/assets/node_modules/expo-router/assets/arrow_down.017bc6ba3fc25503e5eb5e53826d48a8.png","/mk-sports/app/assets/node_modules/expo-router/assets/error.d1ea1496f9057eb392d5bbf3732a61b7.png","/mk-sports/app/assets/node_modules/expo-router/assets/file.19eeb73b9593a38f8e9f418337fc7d10.png","/mk-sports/app/assets/node_modules/expo-router/assets/forward.d8b800c443b8972542883e0b9de2bdc6.png","/mk-sports/app/assets/node_modules/expo-router/assets/pkg.ab19f4cbc543357183a20571f68380a3.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/back-icon-mask.0a328cd9c1afd0afe8e3b1ec5165b1b4.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/back-icon.35ba0eaec5a4f5ed12ca16fabeae451d.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/clear-icon.c94f6478e7ae0cdd9f15de1fcb9e5e55.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/clear-icon.c94f6478e7ae0cdd9f15de1fcb9e5e55@2x.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/clear-icon.c94f6478e7ae0cdd9f15de1fcb9e5e55@3x.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/clear-icon.c94f6478e7ae0cdd9f15de1fcb9e5e55@4x.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/close-icon.808e1b1b9b53114ec2838071a7e6daa7.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/close-icon.808e1b1b9b53114ec2838071a7e6daa7@2x.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/close-icon.808e1b1b9b53114ec2838071a7e6daa7@3x.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/close-icon.808e1b1b9b53114ec2838071a7e6daa7@4x.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/search-icon.286d67d3f74808a60a78d3ebf1a5fb57.png","/mk-sports/app/assets/node_modules/expo-router/assets/sitemap.412dd9275b6b48ad28f5e3d81bb1f626.png","/mk-sports/app/assets/node_modules/expo-router/assets/unmatched.20e71bdf79e3a97bf55fd9e164041578.png","/mk-sports/app/icons/apple-touch-icon.png","/mk-sports/app/icons/icon-192.png","/mk-sports/app/icons/icon-512.png","/mk-sports/app/icons/icon-maskable-512.png"];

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
