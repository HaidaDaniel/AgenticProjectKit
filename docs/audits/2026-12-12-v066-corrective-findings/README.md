# v0.6.6 corrective findings F01–F07

**Status:** pre-research audit. Implementation is deliberately not started.

**Checkpoint under audit:** `ff8e161a70257168254bae4ab5ec19fa97e75734`
(`feat/v066-lifecycle-integrity-completion`), after the local qualification
recorded in `docs/releases/v0.6.6-lifecycle-checkpoint.md`.

This document preserves an external static review as *candidate findings*. Each
finding was independently re-checked against the current source (and, where
practical, a disposable runtime fixture) before classification. A source path
or a plausible hypothesis is not treated as a runtime-confirmed defect.

## Environment and method

- Linux 6.8, Node 24.22.3 / pnpm 10.28.1 for disposable probes; the canonical
  release check used the pinned Node 22.22.1 / pnpm 10.28.1.
- Source verification at the checkpoint above.
- Disposable probes and measurements are reproduced under ignored `tmp/apk/`
  and their durable outputs are copied under `measurements/`.
- No production refactor, journal edit, workspace mutation or downstream
  mutation was performed.
- Backlog cards and research tasks preserve the findings; they do not imply an
  architecture decision.

## Summary

| ID | Classification | Proposed severity | Runtime status | Release relevance |
| --- | --- | --- | --- | --- |
| F01 | CONFIRMED DEFECT — lifecycle source exhaustion | High | Confirmed with disposable receipts | Potential release blocker |
| F02 | CONFIRMED DESIGN GAP — incomplete writer fencing | High | Source-confirmed; race window is mechanism-level | Potential release blocker |
| F03 | CONFIRMED DESIGN GAP — source-local vs global conflict validation | High | Source-confirmed; counterexample sequence documented | Potential release blocker |
| F04 | CONFIRMED DESIGN GAP — receipt accumulation/retention | Medium-high | Source-confirmed; idempotency observed | Related to F01 |
| F05 | CONFIRMED LIMITATION — path-bound repository identity | Medium | Confirmed by relocation probe | Portability/recovery limitation |
| F06 | CONFIRMED DOCUMENTED LIMITATION — mixed-version mutation | High (operational) | Source/doc-confirmed; no technical enforcement | Potential release blocker |
| F07 | CONFIRMED PERFORMANCE/SCALABILITY DEFECT | Medium-high | Measured on representative journal bytes | Potential release blocker for large histories |

The classifications are conservative. F01, F02, F03 and F06 are treated as
**potential release blockers** until Research C and Research D classify them and
the operator chooses a direction. F04, F05 and F07 must not be lost either.

## F01 — Lifecycle source exhaustion

### Classification and severity

CONFIRMED DEFECT (availability/capacity), **High**. Potential release blocker.

### Exact source paths

- `src/core/repository/lifecycle-sources.ts:11` — one
  `MAX_LIFECYCLE_WORKTREES = 32` bound.
- `src/core/repository/lifecycle-sources.ts:243-255, 318-334` — live worktrees
  and preserved sources share the same array and the same bound.
- `src/core/repository/lifecycle-preservation.ts:160, 316-337` — a separate
  32-receipt enumeration bound and an all-or-nothing oversize result.
- `src/core/repository/lifecycle-sources.ts:408-563` — all readers consume the
  resulting source list; `complete:false` propagates to Gate/status.

### Evidence basis

Runtime probe at the checkpoint, documented in
`measurements/f01-source-exhaustion.json`:

- 30 receipts → 31 sources, complete.
- 31 receipts → 32 sources, complete.
- 32 receipts → 32 sources, **incomplete**; one receipt silently omitted.
- 33 receipts → only the current source, **incomplete**; preserved list is
  discarded because the receipt inventory bound is exceeded.

The bound counts the current checkout plus every available live linked
worktree plus preserved receipts. A repository that keeps a few live write
worktrees reaches the ceiling with fewer historical receipts.

### Root-cause hypothesis

A single discovery bound designed for live worktrees was reused as the total
authority-source budget. Historical receipts are not indexed or scoped by task,
so every status/Gate read needs all of them. The code fails closed, but there is
no supported recovery path short of deleting receipts or raising the constant.

### Minimal counterexample

Create a disposable Git repository, publish 32 empty valid receipts under
`.git/apk-lifecycle-preservation/`, then call `listLifecycleSources`. The
result is `complete:false` with one receipt unread. A historical Gate then
fails closed even though every receipt is intact.

### Operational impact

- Historical Gate, status and attention become incomplete after enough
  workspace removals.
- A live worktree consumes the same budget, so active parallel development
  accelerates the failure.
- Recovery currently requires manual deletion/archival of receipts, which is
  not a supported, provenance-preserving operation.

### Affected invariants

- Historical completion remains provable after workspace removal.
- Lifecycle discovery is bounded **and** complete for the authority it claims.
- No silent loss of authoritative records.

### Related tasks and ADRs

- Task 0359 (preservation source admission).
- Task 0361 (release).
- ADR-0141 (preserved receipts as read-only sources).
- Architecture handoff row for the 32-receipt bound.

### Required reproduction or measurement

Keep the disposable probe and extend it to mixed live/preserved sources,
31/32/33 receipts, and a real Gate call. Measure time/RSS at each step.

### Potential release impact

A v0.6.6 repository with many removed workspaces can lose historical proof. It
is a fail-closed availability failure, not silent corruption, but it is not
acceptable as an unbounded release behavior.

### Solution constraints

Do not merely raise 32 and call it solved. Any direction must preserve
immutable bytes, provenance, independent baseline chains, bounded reads and
fail-closed behavior. Candidate directions (for Research C, not selected):
task/source index, scoped source selection, segmented/consolidated storage,
explicit export/retention. No global cache may return a stale verdict before a
destructive operation.

---

## F02 — Incomplete lifecycle writer fencing

### Classification and severity

CONFIRMED DESIGN GAP (concurrency/durability), **High**. Potential release
blocker.

### Exact source paths

- `src/core/tasks/index.ts:8301-8312` — verification admission under the shared
  task lock.
- `src/core/tasks/index.ts:8627-8640` — terminal run record under the same lock.
- `src/core/tasks/index.ts:8642` — `appendRunLog` for the verify event occurs
  **after** terminal publication and outside that lock.
- `src/core/tasks/index.ts:8604` — per-check evidence append uses only the
  local evidence append lock.
- `src/core/tasks/index.ts:8885-8900` — external `--record` evidence and run log
  are not under the shared task lock.
- `src/core/tasks/review.ts:622, 651, 902, 922` — review evidence and run log use
  the local evidence/journal locks, not the shared task lock.
- `src/core/agents/index.ts:374` — agent registration appends a run event with
  no task lock.
- `src/core/tasks/workflow.ts:769, 808` — completion evidence is under the
  `done` common lock; review/decision paths are not uniformly so.
- `src/core/tasks/claim-recovery.ts` and `src/core/tasks/reconciliation.ts` —
  recoveries use the common lock; reconciliation uses its own shared lock.
- `src/core/workspaces/index.ts:2670+` — cleanup holds the workspace lock and
  the task common lock while preserving and removing the whole checkout.

### Evidence basis

Source inspection plus the existing lifecycle tests. The terminal fence and
cleanup fence are real; this finding is about the **other** supported writers
that can still write into the same checkout while cleanup holds only its task
lock. No runtime crash injection was needed to establish that those code paths
do not acquire the common lock.

### Root-cause hypothesis

Fencing was added incrementally at the verification admission/terminal and
`done` boundaries. Cleanup removes a whole checkout, but coordination is keyed
by one task. Writers that do not take the common task lock are outside the
declared fence even though they write files that are about to be deleted.

### Minimal counterexample

A supported command appends to `.agentic/evidence.jsonl` or
`.agentic/runs/<agent>.jsonl` after cleanup's last validation and before native
removal. If it is a `--record`, review or registration in the same checkout,
the append is not serialized by the common task lock. The write can be lost or
partially overlap the native removal. The mechanism is visible at the paths
above; a runtime injection would require a test-only delay seam.

### Operational impact

- Loss of a just-written review/decision/registration/run-log record.
- Historical review/decision proof can disappear even though the transition
  appeared successful.
- The supported-writer boundary is documented more strongly than it is
  enforced.

### Affected invariants

- A successful lifecycle publication is durable before destructive cleanup.
- All supported writers are coordinated with the removal fence.
- No evidence is silently discarded.

### Related tasks and ADRs

- Tasks 0359, 0367, 0370.
- ADR-0139 (run concurrency), ADR-0141 (preservation/removal fence).
- Architecture handoff lock-ordering follow-up.

### Required reproduction or measurement

Inventory every writer and its lock. Add a test-only pause seam around each
publication path and attempt cleanup at the pause. Decide whether a
checkout-scoped admission fence is required, including lock ordering and
deadlock analysis.

### Potential release impact

A release that documents "supported writers are fenced" without covering
review/decision/registration/run-log writers overstates the guarantee.

### Solution constraints

Do not serialize independent workspaces or hold a global lock across command
execution. Keep a single documented lock order. External writers remain out of
scope; do not claim OS-level containment. Any fence must not make normal
verification hold the lock during checks.

---

## F03 — Cross-source preservation conflicts

### Classification and severity

CONFIRMED DESIGN GAP (authority/conflict), **High**. Potential release blocker.

### Exact source paths

- `src/core/workspaces/index.ts:2586-2607` — preservation deliberately scopes
  discovery to the current checkout plus the selected workspace, then reads
  evidence, baselines, recoveries, reconciliations and run logs through that
  scoped discovery.
- `src/core/repository/lifecycle-sources.ts:497-563` — the global merged reader
  deduplicates identical records and refuses same-key conflicts.
- `src/core/repository/lifecycle-preservation.ts:349-412` — the receipt is
  published only after the scoped reads and a byte-stability check.
- `src/core/workspaces/index.ts:2670+` — cleanup may remove the workspace after
  publication.

### Evidence basis

Source-confirmed. The scoped discovery was introduced to avoid blocking on an
unavailable unrelated registration (a legitimate goal), but it also means
records in a third live worktree or in already-published receipts are not part
of the conflict check for the new snapshot. The global reader later includes
them.

### Root-cause hypothesis

Source-local validation and global authority validation were collapsed into one
scoped read. A snapshot can be internally consistent with primary+workspace and
still conflict with a different source that the post-removal reader will merge.

### Minimal counterexample

1. A third worktree contains evidence or a baseline with the same identity key
   but different bytes (or an agent shard with the same id and different
   identity).
2. Preserve the selected workspace using current+selected discovery; validation
   passes.
3. Remove the selected workspace.
4. Global Gate discovery now reads primary + third worktree + the new receipt;
   the same-key different-content conflict fails closed. The workspace that
   carried the only authoritative copy is already gone.

No runtime fixture was built for this sequence in this phase; the source
control flow is explicit. Research C must reproduce it before a fix is chosen.

### Operational impact

- Preservation can succeed while the historical Gate later becomes unprovable.
- Operators may delete the workspace based on a successful preservation result.
- Conversely, overly broad global validation could block cleanup on an
  unrelated unavailable worktree, which is the problem scoped discovery solved.

### Affected invariants

- A published preservation receipt is safe to admit into the global reader.
- Workspace removal never destroys the only copy of conflicting authority.
- Unrelated unavailable sources do not block a local source's preservation.

### Related tasks and ADRs

- Task 0359; ADR-0141; architecture handoff lifecycle-source row.

### Required reproduction or measurement

Build a disposable three-source fixture (primary, selected workspace, third
worktree or prior receipt) with a conflicting key. Measure exactly which
validation sees the conflict and which one does not.

### Potential release impact

A release can advertise preservation-before-removal while retaining a
post-removal failure mode.

### Solution constraints

Separate source-local integrity from global authority/conflict checks. Do not
flatten independent claim/epoch chains. Do not make preservation depend on an
unavailable unrelated worktree; do not silently ignore a real conflict either.
The direction must be decided in Research C.

---

## F04 — Preservation receipt accumulation

### Classification and severity

CONFIRMED DESIGN GAP (storage/retention), **Medium-high**. Related to F01.

### Exact source paths

- `src/core/repository/lifecycle-preservation.ts:349-412` —
  content-addressed publication; identical bytes reuse one receipt.
- `src/core/repository/lifecycle-preservation.ts:306-337` — bounded inventory,
  no consolidation/retention path.
- `src/core/workspaces/index.ts:2670+` — every ordinary cleanup publishes the
  current snapshot before removal.

### Evidence basis

Source-confirmed and exercised by the preservation tests: repeated identical
content reuses one receipt; a changed registration head, task file, evidence or
baseline produces a distinct digest. Manual preservation followed by cleanup
can reuse or add depending on byte identity. An interrupted cleanup can leave a
receipt for a workspace that still exists, and every retry may add another if
the snapshot changed.

### Root-cause hypothesis

Content-addressing gives idempotency for identical bytes but no source-level
supersession. There is no index, retention policy, compaction or explicit
"this receipt supersedes that workspace's earlier receipt" relationship.

### Minimal counterexample

Preserve a workspace, commit the done task file, then run cleanup. The
registration head or snapshot content differs, so a second receipt is
published. Repeat after any later lifecycle byte change; each attempt can add a
receipt. Long-lived multi-agent development accumulates receipts until F01's
32-source ceiling.

### Operational impact

- F01 exhaustion is reached sooner.
- Larger `.git` storage and slower discovery.
- Auditors cannot easily tell which receipt is the final authority for one
  workspace without parsing source bindings.

### Affected invariants

- Bounded lifecycle discovery.
- Historical provenance is never destroyed.
- Repeated preservation/cleanup is idempotent where the source bytes are
  identical.

### Related tasks and ADRs

- F01, F05, F07; Tasks 0359 and 0361; ADR-0141.

### Required reproduction or measurement

Exercise repeated preservation, changed workspace, interrupted cleanup, manual
preserve then cleanup, and multi-workspace history. Measure receipt count,
bytes and discovery time.

### Potential release impact

Operational degradation rather than immediate corruption; it becomes a release
blocker through F01 as histories grow.

### Solution constraints

No mechanism may delete authoritative history or rewrite provenance. Any
consolidation must remain verifiable and content-addressed. Index/retention
decisions require Research C's comparison.

---

## F05 — Repository relocation and historical data portability

### Classification and severity

CONFIRMED LIMITATION (portability), **Medium**. Could become high for backup/
restore-heavy operations.

### Exact source paths

- `src/core/repository/lifecycle-preservation.ts:204-208`,
  `257-259` — repository identity is
  `sha256(dirname(git-common-dir))`, i.e. the primary path.
- `src/core/workspaces/index.ts:1114` — workspace records use the same
  path-derived repository id.
- `src/core/repository/lifecycle-preservation.ts:210-300` — a foreign identity
  refuses the entire receipt.

### Evidence basis

Runtime probe in `measurements/f05-relocation.json`: a valid receipt was
admitted before a directory rename and refused after it with "belongs to
another repository identity"; discovery became incomplete.

### Root-cause hypothesis

The path-derived identity is stable for a fixed checkout and useful against
receipts copied from another repository, but it conflates "same repository"
with "same absolute path".

### Minimal counterexample

Publish a receipt, move the primary checkout to a new mount point (or restore a
backup at a different path), and run historical Gate. The receipt is refused
and completion proof is lost.

### Operational impact

- Backup/restore or path migration can silently invalidate historical proof
  (fail-closed, but unavailable).
- Moving between hosts requires manual re-preservation, which may be impossible
  after workspace removal.
- Explicit export/import of historical data is unsupported.

### Affected invariants

- Historical proof survives supported checkout relocation.
- Repository binding prevents mixing foreign histories.

### Related tasks and ADRs

- F04, F07; Task 0359; ADR-0141.

### Required reproduction or measurement

Test move, restore, mount-point change, common-directory relocation, and an
explicit export/import concept. Distinguish same-repository relocation from a
copied foreign repository.

### Potential release impact

A qualified repository can lose historical proof after operations that users
consider routine.

### Solution constraints

Do not weaken repository binding or accept foreign histories. A fix needs a
stable repository identity independent of the mount path, or an explicit,
verified relocation/export workflow. The choice is Research C/D work.

---

## F06 — Mixed-version mutation safety

### Classification and severity

CONFIRMED DOCUMENTED LIMITATION, **High operational**. Potential release
blocker until the release boundary is explicitly accepted.

### Exact source paths

- `docs/releases/v0.6.6-compatibility-matrix.md:17-39` — the boundary is
  documentation, not runtime enforcement.
- `src/core/tasks/common-lock.ts` and the v0.6.6 preservation/writer paths —
  there is no storage-version handshake or "new storage, old mutator" refusal.
- Pre-v0.6.6 binaries do not take the shared task fence and do not publish
  receipts.

### Evidence basis

Source/doc-confirmed. Old CLI readers were exercised read-only against v0.6.6
receipts; no old mutator was run against a v0.6.6 repository. The absence of a
version check in the current code is direct evidence that write safety is
cooperative only.

### Root-cause hypothesis

The new writer fence and receipt protocol are additive and cannot be enforced
retroactively in already-shipped binaries. No repository-level marker tells an
old binary that the storage requires new fencing.

### Minimal counterexample

An operator downgrades to v0.6.5 with an active claim/workspace, runs old
`apk workspaces cleanup --apply`, and removes a checkout without publishing a
receipt or taking the new lock. The new historical Gate later has no source.

### Operational impact

- Data loss during downgrade or mixed-version operation.
- An upgrade with existing active claims may not be migrated to the new
  coordination model.
- Documentation alone cannot prevent an old binary from mutating new storage.

### Affected invariants

- Writers are coordinated with cleanup.
- Historical evidence survives removal.
- Upgrade/downgrade does not silently corrupt state.

### Related tasks and ADRs

- Task 0360; compatibility matrix; ADR-0141; Task 0361.

### Required reproduction or measurement

Test upgrade-first, downgrade, active claims during upgrade, old mutator against
new storage (in a disposable copy), and a possible storage-version marker.
Determine what can be enforced technically and what remains an operator
boundary.

### Potential release impact

A release that ships new storage without a clear enforced boundary can lose
data during an ordinary downgrade.

### Solution constraints

Do not claim impossible guarantees for already-released binaries. Any marker
must be additive, backward-readable where safe, and fail closed for unsafe
mutation. The operator boundary must remain explicit.

---

## F07 — Lifecycle discovery and parsing overhead

### Classification and severity

CONFIRMED PERFORMANCE/SCALABILITY DEFECT, **Medium-high**. Potential release
blocker for large histories.

### Exact source paths

- `src/core/repository/lifecycle-sources.ts:232-334` — discovery enumerates
  live worktrees and preserved receipts on every call.
- `src/core/repository/lifecycle-sources.ts:408-563` — every source file is
  read and every line is JSON-parsed and merged.
- `src/core/repository/lifecycle-preservation.ts:210-300` — every receipt's
  manifest and exact content bytes are revalidated on each discovery.
- `src/core/tasks/evidence.ts`, `src/core/tasks/index.ts`,
  `src/core/agents/index.ts`, `src/core/tasks/reconciliation.ts` — overlapping
  readers rediscover and reparse the same stores.

### Evidence basis

Synthetic measurement with a 3,473,487-byte evidence journal repeated in 0, 8,
16, 24 and 31 preserved receipts (`measurements/f07-lifecycle-scaling.json`):

| Receipts | Sources | Discovery + evidence parse | RSS |
| ---: | ---: | ---: | ---: |
| 0 | 1 | 8 ms | 95 MB |
| 8 | 9 | 969 ms | 436 MB |
| 16 | 17 | 1,545 ms | 547 MB |
| 24 | 25 | 2,003 ms | 656 MB |
| 31 | 32 | 2,372 ms | 749 MB |

This is a single warm discovery plus one evidence read, not a complete CLI
command. It already shows linear time and substantial memory growth. Combined
with F01, a large history is both slow and near the source ceiling.

### Root-cause hypothesis

Preserved receipts are re-parsed as full source journals on every lifecycle
read. There is no index of record keys, no per-task scoping, and no
command-local reuse across independent readers. The same bytes may be read
multiple times per command.

### Minimal counterexample

A repository with 31 preserved receipts and multi-megabyte evidence journals
runs `apk status` or a historical Gate. Time and RSS grow roughly linearly with
history even when the requested task is unrelated.

### Operational impact

- Slow status/attention/gate commands.
- High peak RSS under c8/CI or multi-agent load; Node 24 coverage already
  OOMed on this host (host/toolchain observation, not a lowered threshold).
- Agent workflows and CI become less predictable as history grows.

### Affected invariants

- Bounded lifecycle reads.
- Command latency remains practical.
- Evidence parsing remains deterministic and complete.

### Related tasks and ADRs

- F01, F04; architecture handoff lifecycle-reader row; Tasks 0359/0361.

### Required reproduction or measurement

Profile real commands (status, attention, historical Gate, workspaces list)
with 0/8/16/24/31 receipts, mixed task counts, cold/warm cache, and real
journal sizes. Count Git subprocesses, file reads, JSON parses and peak RSS.

### Potential release impact

Large downstream histories can become unusable or OOM even before F01's hard
ceiling.

### Solution constraints

Do not add a global cache that can return a stale verdict before a destructive
operation. Prefer command-local immutable snapshots, indexes or scoped readers.
Any cache/index must preserve bounded reads, live mutation detection and
independent source-chain validation. The storage direction belongs to Research
C.

## Cross-finding notes

- F01 and F04 are coupled: reducing duplicate receipts only delays the cap.
- F01 and F07 are coupled: more receipts increase both the ceiling risk and
  per-command cost.
- F02 and F03 are coupled: a checkout-scoped fence and a global conflict model
  must agree on what "the same authority" means.
- F05 and F06 are release-boundary questions, not only code bugs.
- No finding authorizes a production change yet. The only permitted immediate
  change would be a temporary data-safety guard, and none is proposed here
  because the current behavior fails closed rather than silently corrupting
  data.

## Next phase

Research A/B/C run independently; Research D consumes all three plus these
findings and the backlog cards. Task 0361 stays `todo` and depends on the
research tasks and, later, on confirmed release-blocking fixes.
