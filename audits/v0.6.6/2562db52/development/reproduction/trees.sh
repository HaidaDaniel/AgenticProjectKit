#!/usr/bin/env bash
# Run in the public APK repository with frozen objects available.
set -euo pipefail
evidence=$(cd "$(dirname "$0")/.." && pwd)
base=66bbdda5c8f66c8ae58cc91d6d8f6267a2b222f9
root=$(git rev-parse --show-toplevel)
mkdir -p "$root/tmp/apk"
scratch=$(mktemp -d "$root/tmp/apk/0387-trees.XXXXXXXX")
export GIT_INDEX_FILE=$scratch/index
export GIT_NO_REPLACE_OBJECTS=1
check_tree() {
  local expected tree
  expected=$(awk -v revision="$1" 'index($1,revision)==1 {print $2}' "$evidence/commits-trees-parents.txt")
  tree=$(git write-tree)
  test "$tree" = "$expected"
  printf '%s %s OK\n' "$1" "$tree"
}
git read-tree "$base"
check_tree "$base"
for name in 3ce5d6a 3bf92ff 2562db5 479f4ec; do
  git apply --cached --whitespace=nowarn "$evidence/patches/$name.patch"
  check_tree "$name"
done
git read-tree "$base"
git apply --cached --whitespace=nowarn "$evidence/patches/0361-from-frozen.patch"
check_tree cb6bec25
