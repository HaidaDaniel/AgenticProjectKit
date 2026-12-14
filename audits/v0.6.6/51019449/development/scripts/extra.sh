#!/bin/bash
set -euo pipefail
export APK_CLI="$PWD/dist/cli/index.js" NODE_BINARY="$(command -v node)"
for test in git-parity gate-integrity removal-retry; do
  python3 -B "docs/audits/v066-final-corrective/replay/$test.py" >"tmp/apk/0388/logs/$test.json"
done
