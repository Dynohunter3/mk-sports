// MK Sports web app: caches the app itself so it opens without a connection. Match data, predictions and photos
// are not touched here: the app keeps its own copies and decides when they're stale.
const CACHE = 'mk-app-1fa3e486de0f'; // the build script puts the bundle's hash here, so each release gets a fresh cache
const SCOPE = '/mk-sports/app/';
// every file of this build (scripts, fonts, icons), listed by the build script: on the first visit they load before
// this worker is in charge, so they are fetched again here to make the next start work offline
const PRECACHE = ["/mk-sports/app/_expo/static/js/web/[id]-51276a78408e04f65e9fb292fd5aa9cf.js","/mk-sports/app/_expo/static/js/web/[id]-55c548590d109b88c23f5cf61fe2d6ca.js","/mk-sports/app/_expo/static/js/web/[id]-58bc1621b211e4d986b6c822015c32e1.js","/mk-sports/app/_expo/static/js/web/[id]-6cf54ae11c16a7e37039ec96a8b3044c.js","/mk-sports/app/_expo/static/js/web/[id]-8f790469d46063adee1357796246c135.js","/mk-sports/app/_expo/static/js/web/__common-5374ca6586ae53c211fb9cef8f10706f.js","/mk-sports/app/_expo/static/js/web/__expo-metro-runtime-8c088df87a31e4e6accd81c554ec290d.js","/mk-sports/app/_expo/static/js/web/_layout-c61ff43c3c94c8c036cf85c842f3201b.js","/mk-sports/app/_expo/static/js/web/_layout-fb3e84fd305d8a93a6ff60cc1e61ec4d.js","/mk-sports/app/_expo/static/js/web/accuracy-748b5ce59e3235db8765c35301eb1d52.js","/mk-sports/app/_expo/static/js/web/f1-pick-1c7fa490a2ab4f9c35eb2e7d0b965dd1.js","/mk-sports/app/_expo/static/js/web/handler-5c8da1b751d82dfb4ca9180897684b1d.js","/mk-sports/app/_expo/static/js/web/index-2c0c2d697f24fb980382b553f357dd03.js","/mk-sports/app/_expo/static/js/web/index-4c42086fb03d728a08a6cb9fe8414fe5.js","/mk-sports/app/_expo/static/js/web/index-7527c798db32a4215015ad7ba352da99.js","/mk-sports/app/_expo/static/js/web/index-f6783e619b19f0db97d03bf7d54cd007.js","/mk-sports/app/_expo/static/js/web/leaderboard-e889e9bf9aedf95af0e6eb8b6c602459.js","/mk-sports/app/_expo/static/js/web/news-78b84805641efaecd50d81c32dd505e7.js","/mk-sports/app/_expo/static/js/web/onboarding-8bcbfbb99631952e9df580e80c14ee4e.js","/mk-sports/app/_expo/static/js/web/pl-f13fb234c9c54e0a28c8756841812ed9.js","/mk-sports/app/_expo/static/js/web/play-d4b312df6eaefdd89ed46e38e2649958.js","/mk-sports/app/_expo/static/js/web/predictions-99505868a01052ce6355222295205f20.js","/mk-sports/app/_expo/static/js/web/private-leagues-f27301a29d1cd37e614fc18d58f24db8.js","/mk-sports/app/_expo/static/js/web/profile-0fc3080a8c0ec0538cf1168be5efc1e3.js","/mk-sports/app/_expo/static/js/web/recap-4b7756e6accc6478b4c9030b9a76e301.js","/mk-sports/app/_expo/static/js/web/search-f8b2a9ee5de596eda5e9152fd75b71d7.js","/mk-sports/app/_expo/static/js/web/settings-55bea8941bc26aae97ce0ca3c69f2ce8.js","/mk-sports/app/_expo/static/js/web/sign-in-75eb1ac3bec8e0e9cde194c7162fa125.js","/mk-sports/app/_expo/static/js/web/sports-50f9982988c667af81d05363e2f784f9.js","/mk-sports/app/_expo/static/js/web/stats-67543e34b1ca617477a5472861095764.js","/mk-sports/app/_expo/static/js/web/team-1f7419063e37685915b56f3f754ca856.js","/mk-sports/app/_expo/static/js/web/tennis-pick-5bdb1cd2e9002b4d120efc7158ea18e0.js","/mk-sports/app/assets/assets/icon.3de11074bf7a597df591302198b78a13.png","/mk-sports/app/assets/node_modules/@expo-google-fonts/barlow-condensed/600SemiBold/BarlowCondensed_600SemiBold.6917d6f7470c1aedebcfa8c66b5c2a37.ttf","/mk-sports/app/assets/node_modules/@expo-google-fonts/barlow-condensed/800ExtraBold/BarlowCondensed_800ExtraBold.c4c21b40e657120ff6bd264de5155962.ttf","/mk-sports/app/assets/node_modules/@expo-google-fonts/barlow-condensed/800ExtraBold_Italic/BarlowCondensed_800ExtraBold_Italic.789b77fd7ccff4079bc230485b366a0d.ttf","/mk-sports/app/assets/node_modules/@expo/vector-icons/build/vendor/react-native-vector-icons/Fonts/MaterialCommunityIcons.6e435534bd35da5fef04168860a9b8fa.ttf","/mk-sports/app/assets/node_modules/expo-router/assets/arrow_down.017bc6ba3fc25503e5eb5e53826d48a8.png","/mk-sports/app/assets/node_modules/expo-router/assets/error.d1ea1496f9057eb392d5bbf3732a61b7.png","/mk-sports/app/assets/node_modules/expo-router/assets/file.19eeb73b9593a38f8e9f418337fc7d10.png","/mk-sports/app/assets/node_modules/expo-router/assets/forward.d8b800c443b8972542883e0b9de2bdc6.png","/mk-sports/app/assets/node_modules/expo-router/assets/pkg.ab19f4cbc543357183a20571f68380a3.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/back-icon-mask.0a328cd9c1afd0afe8e3b1ec5165b1b4.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/back-icon.35ba0eaec5a4f5ed12ca16fabeae451d.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/clear-icon.c94f6478e7ae0cdd9f15de1fcb9e5e55.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/clear-icon.c94f6478e7ae0cdd9f15de1fcb9e5e55@2x.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/clear-icon.c94f6478e7ae0cdd9f15de1fcb9e5e55@3x.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/clear-icon.c94f6478e7ae0cdd9f15de1fcb9e5e55@4x.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/close-icon.808e1b1b9b53114ec2838071a7e6daa7.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/close-icon.808e1b1b9b53114ec2838071a7e6daa7@2x.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/close-icon.808e1b1b9b53114ec2838071a7e6daa7@3x.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/close-icon.808e1b1b9b53114ec2838071a7e6daa7@4x.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/search-icon.286d67d3f74808a60a78d3ebf1a5fb57.png","/mk-sports/app/assets/node_modules/expo-router/assets/sitemap.412dd9275b6b48ad28f5e3d81bb1f626.png","/mk-sports/app/assets/node_modules/expo-router/assets/unmatched.20e71bdf79e3a97bf55fd9e164041578.png","/mk-sports/app/icons/apple-touch-icon.png","/mk-sports/app/icons/icon-192.png","/mk-sports/app/icons/icon-512.png","/mk-sports/app/icons/icon-maskable-512.png"];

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
