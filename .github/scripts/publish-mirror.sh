#!/usr/bin/env bash
# The predictions branch is the public, timestamped record: one commit per run on top of the last one, never
# force-pushed, so every published prediction stays in its history. proof.json maps each prediction to the
# first commit that published it (a second commit, since a commit cannot contain its own id).
# Run from site/ (see build-site.sh) with REMOTE set to an authenticated push URL.
set -euo pipefail
git init -q -b predictions
git config user.name "mk-sports-pipeline"
git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
git remote add origin "$REMOTE"
echo '{}' > ../proof.previous.json
if git fetch -q --depth 1 origin predictions; then
  git reset -q FETCH_HEAD
  git show FETCH_HEAD:proof.json > ../proof.previous.json 2>/dev/null || echo '{}' > ../proof.previous.json
fi
rm -f proof.json
git add -A -- . ':(exclude)photos' ':(exclude)proof.json'   # photos: Pages only
git commit -q -m "Predictions $(date -u +%Y-%m-%dT%H:%MZ) (run $GITHUB_RUN_ID)" || echo "nothing new to publish"
python ../pipeline/mkmodel/proof.py --site . --previous ../proof.previous.json \
  --commit "$(git rev-parse HEAD)" --at "$(git show -s --format=%cI HEAD)" \
  --run "$GITHUB_RUN_ID" --repo "$GITHUB_REPOSITORY"
git add proof.json
git commit -q -m "Proof index for $(git rev-parse --short HEAD)" || echo "proof index unchanged"
git push -q origin HEAD:predictions
