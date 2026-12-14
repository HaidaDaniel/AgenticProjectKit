#!/bin/bash
set -euo pipefail
repo=$PWD
here=$(cd "$(dirname "$0")" && pwd)
t=$(head -1 "$1")
test "$(realpath "$t")" = "$t"
[[ "$t" == /tmp/apk-066-check.???????? ]]
test -f "$t/upgrade/package.json"
test -d "$t/previous/store"
cd "$t/upgrade"
test "$(node -p "require('./node_modules/agentic-project-kit/package.json').version")" = 0.6.5
cp pnpm-lock.yaml "$t/previous.lock"
export XDG_CACHE_HOME="$t/previous/xdg" XDG_DATA_HOME="$t/previous/data"
pnpm add -D --store-dir "$t/previous/store" --cache-dir "$t/previous/cache" "agentic-project-kit@git+https://github.com/HaidaDaniel/AgenticProjectKit.git#v0.6.6"
grep -F "AgenticProjectKit#v0.6.6" pnpm-lock.yaml
grep -F "AgenticProjectKit/tar.gz/51019449393cf337a1e673926853df79176ae186" pnpm-lock.yaml
test "$(node -p "require('./node_modules/agentic-project-kit/package.json').version")" = 0.6.6
pnpm exec apk --version | grep -Fx 'agentic-project-kit 0.6.6'
diff -qr "$t/archive/dist" node_modules/agentic-project-kit/dist
echo 'In-place upgrade using existing project store v0.6.5 to v0.6.6 PASS'
cd "$repo"
bash "$here/adopt.sh" "$t/install/node_modules/agentic-project-kit" v0.6.6
