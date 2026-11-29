#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
mode="${1:-extract}"
if [ "$mode" = "full" ]; then
  FORCE=1 node scripts/server-fetch.mjs
  G4_LIST=data/pool.json node scripts/paste-text.mjs
  node scripts/build-set.mjs
fi
if [ "$mode" = "score" ]; then
  node scripts/score.mjs
  node scripts/structured-score.mjs
  exit 0
fi
out="out/extract-rerun-$(date -u +%Y%m%dT%H%M%SZ)"
G4_OUT="$out" node scripts/extract.mjs
G4_OUT="$out" G4_SCORE="$out/score.json" node scripts/score.mjs
node scripts/structured-score.mjs
