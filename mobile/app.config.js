// app.json holds the configuration; this adds what depends on the build:
//  - MK_WEB_BASE (set by scripts/build-web.sh): the web app works from its folder on GitHub Pages (/mk-sports/app).
//  - MK_LIVE_URL and MK_LIVE_KEY: the Supabase project for live leagues and alerts. The key must be the
//    publishable key (sb_publishable_...), which is meant to be public; never the secret key. Without them, live
//    features stay hidden and leagues work with links as before. app.json may also carry extra.live.
//  - google-services.json (written from a GitHub secret by the release workflow): Firebase, for server alerts on
//    Android. Without the file the app builds as before and server alerts on Android are unavailable.
const fs = require('fs');
const path = require('path');

module.exports = ({ config }) => {
  const out = { ...config };
  if (process.env.MK_WEB_BASE) out.experiments = { ...(config.experiments ?? {}), baseUrl: process.env.MK_WEB_BASE };
  const url = process.env.MK_LIVE_URL;
  const key = process.env.MK_LIVE_KEY;
  if (url && key) {
    if (!key.startsWith('sb_publishable_')) throw new Error('MK_LIVE_KEY must be the publishable key (sb_publishable_...), never a secret key');
    out.extra = { ...(config.extra ?? {}), live: { url, key } };
  }
  if (fs.existsSync(path.join(__dirname, 'google-services.json'))) out.android = { ...config.android, googleServicesFile: './google-services.json' };
  return out;
};
