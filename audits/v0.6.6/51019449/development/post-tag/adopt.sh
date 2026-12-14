#!/bin/bash
set -euo pipefail
pkg=$(realpath "$1")
ref=$2
sha=51019449393cf337a1e673926853df79176ae186
test "$(git rev-parse "$ref^{commit}")" = "$sha"
d=$(mktemp -d /tmp/apk-v066-adopt.XXXXXXXX)
git archive "$ref" | tar -x -C "$d"
diff -qr "$pkg/dist" "$d/dist"
echo "dist identical to git archive $ref at $sha"
find "$pkg/dist" -type f |wc -l
cd "$d"
git init -q -b main
git config user.name "Fixture"
git config user.email "fixture@example.invalid"
git ls-files --others --exclude-standard -z |git add --pathspec-from-file=- --pathspec-file-nul
git commit -qm fixture
cli="$pkg/dist/cli/index.js"
run() {
 local n=$1
 shift
 local out="$d/.git/$n.out"
 rc=0
 node "$cli" "$@" >"$out" 2>&1 || rc=$?
 echo "$n exit $rc"
 if [ "$rc" != 0 ]; then tail -15 "$out"; return "$rc"; fi
 head -3 "$out" |cut -c1-140
}
run preview adopt . --preview
test -z "$(git status --porcelain)"
run apply adopt . --apply
git status --porcelain --untracked-files=all
git diff --exit-code HEAD -- src dist package.json pnpm-lock.yaml
run sync sync
run lint lint
run doctor doctor
run status status
echo 'disposable self-adoption PASS'
