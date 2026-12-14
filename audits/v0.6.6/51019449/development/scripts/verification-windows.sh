#!/bin/bash
set -euo pipefail
test "$(git rev-parse HEAD)" = 51019449393cf337a1e673926853df79176ae186
dir=$(cd "$(dirname "$0")" && pwd)
Q=tmp/apk/0388
export TMPDIR=$(mktemp -d /tmp/apk-0388-journal.XXXXXXXX)
for n in 0365 0367; do
  sed 's|node_modules/.cache/apk-fast-dist/|dist/|g' "$dir/corrective/$n-repro.mjs" > "$TMPDIR/$n.mjs"
  node "$TMPDIR/$n.mjs" post > "$Q/logs/corrective/$n-standalone.log" 2>&1
  echo "$n standalone $?"
done
node --import tsx --test --test-name-pattern='window SIGKILL|task verify help text matches proven window|^verification run (journal|start|terminal|settlement)' src/core/tasks/task.test.ts > "$Q/logs/corrective/windows.log" 2>&1
tail -9 "$Q/logs/corrective/windows.log"
