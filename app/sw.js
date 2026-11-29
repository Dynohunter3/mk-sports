// MK Sports web app: caches the app itself so it opens without a connection. Match data, predictions and photos
// are not touched here: the app keeps its own copies and decides when they're stale.
const CACHE = 'mk-app-7ffaf5727b03'; // the build script puts the bundle's hash here, so each release gets a fresh cache
const SCOPE = '/mk-sports/app/';
// every file of this build (scripts, fonts, icons), listed by the build script: on the first visit they load before
// this worker is in charge, so they are fetched again here to make the next start work offline
const PRECACHE = ["/mk-sports/app/_expo/static/js/web/[id]-226576937537b6f8c5e3dc4c7fc39e66.js","/mk-sports/app/_expo/static/js/web/[id]-45ca251ea6a50b6c0ce295de40d954e0.js","/mk-sports/app/_expo/static/js/web/[id]-65f371721a47deb15c2d00814750b74a.js","/mk-sports/app/_expo/static/js/web/[id]-6be450873b1fd10b168e28a4a0d1725e.js","/mk-sports/app/_expo/static/js/web/[id]-ff05152ba606ceb30f83735d7fc658c3.js","/mk-sports/app/_expo/static/js/web/__common-ddf0902493f8b44b62c3adb7b477e20d.js","/mk-sports/app/_expo/static/js/web/__expo-metro-runtime-8c088df87a31e4e6accd81c554ec290d.js","/mk-sports/app/_expo/static/js/web/_layout-0a579995ad98b1c0c8ee747f6fa39481.js","/mk-sports/app/_expo/static/js/web/_layout-ce560ec136d8f44544213a649e4756e3.js","/mk-sports/app/_expo/static/js/web/accuracy-5cee562a0a5d9f45c4235eedd9fe4490.js","/mk-sports/app/_expo/static/js/web/f1-pick-9539eb95d22d3004821796d1274d57de.js","/mk-sports/app/_expo/static/js/web/handler-0f1e85bb5ed47eafd431e274443293f8.js","/mk-sports/app/_expo/static/js/web/index-0d231aefc1a820bdd387854c18d17116.js","/mk-sports/app/_expo/static/js/web/index-337ffd3fc45a1e9772e1c1385936e67e.js","/mk-sports/app/_expo/static/js/web/index-4335b6369a503be27f779ae4289f1fe6.js","/mk-sports/app/_expo/static/js/web/index-a0ad9cb88ce70c6f18ca2bf2d789109f.js","/mk-sports/app/_expo/static/js/web/leaderboard-8318d143e4b02445a3704f645cea2b47.js","/mk-sports/app/_expo/static/js/web/news-e58a9d279b9190b44a013d7d2da7c776.js","/mk-sports/app/_expo/static/js/web/onboarding-a45d9f9f4eece01e001289e8be396e3e.js","/mk-sports/app/_expo/static/js/web/pl-9403125f392e9223de8a199afccd64b7.js","/mk-sports/app/_expo/static/js/web/play-bd87becb47ca4974238e9ffd960e20da.js","/mk-sports/app/_expo/static/js/web/predictions-ec91d9e8904f3baf418232cdd8e2cbdf.js","/mk-sports/app/_expo/static/js/web/private-leagues-428c05a82417490b981ad5d386f546ce.js","/mk-sports/app/_expo/static/js/web/profile-c3de61aef632cb6900817cac81a2d208.js","/mk-sports/app/_expo/static/js/web/recap-5441c2ac203bf2283533338c83ac01b2.js","/mk-sports/app/_expo/static/js/web/search-0acc0d9af9552f948a76c84a24af035f.js","/mk-sports/app/_expo/static/js/web/settings-5fa5199e54a3e82e299a68b5a6d47fc6.js","/mk-sports/app/_expo/static/js/web/sign-in-862b61ac514e722819087f669c962f6c.js","/mk-sports/app/_expo/static/js/web/sports-aac1b71ab811835aad899232918198ef.js","/mk-sports/app/_expo/static/js/web/stats-2ba05c4940887893d4082d3fed0fbb9d.js","/mk-sports/app/_expo/static/js/web/team-ce098dde82b61029d1962f1427f4b7b3.js","/mk-sports/app/_expo/static/js/web/tennis-pick-509de2ea031a757f067dd625801e5c9a.js","/mk-sports/app/assets/assets/icon.3de11074bf7a597df591302198b78a13.png","/mk-sports/app/assets/node_modules/@expo-google-fonts/barlow-condensed/600SemiBold/BarlowCondensed_600SemiBold.6917d6f7470c1aedebcfa8c66b5c2a37.ttf","/mk-sports/app/assets/node_modules/@expo-google-fonts/barlow-condensed/800ExtraBold/BarlowCondensed_800ExtraBold.c4c21b40e657120ff6bd264de5155962.ttf","/mk-sports/app/assets/node_modules/@expo-google-fonts/barlow-condensed/800ExtraBold_Italic/BarlowCondensed_800ExtraBold_Italic.789b77fd7ccff4079bc230485b366a0d.ttf","/mk-sports/app/assets/node_modules/@expo/vector-icons/build/vendor/react-native-vector-icons/Fonts/MaterialCommunityIcons.6e435534bd35da5fef04168860a9b8fa.ttf","/mk-sports/app/assets/node_modules/expo-router/assets/arrow_down.017bc6ba3fc25503e5eb5e53826d48a8.png","/mk-sports/app/assets/node_modules/expo-router/assets/error.d1ea1496f9057eb392d5bbf3732a61b7.png","/mk-sports/app/assets/node_modules/expo-router/assets/file.19eeb73b9593a38f8e9f418337fc7d10.png","/mk-sports/app/assets/node_modules/expo-router/assets/forward.d8b800c443b8972542883e0b9de2bdc6.png","/mk-sports/app/assets/node_modules/expo-router/assets/pkg.ab19f4cbc543357183a20571f68380a3.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/back-icon-mask.0a328cd9c1afd0afe8e3b1ec5165b1b4.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/back-icon.35ba0eaec5a4f5ed12ca16fabeae451d.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/clear-icon.c94f6478e7ae0cdd9f15de1fcb9e5e55.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/clear-icon.c94f6478e7ae0cdd9f15de1fcb9e5e55@2x.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/clear-icon.c94f6478e7ae0cdd9f15de1fcb9e5e55@3x.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/clear-icon.c94f6478e7ae0cdd9f15de1fcb9e5e55@4x.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/close-icon.808e1b1b9b53114ec2838071a7e6daa7.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/close-icon.808e1b1b9b53114ec2838071a7e6daa7@2x.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/close-icon.808e1b1b9b53114ec2838071a7e6daa7@3x.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/close-icon.808e1b1b9b53114ec2838071a7e6daa7@4x.png","/mk-sports/app/assets/node_modules/expo-router/assets/react-navigation/elements/search-icon.286d67d3f74808a60a78d3ebf1a5fb57.png","/mk-sports/app/assets/node_modules/expo-router/assets/sitemap.412dd9275b6b48ad28f5e3d81bb1f626.png","/mk-sports/app/assets/node_modules/expo-router/assets/unmatched.20e71bdf79e3a97bf55fd9e164041578.png","/mk-sports/app/icons/apple-touch-icon.png","/mk-sports/app/icons/icon-192.png","/mk-sports/app/icons/icon-512.png","/mk-sports/app/icons/icon-maskable-512.png"];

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
