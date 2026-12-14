# Measurement reproduction notes

All measurements are from disposable fixtures or read-only downstream copies.
No production source was instrumented for this research.

## Command benchmark

Fixture: the current checkout, plus read-only copies under `tmp/apk/downstream/`
(`nuts-garden`, `translator-agent`, `media-core`, `release-watcher`).

Each case:

```sh
/usr/bin/time -f '%e %M' -o "$tmp" node <repo>/dist/cli/index.js <command>
```

Two warmups were ignored, then three timed runs. The command table records the
median wall time and peak RSS. Gate commands that exit nonzero still produce a
time/RSS sample; their exit status is not used as a pass.

Git counts:

```sh
strace -f -e trace=execve -o /tmp/trace node <repo>/dist/cli/index.js status --json
grep -c 'execve("/usr/bin/git"' /tmp/trace
```

File reads:

```sh
strace -f -e trace=openat -o /tmp/open.trace node <repo>/dist/cli/index.js status --json
grep -c 'openat(' /tmp/open.trace
grep -c '\.agentic' /tmp/open.trace
```

## Worktree scaling

Disposable Git repository with copied task contracts, 211 task files, 0/8/16/31
detached worktrees; three timed `status --json` runs per count. Fixture construction steps are recorded in `worktree-scaling.json`; the
import graph script is committed at `repro/import-graph.mjs`.

## Verify overhead

Disposable Git repository with one claimed task and one automated `true` check;
three `task verify` runs.

## Source inventory

The committed `repro/import-graph.mjs` script uses the TypeScript AST over
non-test `src/**/*.ts` relative imports. Value, type-only and dynamic imports
are separated; dynamic imports are included in the value graph.
Unique `(from,to)` pairs = 397: 361 value (including 14 dynamic imports) +
40 type-only, with 4 pairs carrying both (36 type-only-only).

## Agent context

`wc -c`/`wc -l` for documents; task contract averages from active `.tasks/*.md`;
`apk prompt` output byte count; 0371 context file sizes summed from the contract
list. Token estimates are bytes/4 approximations.

## Limits

- Downstream copies are not live installations; host load varied.
- Direct JSON.parse counts are not instrumented; aggregate time and journal line
  counts are used instead. This is a documented limitation, not a hidden metric.
- The 1,275-test run and Node 24 c8 OOM are recorded in the release checkpoint;
  they were not re-run by this read-only research.
