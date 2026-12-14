#!/bin/bash
set -euo pipefail
sha=51019449393cf337a1e673926853df79176ae186
test "$(git rev-parse 'v0.6.6^{}')" = "$sha"
test "$(git rev-parse refs/tags/v0.6.6)" = 36660a86664778b1e54621bb91d0f921e0a475d9
test "$(git cat-file -t refs/tags/v0.6.6)" = tag
repo=$PWD
here=$(cd "$(dirname "$0")" && pwd)
t=$(mktemp -d /tmp/apk-066-check.XXXXXXXX)
echo "$t"
mkdir "$t"/{archive,install,upgrade}
git archive v0.6.6 dist package.json |tar -C "$t/archive" -xf -
cd "$t"
if git rev-parse --git-dir 2>/dev/null; then exit 1; fi
project(){
 cd "$t/$1"
 printf '{"name":"published-consumer","private":true,"version":"0.0.0","packageManager":"pnpm@10.28.1"}\n' > package.json
}
install_tag(){
 local cache="$t/$1" v=$2
 test ! -e "$cache"
 export XDG_CACHE_HOME="$cache/xdg" XDG_DATA_HOME="$cache/data" npm_config_store_dir="$cache/store" npm_config_cache_dir="$cache/cache"
 test "$(pnpm --version)" = 10.28.1
 test "$(node --version)" = v22.22.1
 pnpm --version; node --version
 pnpm add -D --store-dir "$cache/store" --cache-dir "$cache/cache" "agentic-project-kit@git+https://github.com/HaidaDaniel/AgenticProjectKit.git#v$v"
 grep -F "AgenticProjectKit#v$v" pnpm-lock.yaml
 grep -F "AgenticProjectKit/tar.gz/$(git -C "$repo" rev-parse "v$v^{}")" pnpm-lock.yaml
 test "$(node -p "require('./node_modules/agentic-project-kit/package.json').version")" = "$v"
 test "$(pnpm exec apk --version)" = "agentic-project-kit $v"
 echo "Verified Git tag v$v and package $v"
}
project install
install_tag first 0.6.6
p="$PWD/node_modules/agentic-project-kit"
diff -qr "$t/archive/dist" "$p/dist"
node - "$t/archive/package.json" "$p/package.json" <<'JS'
const assert=require('node:assert/strict')
const [a,b]=process.argv.slice(2).map(p=>require(p))
for (const key of ['version','name','main','bin','files','dependencies']) assert.deepStrictEqual(a[key],b[key])
console.log(b.name,b.version,b.bin)
JS
for bin in apk apkit agentic-project-kit; do
 echo "$bin"
 pnpm exec "$bin" --version |grep -Fx 'agentic-project-kit 0.6.6'
 pnpm exec "$bin" --help >"$bin.help"
done
cmp apk.help apkit.help; cmp apk.help agentic-project-kit.help
mkdir sample; cd sample
git init -q -b main
git config user.name Fixture
git config user.email fixture@example.invalid
../node_modules/.bin/apk init .
../node_modules/.bin/apkit sync --write
../node_modules/.bin/agentic-project-kit sync
../node_modules/.bin/apk lint
../node_modules/.bin/apk doctor
../node_modules/.bin/apk status
echo 'Cold install and consumer PASS'
project upgrade
install_tag previous 0.6.5
install_tag upgrade-store 0.6.6
diff -qr "$t/archive/dist" node_modules/agentic-project-kit/dist
echo 'Upgrade v0.6.5 to v0.6.6 PASS'
cd "$repo"
bash "$here/adopt.sh" "$p" v0.6.6
