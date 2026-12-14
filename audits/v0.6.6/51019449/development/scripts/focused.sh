#!/bin/bash
set -euo pipefail
Q=tmp/apk/0388
export TMPDIR=$(mktemp -d /tmp/apk-f08-0388.XXXXXXXX)
node --import tsx --test --test-concurrency=1 --test-name-pattern='^(F08|F09|done task gate re-proves historical completion after later task commits|done task gate fails closed for a legacy completion without a snapshot|done task gate fails closed when the completion evidence set is emptied|CLI SIGTERM preserves|CLI SIGKILL leaves|merged epoch: blocked legacy competing|merged lineage: 18 proven commits)' src/core/tasks/task.test.ts src/core/tasks/lifecycle-worktree.test.ts src/cli/cli.test.ts
