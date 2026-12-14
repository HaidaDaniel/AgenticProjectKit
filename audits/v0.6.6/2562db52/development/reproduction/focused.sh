#!/usr/bin/env bash
# Run with dependencies installed inside the reconstructed 2562db52 tree.
set -euo pipefail
evidence=$(cd "$(dirname "$0")/.." && pwd)
mkdir -p tmp/apk
dir=$(mktemp -d tmp/apk/0387-qualification.XXXXXXXX)
cp "$evidence"/reproduction/*2562db52.test.ts "$dir/"
node --import tsx --test --test-name-pattern='blocked legacy competing|18 proven commits' src/core/tasks/lifecycle-worktree.test.ts
node --import tsx --test "$dir/"*2562db52.test.ts
