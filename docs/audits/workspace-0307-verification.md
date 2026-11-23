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
| Unreadable path probe (EACCES) | Bounded diagnostic reports `path=unreadable` and surviving registration/branch | Pass |
| Malformed intent | Creation fails closed; intent surfaced as `ambiguous` and cleanup-ineligible | Pass |
| Symlinked workspace base | Refused; outside target untouched | Pass |
| Reused existing branch | Native refusal; existing branch tip byte-for-byte unchanged | Pass |
| Pre-add validation failure (unknown baseline) | No intent published | Pass |
| Successful creation | Record and marker written; intent removed; existing behavior unchanged | Pass |
| Pre-add safety checks (unsafe name, wrong owner, root/escape/foreign/collision) | Unchanged refusals | Pass (existing suite) |
| Run/resource binding, candidate/revision records, cleanup safety | Unchanged | Pass (existing suite) |

Fixtures not reduced to a deterministic unit test are exercised by the disposable shell reproducers under `tmp/apk/0307-repro/`: `post-checkout` commit plus receipt failure, failing hook after registration, and native Git oracle comparison. A literal `kill -9` of the APK parent while a hook waits is represented by the equivalent surviving-state fixture (hook commits, then the add fails); the durable intent makes both indistinguishable to recovery. Traversal is covered by the existing unsafe-name fixture; "branch movement" and "path replacement" are represented by the corrupt-admin and ambiguous-retry fixtures. Valid missing-base is the ordinary successful-create path because the seed has no `.apk-workspaces` directory.

Focused fixture-regression command:

```
node --import tsx --test --test-name-pattern 'workspace create|workspace creation' src/cli/cli.test.ts
```

Result: 12 passed, 0 failed. Broader workspace group (`workspace|CLI workspaces`): 17 passed, 0 failed at the earlier candidate; the expanded group is re-run in canonical verification for the final candidate.

## Review cycle

The first independent review of candidate `f454872` returned `changes_requested`. It identified (1) verification records written without a registered owner and therefore not gate-eligible, (2) missing fixtures for several acceptance cases, (3) an EACCES probe that could drop the bounded diagnostic, (4) malformed intents being silently invisible, and (5) a lock-release error masking the original cause. The successor candidate corrects all five: probes are tri-state (`present`/`absent`/`unreadable`) and fail closed on unreadable state, malformed intents are surfaced and block creation, the original error cause is captured before lock release, verification is re-recorded under the registered owner, and the fixture matrix above is expanded.

## Native oracle and compatibility

- `git for-each-ref --contains <hook-tip>` reports `refs/heads/apk/workspace/<id>` after a failed receipt, proving the unique commit retains a ref.
- `git worktree list --porcelain` and `git for-each-ref refs/heads` confirm the surviving checkout and branch after both failure classes.
- Legacy records, independent clones and unrelated Git administration bytes were untouched in every fixture. No global prune, reset, force push or destructive branch deletion was used.
- Downstream Nuts Garden and Translator Agent were evidence sources only; no actual worktree was modified. Their observed external, stale and damaged registrations remain outside APK creation authority.

## Residual limitations

- Git hooks, external writers and OS processes retain their own permissions. APK locks coordinate cooperating commands; they do not confine arbitrary writers or symlink-replacement races.
- A crash after native add but before publication is intentionally left as an inspectable intent; automatic repair or relocation is out of scope and requires an operator decision.
