#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p out/g2b
uptime > out/g2b/load-start.txt
npx vite build --config g2b/vite.config.ts > out/g2b/build.txt 2>&1
npx tsx g2b/measure.ts --rounds "${ROUNDS:-2}" --throttles "${THROTTLES:-1,4}" --drag-ms "${DRAG_MS:-4000}" 2>&1 | tee out/g2b/measure.txt
npx tsx g2b/measure.ts --rounds 1 --throttles 4,1 --drag-ms "${DRAG_MS:-4000}" --query hl=overlay --tag -overlay > out/g2b/measure-overlay.txt 2>&1
npx tsx g2b/measure.ts --rounds 1 --throttles 4 --drag-ms "${DRAG_MS:-4000}" --lib pragmatic --query autoscroll=0 --tag -noautoscroll > out/g2b/measure-noautoscroll.txt 2>&1
uptime > out/g2b/load-end.txt
bash scripts/g2b-bundle.sh > /dev/null
