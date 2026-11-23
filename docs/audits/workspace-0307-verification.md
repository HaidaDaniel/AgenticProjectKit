# Workspace 0307 verification — safe creation and crash recovery

## Snapshot and tools

| Item | Value |
| --- | --- |
| APK baseline | `5ef5c6b57f65f3c7a29dc4023e8b7ecde3730516` (`main`, reconciliation of the workspace safety audit) |
| Task | 0307 — Prevent destructive rollback during APK workspace creation |
| Owner | `opencode-corrective-impl` |
| Development worktree | native `git worktree add` branch `corrective/workspace-safety-0307-0313` (APK workspace commands were not used to manage real development worktrees) |
| Git | 2.43.0 |
| Node | 24.22.3 |
| pnpm | 10.28.1 |
| Native Git oracle | `git worktree list --porcelain`, `git for-each-ref --contains`, `git show-ref`, `git cat-file -t` |

All destructive and interruption fixtures were newly created disposable Git repositories under the ignored `tmp/apk/` scratch area. No existing branch, checkout, worktree registration, downstream repository or unrelated WIP was mutated.

## Reproduced original failures (before correction)

| Fixture | Reproduction | Observed pre-fix result |
| --- | --- | --- |
| R1 receipt failure | Seeded repository with committed task 0001, tracked file and ignores. `post-checkout` hook wrote untracked and ignored files, committed an empty change advancing the new branch, recorded its tip outside the checkout, and replaced the primary receipt directory with a regular file. | APK exited nonzero; the checkout was force-removed, branch `apk/workspace/<id>` was deleted with `git branch -D`, and `git for-each-ref --contains <unique-tip>` found no ref. Only the unreferenced commit object remained. |
| R2 native add failure | `post-checkout` hook wrote untracked and ignored files, committed an empty change, then exited 42. | `git worktree add` failed; the path, registration and branch survived, but APK listed zero workspaces and wrote no record. Native Git and APK disagreed about reality. |

## Correction

- A durable `apk-workspace-intent-v1` record is written exclusively under `.agentic/workspaces/intents/` before any Git worktree mutation. It pins task, owner, branch, initial SHA, destination, repository identity and worktree identity.
- Prior intents are reconciled before mutation: a blueprint with no surviving native state is retired for a safe retry; one with surviving state fails closed with a bounded diagnostic. Duplicate, stale/foreign-host lock and ambiguous retry paths are distinguished from transaction state.
- The forced rollback helper (`git worktree remove --force` and `git branch -D`) was removed. Every Git-add and receipt/marker failure path rethrows with a bounded `Surviving creation state:` summary covering intent, path, registration, branch, marker and record. Lock-release errors cannot mask that summary.
- Before the exclusive marker write, APK verifies the lexical/real destination, the common Git directory, the worktree `.git` pointer, the administration `gitdir` back-pointer and the worktree identity. Unexpected symlinks, file types or admin mismatches are refused without disposal.
- Pending intents are surfaced in the read-only workspace inventory as `ambiguous`, `safeToCleanup: false`, with explicit inspection guidance.

## Fixture matrix (post-fix)

| Case | Expected | Result |
| --- | --- | --- |
| R1 receipt publication failure | Nonzero exit; checkout files and unique commit ref survive; bounded diagnostic; no rollback language | Pass |
| R2 failed add with hook commit | Nonzero exit; path, registration and branch survive; pending intent visible; retry refused | Pass |
| Dead intent, nothing materialized | Intent retired; creation succeeds | Pass |
| Corrupted administration `gitdir` pointer | Refused before marker; checkout and branch survive | Pass |
| Successful creation | Record and marker written; intent removed; existing behavior unchanged | Pass |
| Pre-add safety checks (unsafe name, wrong owner, root/escape/foreign/collision) | Unchanged refusals | Pass (existing suite) |
| Run/resource binding, candidate/revision records, cleanup safety | Unchanged | Pass (existing suite) |

Focused fixture-regression command:

```
node --import tsx --test --test-name-pattern 'workspace create|workspace creation' src/cli/cli.test.ts
```

Result: 7 passed, 0 failed. Broader workspace group (`workspace|CLI workspaces`): 17 passed, 0 failed.

## Native oracle and compatibility

- `git for-each-ref --contains <hook-tip>` reports `refs/heads/apk/workspace/<id>` after a failed receipt, proving the unique commit retains a ref.
- `git worktree list --porcelain` and `git for-each-ref refs/heads` confirm the surviving checkout and branch after both failure classes.
- Legacy records, independent clones and unrelated Git administration bytes were untouched in every fixture. No global prune, reset, force push or destructive branch deletion was used.
- Downstream Nuts Garden and Translator Agent were evidence sources only; no actual worktree was modified. Their observed external, stale and damaged registrations remain outside APK creation authority.

## Residual limitations

- Git hooks, external writers and OS processes retain their own permissions. APK locks coordinate cooperating commands; they do not confine arbitrary writers or symlink-replacement races.
- A crash after native add but before publication is intentionally left as an inspectable intent; automatic repair or relocation is out of scope and requires an operator decision.
