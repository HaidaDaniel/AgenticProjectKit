# Workspace 0310 verification — shared-scope reservations and target claims

## Snapshot and tools

| Item | Value |
| --- | --- |
| APK baseline | `c75cb4b` (0307–0309, 0312, 0313 integrated above audit baseline `5ef5c6b`) |
| Task | 0310 — Reserve and claim APK parallel tasks in their managed worktrees |
| Owner | `opencode-corrective-impl` |
| Git / Node / pnpm | 2.43.0 / 24.22.3 / 10.28.1 |

## Original behavior reproduced

- Two linked worktrees sharing one Git common store each claimed task 0001 under a different registered owner; both callers saw a valid `doing` task and each created its own managed workspace.
- A same-SHA independent clone was indistinguishable by name or commit, although it has a different common store and must remain a separate coordination domain.
- Run binding checked task/run/resource but not the canonical role or owner, so a session issued for another role or owner could be presented as workspace provenance.

## Correction

- `apk-task-reservation-v1` records live in `<git-common-dir>/apk-reservations/` and are visible to every linked checkout. Acquisition is exclusive (`wx`), binds task, owner, checkout identity, common identity, and optional branch/workspace identity, and is idempotent only for an exact match. Lock order is common reservation before checkout task lock. Non-Git directories remain on the legacy single-checkout path because they have no shared common store.
- `claim` acquires the reservation before transitioning the task and releases it if the claim fails; `release` clears it. Managed creation refuses a caller whose owner does not match an existing task reservation and reserves the exact branch by hashed identity before Git mutation.
- `resolveCanonicalRunBinding` additionally proves canonical session `role` and `owner`; workspace creation requires an `implement` session owned by the creating agent. Mismatch, malformed, missing and unavailable states still fail closed without mutation.
- ADR-0105 records the decision and its limits. Policy/generated instruction prose is unchanged: the single renderer also owns generated files outside this task's allowed scope, and the existing policy already directs parallel mutable work to separate worktrees. The generated-instructions sync check therefore remains green.

## Fixture matrix

| Case | Expected | Result |
| --- | --- | --- |
| Same task claimed from primary and linked checkout | One winner; second refused with shared-scope reservation error | Pass |
| Same owner in two linked checkouts | Refused (checkout identity differs) | Pass |
| Distinct task in linked checkout | Succeeds | Pass |
| Independent clone at same HEAD | Separate domain; claim succeeds | Pass |
| Concurrent two-checkout claims | Exactly one winner | Pass |
| Release then reclaim from other checkout | Succeeds after reservation cleared | Pass |
| Session with wrong role or wrong owner | Workspace creation refused before mutation | Pass |
| Blocked → released → reclaimed from another checkout | Reservation cleared on block; reclaim succeeds | Pass |
| Failed creation with explicit branch then retry | Branch reservation released; same branch reusable | Pass |
| Existing single-checkout claim/work/verify/review flow | Unchanged | Pass (full CLI suite passed in full) |

Focused fixture-regression command:

```
node --import tsx --test --test-name-pattern 'workspace claim|workspace run|CLI work rejects another mutable' src/cli/cli.test.ts
```

The focused group passed in full at the final candidate; the full CLI source suite also passed in full after the correction.

## Review cycle

The first independent review returned `changes_requested` with two reproducible lifecycle defects. Terminal and blocked transitions left the shared reservation in place, so a later owner could not reclaim a task after block/release; `done`, `block` and `cancel` now clear the reservation using the original owner, and a failed release is recorded as an `error` run event instead of being silent. Branch reservations were never released, permanently wedging an explicit branch after a failed creation; creation failure paths and successful cleanup now release the exact branch reservation, with the owner carried on the workspace record for cleanup. Release also verifies checkout identity, so a different checkout cannot clear another checkout's reservation. Low non-blocking notes (an unused `targetCheckoutId` hook, Windows path-case hashing, and report precision) are accepted as documented limitations; candidate identity is bound by the canonical evidence, not self-referenced in this report.

## Native oracle, compatibility and limitations

- Native `git worktree add` created the linked checkout; clone separation was checked with independent common directories. Reservation files live only in shared Git administration and do not alter refs, indexes, hooks, branches or checkout content.
- Existing baselines, evidence freshness, candidate identity, gate semantics, single-worktree workflows and v1 task readability remain unchanged. No baseline, session, evidence or review journal is copied across checkouts.
- Reservation is a cooperative APK contract; external processes and arbitrary Git writes are not confined. Literal crash-kill during the reservation write is represented by the exclusive-file and interrupted-claim paths; filesystem-level crashes are not simulated.
- The workspace-first claim/build orchestration remains a documented handoff: reserve, create from a pinned SHA, claim in the target checkout with its baseline, then verify/review against the explicit integration target. No automatic integration or cross-checkout evidence transfer is performed.
