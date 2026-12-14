#!/bin/bash
set -euo pipefail
export PYTHONDONTWRITEBYTECODE=1
out=tmp/apk/0388/logs/controls
mkdir -p "$out"
bash docs/audits/v066-final-corrective/replay/run.sh >"$out/driver.log" 2>&1 || { tail -12 "$out/driver.log"; exit 1; }
dir=$(head -1 "$out/driver.log")
cp "$dir"/*.json "$dir"/*.jsonl "$dir"/head "$out/"
export NODE_BINARY=$(command -v node) TMPDIR="$dir" HOME="$dir/home"
for n in 256 1000; do
  APK_CLI="$dir/checkpoint/dist/cli/index.js" python3 docs/research/v066-roadmap/repro/archive-qualification.py --candidate-cli "$PWD/dist/cli/index.js" --expect-candidate complete --receipts "$n" --records 20000 >"$out/archive-$n.json"
done
tail -1 "$out/driver.log"
