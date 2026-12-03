#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
OUT=out/g2b
TMP=$(mktemp -d "${HOME}/tmp/g2b-bundle.XXXX")
trap 'rm -rf "$TMP"' EXIT
mkdir -p "$OUT"
cat > "$TMP/pragmatic.ts" <<'EOF'
export { autoScrollForElements } from "@atlaskit/pragmatic-drag-and-drop-auto-scroll/element"
export { combine } from "@atlaskit/pragmatic-drag-and-drop/combine"
export { draggable, dropTargetForElements, monitorForElements } from "@atlaskit/pragmatic-drag-and-drop/element/adapter"
EOF
cat > "$TMP/dndkit.ts" <<'EOF'
export { DragDropProvider, useDraggable, useDroppable } from "@dnd-kit/react"
EOF
{
  echo "library bundle: the imports each board uses, minified, react and react-dom external"
  for lib in pragmatic dndkit; do
    NODE_PATH="$PWD/node_modules" npx esbuild "$TMP/$lib.ts" --bundle --minify --format=esm --platform=browser \
      --external:react --external:react-dom --external:react/jsx-runtime \
      --resolve-extensions=.ts,.js,.mjs --outfile="$TMP/$lib.js" --log-level=warning
    printf '%-10s min=%6d B gzip=%6d B\n' "$lib" "$(wc -c < "$TMP/$lib.js")" "$(gzip -9c "$TMP/$lib.js" | wc -c)"
  done
} | tee "$OUT/bundle.txt"
