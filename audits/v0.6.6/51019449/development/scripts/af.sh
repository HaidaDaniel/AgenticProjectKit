#!/bin/bash
set -euo pipefail
here=$PWD
out=$here/tmp/apk/0388/logs
r=$(mktemp -d "$here/tmp/apk/af.XXXXXXXX")
export HOME="$r/home" TMPDIR="$r"
mkdir "$HOME"
# Restrict the historical harness's sleep observations and signals to the exact disposable cwd.
pgrep() {
 local pid
 for pid in $(command pgrep "$@" || true); do
   if [[ $(readlink "/proc/$pid/cwd") == "$PWD" ]]; then echo "$pid"; fi
 done
}
export -f pgrep
for test in repro focus; do
 bash "docs/audits/2026-12-07-lifecycle-integrity/run-$test.sh" "$here/dist/cli/index.js" "$r/$test" >"$out/af-$test.log" 2>&1
 cp "$r/$test/.agentic/verification-runs.jsonl" "$out/$test-verifications.jsonl"
done
