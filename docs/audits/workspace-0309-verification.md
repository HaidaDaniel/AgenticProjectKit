# Workspace 0309 verification — read-only common Git worktree inventory

## Snapshot and tools

| Item | Value |
| --- | --- |
| APK baseline | `19855a1` (0307 and 0308 candidate/lifecycle commits integrated above audit baseline `5ef5c6b`) |
| Task | 0309 — Expose a read-only common Git worktree inventory |
| Owner | `opencode-corrective-impl` |
| Git / Node / pnpm | 2.43.0 / 24.22.3 / 10.28.1 |
| Native oracle | `git worktree list --porcelain -z`, `git rev-parse --show-toplevel/--git-common-dir`, `git cat-file -e` |

All fixtures were disposable repositories under ignored `tmp/apk/`. Existing prunable worktrees, downstream checkouts and unrelated WIP were observed only and never pruned, locked or repaired.

## Original behavior reproduced

- `git worktree list --porcelain` was parsed line by line, dropping locked/prunable annotations and cannot represent paths containing newlines.
- APK listed only local record files; native registrations without a record were invisible, and a linked cwd produced no common-store view.
- The parser had no notion of common-directory identity, damaged HEAD, or binding confidence, so names and equal commits could be mistaken for ownership.

## Correction

- `parseGitWorktreePorcelain` handles NUL-delimited native porcelain with an explicit line-parser fallback and records `locked`, `prunable`, `bare`, `detached`, `branch` and `HEAD` without truncation.
- `listCommonGitWorktreeInventory` resolves the primary worktree, common directory and independent-clone boundary separately, then joins exact records, marker/admin proof and creation intents. It classifies primary, managed (proved), unmanaged internal/external, stale, locked, detached, damaged, missing, unregistered and ambiguous entries with bounded current ref/HEAD and explicit `ownership`/`bindingConfidence`.
- Ownership requires matching record, marker, worktree id, branch, repository identity and common-directory containment. It is never inferred from a name, branch hint, remote-tracking ref or equal commit.
- Discovery is strictly read-only. Absolute paths are emitted only under `--paths`; the versioned JSON protocol `apk-worktree-inventory-v1` is additive to existing `list`/`status` output.
- `apk status` adds bounded warnings from native-only stale/locked/damaged/ambiguous entries and explicit inventory diagnostics; it connects task provenance to proved ownership only.

## Fixture matrix

| Case | Expected | Result |
| --- | --- | --- |
| Primary and linked cwd | Same registration set and same common directory; no nested base | Pass |
| Proved managed workspace | `state=managed`, `ownership=proved`, correct task/workspace id | Pass |
| Native locked registration | `state=locked`, no ownership inference | Pass |
| Stale/prunable detached registration | `state=stale`, preserved with prunable reason | Pass |
| Corrupt HEAD object | `state=damaged`, diagnostic recorded | Pass |
| Newline path | Parsed intact under NUL porcelain | Pass |
| Independent clone at same HEAD | Different common dir and repository id; no proved ownership | Pass |
| Line-parser fallback | Locked/prunable fields retained; diagnostic emitted | Pass |
| Before/after inventory | Native registration output byte-for-byte unchanged | Pass |

Focused fixture-regression command:

```
node --import tsx --test --test-name-pattern 'workspace inventory|CLI workspaces' src/cli/cli.test.ts
```

Result: 6 passed, 0 failed. Broader workspace/status group: 48 passed, 0 failed.

## Native oracle, compatibility and limitations

- Locked, stale and damaged registrations were compared with `git worktree list --porcelain -z` and `git cat-file -e`; no cleanup, prune, unlock or repair was invoked.
- Existing workspace records, intents, the damaged Nuts Garden checkout, Translator Agent registrations and the pre-existing prunable worktrees kept their bytes and meaning.
- Unsupported-Git fallback is a documented degraded mode (`complete: false`); the inventory never substitutes an empty healthy-looking result for an enumeration failure.
- Unreadable external filesystems, ACL/root cases and true concurrent registration churn were not exercised; the inventory is an observation, not a transient-correctness guarantee.
