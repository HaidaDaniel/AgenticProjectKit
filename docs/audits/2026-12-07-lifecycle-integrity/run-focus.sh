#!/usr/bin/env bash
# Focused durable-state capture for findings C/D: full evidence.jsonl and run
# journal after SIGTERM and SIGKILL of an in-flight `apk task verify`.
# Unlike run-repro.sh this dumps the JSONL files without truncation so the
# exact record set (and its absence) after each signal is on the record.
# usage: run-focus.sh <apk-entry.js> <workdir>
set -u
APK="node $1"
REPO="$2"
rm -rf "$REPO"; mkdir -p "$REPO"; cd "$REPO" || exit 1
sleep_pids() { pgrep -f '^sleep 20$' || true; }
scoped_kill_sleep() { local p; for p in $(sleep_pids); do kill -TERM "$p" 2>/dev/null; done; sleep 0.3; for p in $(sleep_pids); do kill -KILL "$p" 2>/dev/null; done; }
dump() {
  echo "--- evidence.jsonl (full dump, $( [ -f .agentic/evidence.jsonl ] && wc -l < .agentic/evidence.jsonl || echo 0 ) lines):"
  if [ -f .agentic/evidence.jsonl ]; then cat .agentic/evidence.jsonl; else echo "(absent)"; fi
  echo "--- gate-eligible record count: $( [ -f .agentic/evidence.jsonl ] && grep -c '"gateEligible":[[:space:]]*true' .agentic/evidence.jsonl || echo 0 )"
  echo "--- run journal events (full dump):"
  local f; for f in .agentic/runs/*.jsonl; do [ -f "$f" ] && echo "[$f]" && cat "$f"; done
  echo "--- task file state:"; head -8 .tasks/"$T"-*.md | grep -E "^(Title|State|Owner):" || true
  echo "--- lock status:"; $APK task lock status 2>&1 | head -4
}

git init -q . && git config user.email r@r && git config user.name r
$APK init . >/dev/null 2>&1; git add .; git commit -qm init >/dev/null
$APK agent register --id worker --platform generic --model none >/dev/null 2>&1
$APK task create --title "Focus" --scope docs --allowed "f.txt" --type docs --mode maintenance --risk low \
  --verification-json '[{"id":"check","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"sleep 20"}]' >/dev/null 2>&1
git add .tasks; git commit -qm tasks >/dev/null
T=$(ls .tasks | grep -oE '^[0-9]{4}' | sort | tail -1)
$APK claim "$T" --owner worker 2>&1 | tail -2
git add .tasks; git commit -qm claim >/dev/null
echo f > f.txt; git add f.txt; git commit -qm f >/dev/null
echo "task: $T (verification command: sleep 20)"

echo "===== SIGTERM to the apk process after 4 s"
$APK task verify "$T" --owner worker >"$REPO-term.log" 2>&1 & P=$!
sleep 4; echo "sleep pids while running: $(sleep_pids | tr '\n' ' ')"
kill -TERM $P; wait $P; echo "verify exit $?"
sleep 1; echo "sleep still alive after apk death: $(sleep_pids | tr '\n' ' ')"; scoped_kill_sleep
dump

echo "===== SIGKILL to the apk process after 4 s"
$APK task verify "$T" --owner worker >"$REPO-kill.log" 2>&1 & P=$!
sleep 4; echo "sleep pids while running: $(sleep_pids | tr '\n' ' ')"
kill -KILL $P; wait $P 2>/dev/null; echo "verify exit $?"
sleep 1; echo "sleep still alive after apk death: $(sleep_pids | tr '\n' ' ')"; scoped_kill_sleep
dump
echo FOCUS-DONE