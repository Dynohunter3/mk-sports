// app.json holds the configuration. The web app build (scripts/build-web.sh) sets MK_WEB_BASE so the web app
// works from its folder on GitHub Pages (/mk-sports/app); phone builds are unaffected.
module.exports = ({ config }) =>
  process.env.MK_WEB_BASE ? { ...config, experiments: { ...(config.experiments ?? {}), baseUrl: process.env.MK_WEB_BASE } } : config;
