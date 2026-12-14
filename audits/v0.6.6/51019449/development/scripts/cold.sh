#!/bin/bash
set -euo pipefail
sha=51019449393cf337a1e673926853df79176ae186
tmp=$(mktemp -d /tmp/apk-cold-0388.XXXXXXXX)
cd "$tmp"
export XDG_CACHE_HOME="$tmp/cache" XDG_DATA_HOME="$tmp/data" npm_config_store_dir="$tmp/store"
test ! -e "$tmp/store"
printf '{"packageManager":"pnpm@10.28.1","name":"cold-0388","private":true,"version":"0.0.0"}\n' >package.json
git rev-parse --git-dir 2>/dev/null && exit 1
test "$(pnpm --version)" = "10.28.1"; pnpm --version; node --version
pnpm add --store-dir="$tmp/store" -D "agentic-project-kit@git+https://github.com/HaidaDaniel/AgenticProjectKit.git#$sha"
grep -F "$sha" pnpm-lock.yaml
node -p "require('./node_modules/agentic-project-kit/package.json').version"
test "$(node -p "require('./node_modules/agentic-project-kit/package.json').version")" = 0.6.6
for bin in apk apkit agentic-project-kit; do
 echo "Alias $bin"; pnpm exec "$bin" --version | tee version.txt
 grep -F '0.6.6' version.txt
 pnpm exec "$bin" --help >"$bin.help"
done
cmp apk.help apkit.help; cmp apk.help agentic-project-kit.help
mkdir consumer; cd consumer; git init -q
../node_modules/.bin/apk init .
../node_modules/.bin/apkit sync --write
../node_modules/.bin/apkit sync
../node_modules/.bin/agentic-project-kit lint
echo 'Cold install and aliases PASS'
