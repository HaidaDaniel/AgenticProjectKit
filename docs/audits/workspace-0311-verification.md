# Workspace 0311 verification — explicit ownership-proof adoption

## Snapshot and tools

| Item | Value |
| --- | --- |
| APK baseline | `c66532d` (0307–0310 integrated above audit baseline `5ef5c6b`) |
| Task | 0311 — Register existing APK worktrees only with explicit ownership proof |
| Owner | `opencode-corrective-impl` |
| Git / Node / pnpm | 2.43.0 / 24.22.3 / 10.28.1 |

## Original behavior reproduced

- Names, branch refs and equal commits were the only signals available for an existing worktree; no command could register proven in-base ownership without implicitly claiming authority over existing Git data.
- A raw detached registration or an independent clone at the same HEAD could be mistaken for an owned workspace by name.

## Correction

- `apk workspaces adopt <id> --task <id> --owner <agent> --actor <operator> [--authorization <sha256>] [--apply] [--json]` provides read-only preview and explicit registration.
- The operator authorization is a SHA-256 digest computed externally over a canonical fact set: protocol, common id, repository id, workspace id, task, owner, actor, branch, HEAD and reservation checkout id. Preview reports the observed facts and the expected digest so the operator can compare an independently computed value; a supplied digest is recomputed and must match exactly.
- Adoption resolves exact common identity, an immediate in-base path, an exact live native registration, a contained Git administration directory, an attached branch, a readable HEAD object, a matching existing marker (if any), an open claimed task with a baseline owned by the requested owner, and a compatible shared reservation. The reservation is rebound to the target checkout only after successful record publication.
- Publication uses exclusive marker and record writes; failure removes only a just-written marker and leaves Git refs, branch, worktree content and prior journals intact. The new record carries the owner so 0308 cleanup can reconcile the branch reservation. No candidate, approval or review history is inferred, and an adopted workspace remains cleanup-ineligible while its task is open.

## Fixture matrix

| Case | Expected | Result |
| --- | --- | --- |
| Exact in-base registration with correct digest | Preview facts; apply registers marker and record | Pass |
| Wrong digest | Refused before any record or marker write | Pass |
| Wrong owner | Refused (task ownership) | Pass |
| Detached registration | Refused | Pass |
| Locked registration | Refused | Pass |
| Plain directory without native registration | Refused | Pass |
| HEAD advanced between preview and apply | Digest mismatch; nothing registered | Pass |
| Adopted workspace cleanup | Held on terminal lifecycle proof | Pass |
| Reservation rebind fails before publication | No marker or record written; retry with same proof succeeds | Pass |
| Existing workspace creation/claim/inventory suites | No regressions | Pass (full CLI suite passed in full) |

Focused fixture-regression command:

```
node --import tsx --test --test-name-pattern 'workspace registration|workspace adoption' src/cli/cli.test.ts
```

Result: 3 passed, 0 failed.

## Review cycle

The first independent review returned `changes_requested` for a post-publication failure path: a reservation rebind that failed after the record was written removed the just-written marker, leaving a record without proof and blocking retry. The successor moves reservation rebind ahead of marker and record publication, tracks whether the record was published, and only removes a just-written marker when no record exists; a genuine post-publication failure now reports that the record is published and requires inspection. A disposable fixture proves a rebind failure writes nothing and retries with the same operator digest. Low documentation notes about the unimplemented authorized-epoch variant are stated in Limitations; candidate identity is bound by canonical evidence rather than self-referenced here.

## Native oracle, downstream and limitations

- Native `git worktree add`, `git worktree lock` and `git checkout --detach` produced the fixture states; `git cat-file -e` proved HEAD readability. No real downstream worktree, branch or checkout was modified. Nuts Garden and Translator Agent remained evidence sources only.
- The authorization digest is a cooperative operator assertion, not a cryptographic signature or host identity proof. An operator who supplies a digest for facts they independently verified authorizes registration; APK does not establish who computed it.
- The authorized-existing-epoch variant of target-checkout proof is not implemented; adoption requires an open claim baseline in the primary checkout. Cross-checkout release timing and filesystem-level crash injection were not exercised.
- Discovery metadata for external paths remains observation-only; adoption never relocates or deletes an existing checkout.
