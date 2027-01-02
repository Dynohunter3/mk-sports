#!/usr/bin/env bash
# For publish-site.yml: replace the store's copies of the published files (var/publish and the model card) with the
# ones on the predictions branch, so republishing the site never changes a prediction. The two differ only when a run
# published but could not save its store.
# Run from pipeline/, with a checkout of the predictions branch as $1.
set -euo pipefail
published="$1"
[ -s "$published/football_predictions.json" ] || { echo "no football_predictions.json in $published" >&2; exit 1; }
(cd var/publish && find . -type f) | while read -r f; do
  if [ -f "$published/$f" ]; then cp "$published/$f" "var/publish/$f"; fi
done
if [ -f "$published/model.json" ]; then cp "$published/model.json" var/models/current.json; fi
