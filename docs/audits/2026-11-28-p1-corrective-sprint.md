# P1 Corrective Sprint — Evidence Report

Date: 2026-11-28
Baseline: `main` / `origin/main` at `4b9025ca4809f433442de3f21d73bfcecda05e4f`
Release under test: `v0.6.2` (peeled `b4df405205e6ea66ae88c1093ea9bd6ae28080a0`)
Coordinator: `opencode-p1-corrective`

This report records the P1 corrective sprint. It is the durable evidence artifact for Tasks 0329-0332. The independent audit that motivated the sprint is at `/tmp/opencode/apk-audit-2026-11-28/REPORT.md` (disposable, unpublished).

## Scope

1. Restore canonical release-gate test discovery and the mutation-boundary guard (Task 0329).
2. Serialize recovery and claim ownership across linked checkouts (Task 0330).
3. Make managed workspace ownership usable from its own checkout (Task 0331).
4. Correct Tasks 0326-0328 contracts (Task 0332).

No `v0.6.2` tag, release, downstream repository, or task history is rewritten.

---

## Phase 1 — Release-gate integrity (Task 0329)

### Pre-fix observation (HEAD `4b9025c`, shipped `v0.6.2`)

`package.json` `test:source` selected 21 files. Four tracked test suites were never run by `pnpm test`, `pnpm quality`, `pnpm quality:ci`, `pnpm release:check`, or CI:

- `src/core/config/mutation-boundary.test.ts`
- `src/core/security/verdict-oracle.test.ts`
- `src/core/audit/lint.test.ts`
- `src/core/perf/index.test.ts`

Running the four directly:

```text
$ node --import tsx --test src/core/config/mutation-boundary.test.ts
# exit 1: missing file-level decisions for
#   src/core/tasks/claim-recovery.ts
#   src/core/tasks/reconciliation.ts
#   src/core/workspaces/adoption.ts
#   src/core/workspaces/reservations.ts

$ node scripts/test-source.mjs <four suites>
# tests 34, pass 33, fail 1 (mutation-boundary)
```

The pre-fix per-site inventory was also stale for `src/core/workspaces/index.ts`: `cleanupCreatedWorktree::mkdir` no longer existed, and `newWorkspaceId::mkdir`, `removeWorkspaceIntent::unlink`, `writeWorkspaceIntent::mkdir`, and `writeWorkspaceIntent::writeFile` were undiscovered by the matrix.

### Pre-fix suite inventory

| Suite | Selected before | Result before |
|---|---|---|
| `src/core/config/mutation-boundary.test.ts` | no | **fail** (4 missing file decisions) |
| `src/core/security/verdict-oracle.test.ts` | no | pass |
| `src/core/audit/lint.test.ts` | no | pass |
| `src/core/perf/index.test.ts` | no | pass |
| other 21 tracked suites | yes | pass |

### Correction

- Added all four suites to `package.json` `test:source`.
- Completed the mutation-boundary `MUTATION_DECISIONS` for the four mutation-owning modules with explicit trust-boundary reasons:
  - `claim-recovery.ts` — repository-contained (contained `.agentic` audit + validated common-store lock id).
  - `reconciliation.ts` — repository-contained (contained `.agentic` audit + validated common-store lock id).
  - `workspaces/adoption.ts` — external-owned (operator-proven managed worktree administration plus contained record store; rollback removes only the just-written marker).
  - `workspaces/reservations.ts` — repository-contained (exclusive reservation under the shared Git common directory with validated ids and containment).
- Completed the per-site matrix for all 18 new call sites and refreshed the stale `workspaces/index.ts` entries and the SHA-256 site fingerprint (`2087b0c0ef1159d176c12710511975809df497a97a067bb905939d36b2e15c36`).
- Added `scripts/check-test-discovery.test.mjs` and wired it into `test:docs` (and therefore `quality:static` and CI). It fails when a tracked `src/**/*.test.ts` is neither selected nor explicitly excluded, rejects duplicates and missing paths, requires the four safety suites explicitly, and self-tests that a newly added unselected suite is detected.
- No assertion or coverage threshold was weakened.

### Post-fix observation

```text
$ node --import tsx --test src/core/config/mutation-boundary.test.ts
# tests 4, pass 4, fail 0

$ node --test scripts/check-test-discovery.test.mjs
# tests 3, pass 3, fail 0

$ pnpm test:docs
# tests 34, pass 34, fail 0

$ node scripts/test-source.mjs <four suites>
# tests 34, pass 34, fail 0
```

### Post-fix suite inventory

All tracked `src/**/*.test.ts` suites are selected; the explicit exclusion list is empty. The canonical gate now runs 25 source suites plus the discovery guard.

---

## Phase 2 — Recovery and claim exclusivity (Task 0330)

### Confirmed pre-fix defect

The independent audit reproduced the two-owner race from the supported orphan-reservation state (reservation exists while the task is `todo`): direct API 40/40 and CLI 6/8 iterations ended with the primary checkout `doing/owner-a` and the shared reservation deleted after recovery, so a later linked-checkout claim for `owner-b` succeeded. The code path was:

- recovery held `apk-recovery-locks/<task>.lock` and the invoking checkout's local task lock (`src/core/tasks/claim-recovery.ts`);
- `claimTask` acquired the shared reservation and then the invoking checkout's local task lock, and never took the recovery lock (`src/core/tasks/workflow.ts`);
- recovery force-released the reservation with a read-then-unlink helper (`src/core/workspaces/reservations.ts`).

The baseline source under test is byte-identical to `v0.6.2` (`git diff v0.6.2 HEAD -- src` is empty), so the audit reproduction applies directly to this sprint baseline.

### Correction

- Added `src/core/tasks/common-lock.ts`: one shared per-task coordination lock at `<git-common-dir>/apk-task-locks/<task>.lock`, or `.agentic/task-locks/<task>.lock` outside Git, using the existing local-lock metadata, stale/liveness inspection and recovery.
- Documented and enforced the shared-lock-first protocol: the common coordination lock is always acquired first; claim then acquires the reservation before the checkout-local lock, recovery holds the checkout-local lock while rebinding, and adoption mutates the reservation under the shared lock. No operation acquires the shared lock while holding the reservation or a local lock.
- `claim`, every ownership transition, `done`, `epoch` and operator recovery now acquire the shared lock. Claim waits up to 5 s for a concurrent recovery; recovery refuses immediately (`timeoutMs: 0`) with a clear `Task coordination lock exists` diagnostic when another owner is active.
- Every operation re-reads task state, owner and reservation after acquiring the complete lock set. Claim acquires the reservation only inside the shared lock, so a recovery cannot delete a freshly published claim reservation between the read and the task write.
- The reservation remains the ownership authority; the coordination lock is serialization only. Independent clones keep separate Git common stores and remain separate coordination domains.
- The mutation-boundary inventory was updated for the removed private recovery-lock mutation sites (new site fingerprint `460a052465d32f62996f9483a572d3f23865a61fa13e298c174566864541c4e2`).

### Post-fix evidence

Two deterministic barrier tests were added to `src/core/tasks/task.test.ts`; they use `afterAcquire` to hold the shared lock and a real linked `git worktree`, with no timing-only assertion:

- `claim and recovery serialize on the shared lock and never leave two owners` — claim holds the lock; recovery must wait; after release the invariant is at most one `doing` task across primary and linked checkouts and a reservation owner that matches it; a competing `owner-b` claim in the linked checkout cannot create a second owner.
- `recovery and claim serialize when recovery wins and never leave two owners` — recovery holds the lock and transfers the orphan to `owner-b`; the waiting `owner-a` claim is refused; exactly one `doing` task and a matching `owner-b` reservation remain.
- The existing held-lock test now holds the real shared coordination lock and asserts the `Task coordination lock exists` refusal.

Observed after the correction:

```text
$ node scripts/test-source.mjs src/core/tasks/task.test.ts src/cli/cli.test.ts src/core/config/mutation-boundary.test.ts
# tests 588, pass 588, fail 0
```

### Independent-review finding and correction

The first independent review found a remaining P1 that the lock alone did not close: task Markdown is checkout-local, so a recovery invoked from a sibling checkout still read `todo/none` while the primary checkout held a live `doing/owner-a` claim and its reservation. After the shared lock serialized the two, the sibling recovery could still classify the live reservation as an orphan and force-release it, leaving `doing/owner-a` without a reservation and allowing a later sibling claim to create a second owner. The reviewer reproduced this with real linked worktrees.

Correction: `reservationCheckoutBinding` in `src/core/workspaces/reservations.ts` resolves a reservation's `checkoutId` against the invoking checkout and every live `git worktree list --porcelain -z` path. Recovery now fails closed with the owning checkout path when the reservation is still bound to another registered checkout, and only treats a different-checkout reservation as an orphan when that checkout is no longer registered (for example deleted). This preserves recoverability for a deleted owner while refusing a stale sibling read.

Additional deterministic tests:

- `sibling recovery cannot release a live claim in another checkout` — claim in primary; recovery from a linked worktree is refused with `run recovery from that checkout`; the reservation and `doing/owner-a` survive; a linked `owner-b` claim is refused.
- `recovery may clear a reservation whose owning checkout is gone` — a reservation bound to an unregistered checkout id is cleared as an orphan.

The six concurrency/recovery tests pass (`tests 6, pass 6`), and the reviewer's reproduction no longer produces two owners. ADR-0114 records the decision. No owner or checkout fencing was weakened.

### Second-review P2 corrections

The re-review accepted the P1 fix and asked for four proportional corrections, all applied:

- Adoption now performs its reservation rebind/restore under the same shared task coordination lock (`src/core/workspaces/adoption.ts`), so an operator adoption cannot interleave with a claim's reservation/state publication.
- A malformed or foreign-host shared coordination lock now fails with the exact lock path and explicit manual-recovery guidance instead of pointing at `apk task lock recover`, which manages only the task and evidence locks. Dead shared locks still auto-recover. A regression test asserts the message and successful recovery after manual removal.
- The reservation-binding check now ignores prunable worktree entries and paths that no longer exist, so a deleted-but-still-listed checkout is treated as an unknown binding and can be recovered from the primary. A real linked-worktree test deletes the claiming checkout and verifies the orphan reservation is cleared.
- Documentation now says claim, recovery-to-owner and adoption acquire the reservation inside the shared lock, distinguishes present/prunable from registered, states the manual path for malformed coordination locks, and describes the shared-lock-first protocol rather than a false total order.

### Pre-fix reproduction recipe

The audit's pre-fix reproduction used the supported orphan state (task `todo/none`, shared reservation present) and ran `claimTask` and `recoverTaskClaim` concurrently from different checkouts. The deterministic tests now encode the same state and use the `afterAcquire` barrier to force each interleaving; the pre-fix code had no shared lock, so the recovery force-release could follow the claim write. To reproduce the old behavior, run the same fixtures at baseline `4b9025ca`/`v0.6.2`, where the audit recorded 40/40 direct-API and 6/8 CLI two-owner outcomes.

---

## Phase 3 — Workspace lifecycle handoff (Task 0331)

### Confirmed pre-fix defect

The independent audit reproduced the handoff failure: claim task `0007` in a checkout, create a managed workspace, then run `apk claim 0007 --owner owner-a` inside the workspace. The workspace task file at the pinned baseline is `todo/none`, but the shared reservation still belongs to the creator checkout, so the claim failed with `already reserved in the shared Git scope by owner-a in checkout:<creator>`. `release`/`epoch` failed for the same reason. The shipped `workspaces create` flow reserved only the branch and never rebound the task reservation.

### Correction

- Added `rebindTaskReservation` in `src/core/workspaces/reservations.ts`: under the caller-held shared coordination lock it re-validates owner and common identity, writes a temp reservation file in the common directory, and atomically renames it with the new `checkoutId`, branch, and `workspaceId`.
- `createWorkspaceLocked` now, after the native `git worktree add` and administration verification and before marker/record publication, rebinds an existing task reservation to the new checkout under `withCommonTaskLock`. Legacy claims without a shared reservation are unchanged; the workspace claim creates its own reservation.
- A handoff is refused unless the invoking checkout currently owns the reservation, so a same-owner sibling cannot steal a live workspace. A failure before record publication rebinds the reservation back to the creator checkout, releases the branch reservation, and leaves the worktree and marker intact for inspection with any restore failure surfaced. No duplicate owner, lost baseline, or orphan reservation is introduced.
- The creator checkout is fenced out after handoff by the existing reservation owner/checkout checks; no owner or checkout check was weakened.

### Post-fix evidence

New native linked-worktree test `a created managed workspace can claim and transition its own task`:

1. claim `0007` in the primary checkout;
2. `createWorkspace` creates a real `git worktree` under `.apk-workspaces/` and rebinds the reservation;
3. an epoch in the creator is refused by the reservation checkout fence;
4. `claimTask` in the workspace succeeds and the workspace task becomes `doing/owner-a`;
5. `startTaskEpoch` in the workspace succeeds;
6. `releaseTask` in the workspace returns the task to `todo` and removes the shared reservation.

```text
$ node --import tsx --test --test-name-pattern 'created managed workspace can claim' src/core/tasks/task.test.ts
# tests 1, pass 1, fail 0
```

ADR-0115 records the decision. Cleanup/cross-checkout branch-reservation release remains scheduled for Task 0326.

---

## Phase 4 — Corrected Tasks 0326-0328 (Task 0332)

Task 0332 corrects the three planning contracts against the audit and the implemented primitives. No 0326-0328 implementation is included.

### Task 0326 corrections

- Removed the false universal "first porcelain entry is the primary checkout" assumption. The contract now requires a native-Git-backed canonical primary resolver from the shared common store and explicitly fails closed for bare and separate-git-dir layouts; the Git administration directory can never be a workspace base.
- Added the canonical workspace record store (the primary checkout's contained `.agentic/workspaces`), one repository identity (`repository:${sha256(normalizePathCase(realpath(canonical primary path)))}`, preserving existing primary records while legacy linked-checkout records remain read-only) and one common-scope workspace lock; create, inventory, status, adoption, cleanup and intent reconciliation must use the same root and re-read after locking.
- Added the one-managed-workspace-per-task invariant across the common store, including concurrent creation.
- Added cross-checkout branch-reservation release-or-fail-closed semantics and explicit authoritative lifecycle/baseline resolution.
- Corrected the acceptance wording: the worktree lives under the primary `.apk-workspaces` base and the record lives in the canonical record store, not both under `.apk-workspaces`.
- Added native-Git two-worktree, bare/separate-git-dir, legacy side-checkout, symlink, missing-primary and deleted-linked counterexamples; the report script is the single report check and writes the declared artifact (the separate overlapping matrix check was removed). The task also allows `src/core/tasks/task.test.ts` for the matrix.

### Task 0327 corrections

- Distinguished committed mutable-task occupancy in the pinned snapshot (fail closed) from an uncommitted active task in the coordinator checkout (prepare may coexist).
- Specified the exact pipeline and lock order: canonical workspace lock, shared task coordination lock, reservation, checkout-local task lock; validate, reserve in the coordinator, create the worktree from a pinned commit, atomically rebind to the new checkout, claim and publish the baseline in the target, publish marker/record, clear the durable intent. This matches the implemented rebind-after-worktree-add primitive and avoids inversion with `workspaces create`/cleanup.
- Required deterministic/idempotent retry, adoption of an existing worktree instead of a duplicate, recovery after every phase, and a fault-injection seam for deterministic interruption tests.
- Enumerated foreign/other-owner reservations and workspaces, already-claimed, blocked, review and branch/path collisions as fail-closed, while the coordinator's own interrupted intent/orphan reservation/prepared workspace resumes or adopts without duplication. Added dependencies on 0330/0331 and a report script as the single report check.

### Task 0328 corrections

- Removed `.codex/instructions.md`, `.opencode/AGENTS.md` and `.cursor/rules/**` from the editable files and explicitly retired them.
- Corrected acceptance so the neutral policy and generated `AGENTS.md` carry the rules while `CLAUDE.md`/`GEMINI.md` remain thin imports.
- Required replacing the vague separate-worktree sentence and adding negative assertions that it is gone and that no generated guidance points to a sibling `git worktree add`.
- Defined the approval scope relative to the assigned checkout and primary `.apk-workspaces/` base, added the explicit no-filesystem-isolation non-goal, and added the sync/init context files.

ADR-0116 records the contract decision. The corrected sequence is strictly 0326 -> 0327 -> 0328.

---

## Phase 5 — Independent review

Each implementation task was reviewed by a separate registered reviewer identity in a fresh read-only context; the reviewers inspected the committed candidate diff and current gate evidence, not the implementation conversation.

- Task 0329 (release gate): pass after one review. P3 residual: a few generic-helper per-site owner labels in the mutation-boundary matrix are imprecise; the fingerprint and categories still pin the sites, so there is no containment gap.
- Task 0330 (recovery/claim): pass after four review rounds. Round 1 found the remaining sibling-recovery P1 (stale checkout-local task Markdown could release a live claim); fixed by reservation checkout binding, prunable/missing-owner handling and cross-checkout tests. Later rounds found and fixed P2 adoption locking, malformed-coordination-lock guidance, and contradictory lock-order docs. P3 residual: a historical ADR still uses the old recovery-lock wording; ADR-0114 supersedes the behavior.
- Task 0331 (workspace handoff): pass after two review rounds. Round 1 found a P1 source-checkout hijack (a same-owner sibling could steal a reservation); fixed by requiring the source checkout and adding a sibling-refusal test. P3 residual: a committed restore-after-publication-failure test and a `done`-from-workspace case are not included; restore was independently reproduced and the gate shares the same reservation fence.
- Task 0332 (contracts): pass after three review rounds. Corrections covered the canonical primary resolver, bare/separate-git-dir fail-closed, canonical record store/identity/lock, workspace-lock-first order, committed vs uncommitted occupancy, rebind-after-worktree-add, foreign-vs-own resume, retired adapters, thin adapters, negative policy assertions, and evidence content.

No reviewer approved its own implementation, and no owner/checkout fencing was weakened to obtain a pass.

---

## Phase 6 — Downstream compatibility

Read-only inspection used the local post-v0.6.2 build; the downstream repositories were not modified.

| Repository | APK pin | HEAD | Worktrees | Workspace state | Generated policy |
|---|---|---|---|---|---|
| `translator-agent` | `github:...#v0.6.2` | `d833f651f9ca` | 18 | no `.apk-workspaces`; new inventory reports 18 registrations, primary + unmanaged external; status 0 | `AGENTS.md` hash `a0fe1f8e...`, one vague "separate Git worktree" rule, no `.apk-workspaces` |
| `media-core` | `github:...#v0.6.2` | `9acf48c1c385` | 2 | no `.apk-workspaces`; inventory primary + one detached external; status 0 | same generic policy |
| `nuts-garden` | `github:...#v0.6.2` | `36f14a2cfb88` | 30 | legacy side-checkout `nuts-garden-ux-sprint/.apk-workspaces/{0100,0101}` present; status from that linked checkout reports both `active`/`safeToCleanup`; inventory from the primary reports them `unmanaged-external`; status from primary 0 | same generic policy |

Findings:

- The legacy `nuts-garden` side-checkout workspace set is exactly the pre-0326 defect: creation and inventory still resolve different roots, the records live in the linked checkout, and the primary cannot prove or clean them. Task 0326 addresses this real downstream state; no downstream data was deleted or reclassified.
- Task 0327 addresses the operational gap visible as many raw sibling worktrees and a primary checkout occupied by another task; no `workspaces prepare` exists yet.
- Task 0328 addresses all three repositories' identical generic `AGENTS.md`; none mentions the canonical base, ready cwd, or outside-path approval.
- Cross-checkout task visibility remains a P2 residual: `nuts-garden` primary shows task `0071` as `todo/none` while `nuts-garden-ux-sprint` shows `0071` as `doing/sprint-r1-impl`. This is the known checkout-local task-Markdown limitation, not a two-owner claim; it is outside this P1 sprint and remains a follow-up.
- Upgrade compatibility: reservation and workspace-record schemas are unchanged; the new shared coordination lock is additive; the old transient `apk-recovery-locks` path is no longer used but is harmless if left behind; the new handoff is backward-compatible with records that have no shared reservation. Downstream repositories pin the released `v0.6.2`; the P1 fixes are on `main` after the tag and require a future release to be consumed. No release was published in this sprint.

---

## Phase 7 — Final verification

### Canonical release gate (main tree)

At `fa3c88b8f4eaa4807281c4096d8955171e89dd38`:

```text
$ NODE_OPTIONS=--max-old-space-size=4096 pnpm release:check
EXIT=0
tests 1050, pass 1050, fail 0
All files | 91.23 % Stmts | 82.09 % Branch | 98.09 % Funcs | 91.23 % Lines
Generated files are in sync.
Audit: warnings; Findings: 1; Quality policy: pass
```

The single audit finding is the pre-existing `repo-readiness: .env.example not detected` info. No tracked `dist` change.

### Clean checkout

A fresh `git clone --no-hardlinks` at `fa3c88b` in `/tmp/opencode/final-clean`:

```text
$ pnpm install --frozen-lockfile
EXIT=0
$ NODE_OPTIONS=--max-old-space-size=4096 pnpm release:check
EXIT=0
tests 1050, pass 1050, fail 0
All files | 91.23 % Stmts | 82.05 % Branch | 98.09 % Funcs | 91.23 % Lines
Generated files are in sync.
Audit: warnings; Quality policy: pass
```

The clean checkout had no tracked drift after the build.

### Focused and regression evidence

- Release-gate inventory: 25 source suites selected in `test:source` (1050 tests) plus 34 `test:docs` checks; `scripts/check-test-discovery.test.mjs` fails on any unselected tracked `src/**/*.test.ts`; mutation-boundary runs in the canonical gate.
- Recovery/claim: 6 deterministic barrier/linked-worktree tests cover claim-first, recovery-first, sibling refusal, deleted owner, prunable owner and malformed coordination locks; the focused `recovery|claim|concurrent` pattern passes 60/60.
- Workspace handoff: native linked-worktree tests cover create, workspace claim, epoch, review, release, creator fencing and same-owner sibling refusal; the workspace/adoption focused set passes 54/54 and the full task/cli/lifecycle/mutation-boundary set passes 601/601 before the final docs-only commits.
- Independent review: Tasks 0329-0332 each passed an independent reviewer identity; the remaining findings are P3 only (recorded in Phase 5).

### Task and commit map

| Task | Claim/bookkeeping | Implementation candidate | Completion |
|---|---|---|---|
| 0329 release gate | `be7513c` | `bbd504e` | `50c0328` |
| 0330 recovery/claim | `82fc7c4` | `aec39a2`, `f6dbf61`; operator reconciliation `9e94e174`; fixes `e0b3e9d`, `c33d94d`, `7f69164`, `e2ec6d1`, `2709614` | `7a6a9bc` |
| 0331 workspace handoff | `5f7269a` | `cfef323`, `8a8ab0c` | `04ea962` |
| 0332 contracts | `3689fed` | `3c287f7`, `706ffd1`, `9d2166b`, `b80213e`, `85f3c5e` | `6e7c447` |
| Sprint reports | — | `fa3c88b` and the Phase 7 docs commit | — |

Task 0330's source implementation was committed before its claim; the operator explicitly authorized `apk task reconcile 0330 --base 50c0328 --head f6dbf61 --actor user --apply` to attribute the range. This is recorded in `.agentic/task-reconciliations.jsonl` and in the task gate evidence.

### Remaining residuals (explicit, not P1)

- P2/P3: Cross-worktree task visibility is still checkout-local (`nuts-garden` primary shows `0071` todo while the linked ux-sprint shows doing). This is the known 0314/0317 limitation, outside this P1 sprint.
- P2: Task 0317 (durable repository-scoped lifecycle store) remains `todo`; cleanup still refuses to delete unretained metadata and 0307-0313 candidate journals are not retained.
- P2: Missing-workspace cleanup can still leave a branch reservation (WS-8); cross-checkout branch-reservation release is assigned to 0326.
- P2: A failed claim after baseline append can still leave an orphan baseline authoritative for the next owner (WS-6), and a post-write done/cancel run-log failure can still leave an unrecoverable reservation (WS-7). These are not part of the three confirmed P1s and have no task in this sprint; they should be corrected before or alongside 0326.
- P2: 0319 bounds tests (>32 worktrees, >8 MiB lifecycle file) and the 0322 multi-source baseline assertion remain weak; 0307-0313 candidate evidence is not retained.
- P3: A committed restore-after-publication-failure test and a `done`-from-workspace case are not included in 0331; restore was independently reproduced and the same reservation fence covers done.
- P3: Historical ADR-0108 still uses present-tense recovery-lock wording; ADR-0114/0116 supersede the behavior.
- Downstream consumption: the fixes are on `main` after `v0.6.2`; downstream repositories pin `#v0.6.2` and cannot consume the fixes until a future release is published. No release was published or tag changed in this sprint.

## Final decision

**P1_CORRECTIONS_COMPLETE_READY_FOR_0326**

All confirmed P1 defects are resolved and independently reviewed: the canonical release gate executes every tracked suite and the mutation-boundary guard is green; claim and recovery share a common-scope serialization protocol with checkout-bound revalidation; a created workspace can claim/transition its own task through an atomic rebind; and a sibling checkout can no longer steal a handed-off reservation. Tasks 0326-0328 are corrected, parse, lint, and have a valid dependency graph.

The next implementation sequence is strictly **0326 -> 0327 -> 0328**. Do not run 0326 and 0327 in parallel (same workspace files). The P2 residuals above are explicit and should be scheduled separately; none is a confirmed P1.

### 0332 contract corrections — diff and dependency output

Corrected contracts relative to the pre-sprint baseline:

```text
$ git diff --stat 4b9025c..HEAD -- .tasks/0326-* .tasks/0327-* .tasks/0328-*
 ...y-identity-from-the-canonical-primary-checko.md | 77 +++++++++++++++-------
 ...-prepare-that-claims-the-task-in-the-new-che.md | 69 ++++++++++++-------
 ...e-and-coordinator-cwd-handoff-in-generated-a.md | 62 ++++++++++++-------
 3 files changed, 135 insertions(+), 73 deletions(-)
```

Dependency graph:

```text
$ pnpm exec apk task deps 0326
Prerequisites:
  - 0330 [done] Serialize recovery and claim ownership across linked checkouts
  - 0331 [done] Make managed workspace ownership usable from its own checkout

$ pnpm exec apk task deps 0327
Prerequisites:
  - 0326 [todo] Resolve workspace base and repository identity from the canonical primary checkout
  - 0330 [done] Serialize recovery and claim ownership across linked checkouts
  - 0331 [done] Make managed workspace ownership usable from its own checkout

$ pnpm exec apk task deps 0328
Prerequisites:
  - 0326 [todo] Resolve workspace base and repository identity from the canonical primary checkout
  - 0327 [todo] Add a one-step coordinator workspace prepare that claims the task in the new checkout
Dependents: none
```

Second contract review corrections applied: 0326 now states the exact `repository:${sha256(normalizePathCase(realpath(primary)))}` identity and the workspace-lock-first order; 0327 removes the unused adoption/recovery allowances, requires lower-level primitives that do not reacquire the shared lock, and distinguishes foreign failure from own interrupted resume; 0328 is unchanged. The report script is the single report check in 0326/0327, and 0332's durable check now asserts both this section and the dependency graph. 0328 clarifies that approval is required outside both the assigned checkout and the canonical base.
