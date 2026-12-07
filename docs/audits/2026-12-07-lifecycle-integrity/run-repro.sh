#!/usr/bin/env bash
# Adapted APK v0.6.5 reproducer: scoped process kills only, direct JSONL inspection.
# usage: run-repro.sh <apk-entry.js> <workdir>
APK="node $1"
REPO="$2"
rm -rf "$REPO"; mkdir -p "$REPO"; cd "$REPO" || exit 1
run() { echo "\$ apk $*"; $APK "$@" 2>&1; echo "[exit $?]"; }
gate() { echo "### $1 (HEAD $(git rev-parse --short HEAD))"; $APK task gate "$2" 2>&1 | grep -E "^(Gate|Subject)|^  - .*(pass|stale|unavailable|fail|Required|evidence|candidate|blocked)" | cut -c1-300; }
commit() { git add -- "$@"; git commit -qm "$(basename "$1")"; }
evidence_dump() { echo "--- .agentic/evidence.jsonl: $(wc -l < .agentic/evidence.jsonl 2>/dev/null || echo 0) lines"; [ -f .agentic/evidence.jsonl ] && cut -c1-220 .agentic/evidence.jsonl; echo "--- runs journal events:"; for f in .agentic/runs/*.jsonl; do [ -f "$f" ] && echo "[$f]" && cut -c1-200 "$f"; done; }
sleep_pids() { pgrep -f '^sleep 20$' || true; }
scoped_kill_sleep() { local p; for p in $(sleep_pids); do echo "scoped kill $p"; kill -TERM "$p" 2>/dev/null; done; sleep 0.5; for p in $(sleep_pids); do kill -KILL "$p" 2>/dev/null; done; }

git init -q . && git config user.email r@r && git config user.name r
$APK init . >/dev/null 2>&1; git add .; git commit -qm init >/dev/null
run agent register --id worker --platform generic --model none | tail -2
mk() { $APK task create --title "$1" --scope docs --allowed "$2" --type docs --mode maintenance --risk low --verification-json "[{\"id\":\"check\",\"type\":\"automated\",\"required\":true,\"environment\":\"local\",\"profile\":\"deterministic\",\"command\":\"$3\"}]" 2>&1 | grep -E "Created|rror"; }
mk "First" "a.txt" "test -f a.txt"; mk "Second" "b.txt" "test -f b.txt"; mk "Third" "c.txt" "sleep 20"
git add .tasks; git commit -qm tasks
IDS=($(ls .tasks | grep -oE '^[0-9]{4}' | sort | tail -3)); T1=${IDS[0]} T2=${IDS[1]} T3=${IDS[2]}
echo "tasks: $T1 $T2 $T3"

echo "===== A. evidence after bookkeeping (workstream A)"
run claim $T1 --owner worker | tail -3; git add .tasks; git commit -qm claim
echo a > a.txt; commit a.txt
run task verify $T1 --owner worker | grep -E "Result|exit|pass|fail" | head -5
gate "A1 verified" $T1
run done $T1 --owner worker | tail -3
gate "A2 done, task file not committed" $T1
git add .tasks; git commit -qm "record done"
gate "A3 done, task file committed" $T1
run claim $T2 --owner worker | tail -2; git add .tasks; git commit -qm claim2; echo b > b.txt; commit b.txt
gate "A4 another task committed a different file" $T1

echo "===== B. interrupted verification (workstreams C/D)"
run release $T2 --owner worker | tail -2
run claim $T3 --owner worker | tail -2; git add .tasks; git commit -qm claim3; echo c > c.txt; commit c.txt
LOG=$(mktemp -d)
for SIG in TERM KILL; do
  echo "--- SIG$SIG to the apk process after 4 s"
  $APK task verify $T3 --owner worker >"$LOG/$SIG.log" 2>&1 & P=$!
  sleep 4
  SLP=$(sleep_pids); echo "sleep 20 pids while running: ${SLP:-none}"
  kill -$SIG $P; wait $P; echo "verify exit $?"
  tail -3 "$LOG/$SIG.log" | cut -c1-200
  sleep 1
  echo "sleep 20 still alive after apk death: $(sleep_pids | tr '\n' ' ')"
  scoped_kill_sleep
  echo "--- durable state after SIG$SIG:"; evidence_dump | tail -8
  $APK task lock status 2>&1 | head -6
done
echo "--- normal run afterwards"
run task verify $T3 --owner worker | grep -E "Result|exit|lock|pass|fail" | head -5

echo "===== E. workspace list=safe vs cleanup refused (workstreams E/F)"
printf 'node_modules/\n.next/\n' >> .gitignore; git add .gitignore; git commit -qm "ignore artifacts"
run release $T3 --owner worker | tail -1
git add .tasks; git commit -qm "release 0004"
run workspaces prepare --task $T2 --owner worker | tail -3
WT=.apk-workspaces/prepare-0003
WID=$(cd "$WT" && git branch --show-current | sed 's|^apk/workspace/||')
echo "workspace id: $WID"
( cd "$WT" && git add .tasks && git commit -qm "claim bookkeeping"; \
  $APK task verify 0003 --owner worker 2>&1 | grep -E "^Result"; \
  $APK done 0003 --owner worker 2>&1 | tail -2; \
  git add .tasks; git commit -qm "done record" )
mkdir -p "$WT/node_modules/pkg" "$WT/.next"; echo x > "$WT/node_modules/pkg/i.js"
echo "worktree evidence lines: $(wc -l < "$WT/.agentic/evidence.jsonl" 2>/dev/null || echo 0)"
git merge -q "apk/workspace/$WID" -m "integrate workspace" && echo "merged into main"
run workspaces list | head -8
echo "--- cleanup dry-run $WID"; run workspaces cleanup "$WID" | tail -6
echo "--- deadlock proof: delete ignored artifacts + trapped evidence, retry"
rm -rf "$WT/node_modules" "$WT/.next" "$WT/.agentic"
( cd "$WT" && git checkout -- . )
run workspaces cleanup "$WID" | tail -5
run workspaces cleanup "$WID" --apply | tail -5
echo "--- merged evidence for 0003 after apply:"
run task evidence 0003 | head -8
run task gate 0003 | head -6
echo "DONE"