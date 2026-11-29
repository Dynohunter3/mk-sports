#!/usr/bin/env bash
# Build the MK Sports web app (the iPhone home-screen app) into ../pages/app, which the data pipeline publishes
# on GitHub Pages at https://dynohunter3.github.io/mk-sports/app/ with every run.
#
#   ./scripts/build-web.sh
#
# Run it when releasing, then commit pages/app.
set -euo pipefail
cd "$(dirname "$0")/.."

OUT=../pages/app
TMP=dist-web
rm -rf "$TMP"
MK_WEB_BASE=/mk-sports/app npx expo export --platform web --output-dir "$TMP" --clear

# only MaterialCommunityIcons is used; the other icon fonts (about 4 MB) are never requested
find "$TMP/assets" -path '*vector-icons*' -name '*.ttf' ! -name 'MaterialCommunityIcons*' -delete

# a fresh offline cache for each build (the service worker's cache name carries the bundle's hash)
# (every script file's name carries its content hash, so the list of names identifies the build)
hash=$(cd "$TMP" && find _expo -type f | sort | sha256sum | cut -c1-12)
sed -i "s/__BUILD__/$hash/" "$TMP/sw.js"
# the files the service worker caches when it installs (everything the app loads, not the PWA's own metadata)
list=$(cd "$TMP" && find _expo assets icons -type f | sort | sed 's|^|/mk-sports/app/|' | node -e "console.log(JSON.stringify(require('fs').readFileSync(0,'utf8').trim().split('\\n')))")
node -e "const f='$TMP/sw.js'; const fs=require('fs'); fs.writeFileSync(f, fs.readFileSync(f,'utf8').replace('__PRECACHE__', process.argv[1]))" "$list"

rm -rf "$OUT"
mkdir -p "$OUT"
cp -r "$TMP/." "$OUT/"
rm -rf "$TMP"
# every file must be committable (a node_modules rule once kept the fonts out of the published site)
ignored=$(cd .. && git ls-files --others --ignored --exclude-standard pages/app | head -5)
if [ -n "$ignored" ]; then echo "ERROR: git ignores these web app files:"; echo "$ignored"; exit 1; fi
echo "==> Web app built into pages/app ($(du -sh "$OUT" | cut -f1), build $hash)"
