# Workspace 0308 verification — retained data and integration proof before removal

## Snapshot and tools

| Item | Value |
| --- | --- |
| APK task baseline | `2a368a101bbc92b8a26f24eea9961c4e64119bb0` (task 0307 candidate `c0015df` and lifecycle `2a368a1` already integrated above audit baseline `5ef5c6b57f65f3c7a29dc4023e8b7ecde3730516`) |
| Candidate identity | Bound by the append-only canonical verification and review evidence at the exact committed candidate; this report deliberately does not self-reference its containing commit SHA. |
| Task | 0308 — Require retained data and integration proof before exact workspace removal |
| Owner | `opencode-corrective-impl` |
| Development worktree | native `git worktree add` branch `corrective/workspace-safety-0307-0313` |
| Git / Node / pnpm | 2.43.0 / 24.22.3 / 10.28.1 |
| Native oracle | `git worktree list --porcelain`, `git for-each-ref --contains`, `git merge-base --is-ancestor`, `git cat-file -t`, `git show-ref` |

All destructive fixtures were newly created disposable repositories under ignored `tmp/apk/`. No existing branch, checkout, worktree registration, record, downstream repository or unrelated WIP was modified. The damaged Nuts Garden checkout and the Translator Agent worktrees were evidence sources only.

## Reproduced original failures

| Fixture | Reproduction | Observed pre-fix result |
| --- | --- | --- |
| R1 hidden data | Created a managed workspace, wrote an ordinary untracked `secret.txt`, set `status.showUntrackedFiles no` in the worktree, and created an ignored nested Git repository with its own unique commit. | `git status --porcelain` appeared empty; cleanup applied and deleted both the untracked file and the nested repository's working tree and object store. |
| R2 unintegrated branch / prune | Committed unique branch-only work in the managed worktree, registered an unrelated detached worktree, deleted its directory and aged its admin entry three weeks. | Cleanup applied although `merge-base --is-ancestor <tip> main` failed and `refs/remotes` was empty; the managed branch retained the unintegrated tip and `git worktree prune` deleted the unrelated admin directory. |

## Correction

- Preview (`cleanup` without `--apply`) is read-only: it acquires no lock, creates no record directory and touches no Git administration. Requested id, record filename and embedded id are bound before any consideration of removal.
- Exact checkout removal is classified separately from stale metadata retirement. Apply requires authoritative terminal task lifecycle, a retained candidate commit, and ancestry of the candidate and the actual managed branch tip from a frozen named local target branch (`--target`, default primary current branch). Nominal integration, a terminal task alone, remote-tracking refs, or a branch ahead of its creation SHA are not authority.
- Content inspection reads `git status --porcelain=v1 --untracked-files=all --ignored=matching -z` with explicit flags and cross-checks an independent bounded directory inventory against `git ls-files`. Hidden untracked files, ignored nested repositories, symlinks, unreadable directories, excessive depth/count and in-flight Git markers (`MERGE_HEAD`, `REBASE_HEAD`, `index.lock`, etc.) all hold the cleanup.
- The exact registration, branch tip, marker, path and target are re-verified immediately before a single unforced `git worktree remove`. Global prune, branch deletion, reset and unconditional metadata unlink were removed. Native failure and uncertain post-removal metadata failure produce distinct actionable errors.
- Stale metadata retirement is a narrow path requiring repository identity, no path and no registration; it preserves all unrelated records and admin bytes.

## Fixture matrix (post-fix)

| Case | Expected | Result |
| --- | --- | --- |
| Config-hidden ordinary untracked file | Hold; file and checkout survive | Pass |
| Ignored nested repository with unique commit | Hold; unique commit still readable | Pass |
| Skip-worktree and assume-unchanged tracked content | Hold via `git ls-files -v` index-flag detection; unique on-disk content survives | Pass |
| Unintegrated / ahead managed branch tip | Hold; checkout and branch tip survive | Pass |
| Unrelated stale detached registration | Applied cleanup; unrelated admin dir survives | Pass |
| Native `index.lock` / in-flight operation | Hold; checkout survives | Pass |
| Preview of missing id | Exit 1 with no `.agentic/workspaces` created | Pass |
| Requested id vs embedded id mismatch | Refused before mutation | Pass |
| Terminal task + named integrated target + clean exclusive content | Applied; branch and unrelated registrations preserved | Pass |
| Run-bound resource divergence, dirty/unmerged, root/escape/foreign cases | Unchanged refusals | Pass (existing suite) |

Focused fixture-regression command:

```
node --import tsx --test --test-name-pattern 'workspace cleanup|workspace safety|workspace stale|workspace run lifecycle' src/cli/cli.test.ts
```

The broader workspace group (`workspace|CLI workspaces`) passed in full after the correction, including all creation fixtures from 0307. The focused fixture-regression group passed 13/13 at the final candidate.

## Review cycle

The first independent review of candidate `b27d954` returned `changes_requested`. It reproduced a high-severity gap: tracked content hidden behind `skip-worktree` or `assume-unchanged` index flags was not detected by `git status` or by index path membership, so cleanup could delete unique on-disk data. The successor candidate detects sparse and assume-unchanged flags through `git ls-files -v -z` and holds unconditionally on any such entry, with positive fixtures for both flag classes. The review also noted that the report named the audit baseline rather than the task baseline and did not bind the candidate SHA, and that the task-system prose claimed an operator-quiescence path that is not implemented; both documentation points were corrected (authoritative terminal task lifecycle is the implemented proof).

## Native oracle and compatibility

- The unique nested commit remained readable with `git cat-file -t` after a held cleanup, proving no object store was destroyed.
- `git for-each-ref --contains` continued to show the managed branch after a held cleanup; no branch ref was deleted in any fixture.
- `git worktree list --porcelain` and direct admin-path checks confirmed unrelated registrations survive a successful cleanup.
- Legacy record shapes, run/resource binding, stale Translator-style entries and Nuts Garden alternative/integration refs were not rewritten or inferred. No upstream fetch, force push, reset or global prune was performed.

## Trust assumptions and limitations

- Settlement assumes an exclusive maintenance window. A writer that creates ignored data between the final observation and native removal is an external race; APK does not claim an OS-level confinement boundary.
- Hermetic proof of a running external process cannot be produced from repository state alone. APK uses authoritative terminal task lifecycle plus integration and content proof; operators must still coordinate live writers.
- "Retained evidence" is the primary checkout's append-only evidence ledger and workspace receipt. The receipt is retired only after successful native removal; the candidate is retained by ancestry from the named target.
