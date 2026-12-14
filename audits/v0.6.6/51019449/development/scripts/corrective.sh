#!/bin/bash
set -euo pipefail
test "$(git rev-parse HEAD)" = 51019449393cf337a1e673926853df79176ae186
dir=$(cd "$(dirname "$0")" && pwd)
Q=tmp/apk/0388
mkdir -p "$Q/logs/corrective"
export TMPDIR=$(mktemp -d "$PWD/tmp/apk/windows.XXXXXXXX")
export APK_REPRO_0363_POST_FIX=1
for f in "$dir"/corrective/*.mjs; do
  n=$(basename "$f" .mjs)
  target="$TMPDIR/$n.mjs"
  sed -e 's|../../dist/|../../../dist/|g' -e 's|node_modules/.cache/apk-fast-dist/|dist/|g' "$f" >"$target"
  rc=0
  node "$target" post > "$Q/logs/corrective/$n.log" 2>&1 || rc=$?
  echo "$n $rc"
done
