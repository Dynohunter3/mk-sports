#!/usr/bin/env bash
# The public site (GitHub Pages and the predictions branch), from the pipeline's published files.
# Run from pipeline/ by data-pipeline.yml, prekick-odds.yml and publish-site.yml, so all publish exactly the same site.
set -euo pipefail
rm -rf ../site && mkdir -p ../site
cp -r ../pages/. ../site/   # the download page, the league-link page and the photo credits page
cp -r var/publish/. ../site/   # predictions, accuracy, simulations, elo/<competition>.json
cp var/models/current.json ../site/model.json
if [ -f var/photos/public/meta.json ]; then   # player photos: index, credits and face crops
  mkdir -p ../site/photos && cp -r var/photos/public/. ../site/photos/
  if [ -d var/photos/i ]; then cp -r var/photos/i ../site/photos/; fi
fi
# the latest app release, for the download page and the app's update notice: phones read this copy
# instead of GitHub's API, which allows 60 requests an hour per address (shared by many mobile users)
gh api "repos/$GITHUB_REPOSITORY/releases/latest" > ../site/latest-release.json 2>/dev/null || rm -f ../site/latest-release.json
