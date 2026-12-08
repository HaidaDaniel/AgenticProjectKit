# Lifecycle Corrective Audit — 2026-12-08

Independent corrective audit of the findings raised against the v0.6.6
lifecycle sprint implementations: **H1–H4** (task 0355, historical done-task
gate) and **V1–V4** (task 0356, verification-run journal). This record is the
classification contract for the corrective tasks that extend sprint v0.6.6.

Supersedes nothing in
[`2026-12-07-lifecycle-integrity/README.md`](2026-12-07-lifecycle-integrity/README.md);
that document remains the contract for findings A–F and tasks 0355–0361. This
addendum audits the *correctness of those fixes* at the post-sprint HEAD.

## Scope and evidence basis

- Audited at HEAD `9109a98` (`chore(tasks): complete 0356 lifecycle bookkeeping`),
  which contains the 0355 and 0356 implementations.
- Classification basis: **source inspection with exact code paths**, plus the
  existing reproduction captures for findings A–F where a finding is adjacent
  (`run-05-final.txt`, `run-06-focus.txt`). The H/V findings are mechanism-level
  confirmations; they were **not** each reproduced with a new runtime crash
  script in this pass. Per the repository invariant "no implementation patch
  precedes a documented failing-signal attempt", every corrective task below is
  required to establish its own failing signal / minimal reproducer before a fix.
- Host: Linux, Node v24.22.3, pnpm 10.28.1. Invocation `node dist/cli/index.js`
  after `pnpm build`.

## Classification scale

CONFIRMED DEFECT / PARTIAL / DESIGN GAP / REQUIRES OWNER DECISION /
EXPECTED BEHAVIOUR / NOT REPRODUCED / INVALID.

## Summary

| ID | Title | Classification | Severity | Fix before v0.6.6 release? |
|----|-------|----------------|----------|----------------------------|
| H1 | Completion `evidenceSet` is not the binding boundary | DESIGN GAP | medium | **Yes** (task 0362, bundled with H3) |
| H2 | Historical gate re-evaluates live policy, not completion-time policy | PARTIAL — owner decision made: snapshot | medium | **Yes** (task 0363; snapshot semantics confirmed) |
| H3 | Historical tree match ignores proven other-task exclusions | CONFIRMED DEFECT | medium | **Yes** (task 0362; blocks 0361 re-proof) |
| H4 | `doneTask` crash windows leave unrecoverable / inconsistent state | CONFIRMED DEFECT | medium-high | **Yes** (task 0364) |
| V1 | Help text claims killed run "writes no evidence"; evidence↔terminal window | PARTIAL | low-medium | **Yes** (task 0366; proof-first, help text required) |
| V2 | No run-level mutual exclusion; duplicate terminals undetected | DESIGN GAP | low-medium | **Yes** (task 0367; semantics proof + minimal fencing if needed) |
| V3 | Append path does not validate journal containment; no cross-record checks | CONFIRMED DEFECT (+DESIGN GAP) | low | **Yes** (task 0365) |
| V4 | Run-journal reads are unbounded | CONFIRMED DEFECT | low | **Yes** (task 0365; cheap, not a hard blocker) |

All corrective tasks are release-blocking: each is a formal dependency of the
0361 release qualification (operator decision, 2026-12-08).

---

## H1 — Completion `evidenceSet` is validated but not authoritative

**Classification:** DESIGN GAP (confirmed mechanism). **Severity:** medium.

**Contract relation.** 0355 goal: "evidenceSet bound"; audit invariant #1: "a
done task's gate may pass only on a persisted, gate-eligible `completion`
record". The implementation validates the set's *internal consistency* but does
not make the set the *binding boundary* for what proves the completion.

**Root cause / code evidence (gate.ts).**

- `evaluateDoneTaskCompletionGate` checks only the ids listed in
  `completion.evidenceSet ?? []`: each id must match exactly one journal
  record, be `result:"pass"`, be non-`completion`, and be bound to the same
  candidate (`gate.ts:550-566`). An **empty or absent `evidenceSet` makes this
  loop vacuous** — no blocker is produced for a missing binding.
- The gate then delegates to `evaluateCompletionGateForCandidate`
  (`gate.ts:585-594`), which re-reads the **whole** journal (`gate.ts:634-635`)
  and re-selects current verification/category/review evidence per check from
  the full record set (`currentRecord`, `gate.ts:773`; review selection
  `gate.ts:941-997`). The returned `evidenceIds` (`gate.ts:1058`) are **not**
  cross-checked against `completion.evidenceSet` (no subset/equality check, no
  coverage check).

**Impact.**

- A completion recorded with an empty `evidenceSet` (reachable whenever the
  live gate at `done` time passed with zero selected evidence — no required
  checks, no evidence categories, no independent review, no attribution
  approval) re-proves historically with **no evidence binding at all**,
  undercutting invariant #1.
- After completion, a second `apk task verify` against the done task
  (`verifyTask` has no state check) can append newer gate-eligible pass records
  for the same candidate; the historical gate's selection can then rest on
  records that are **not** in the persisted `evidenceSet`. The completion
  record is decorative with respect to evidence selection.

**Not a forgery vector.** All records remain owner-bound, same-candidate, and
`isGateEligibleEvidence`-gated (`gate.ts:249-257`); duplicates of the
*completion* record itself fail closed (`gate.ts:490-497`).

**Fix direction (corrective task 0362).** Make `evidenceSet` authoritative:
when non-empty, restrict historical verification/category/review selection to
records whose id is in the set (or require set-equality with a documented rule
for legitimately newer same-candidate re-verifications); require a non-empty
`evidenceSet` whenever the live gate at `done` time required evidence; label an
empty-set completion `legacy/unknown` and fail closed. Record the selection
semantics in an ADR. Additive optional fields only (compatibility guardrail).

---

## H2 — Historical gate re-evaluates live policy instead of completion-time policy

**Classification:** PARTIAL — owner decision made (2026-12-08): snapshot
semantics confirmed. **Severity:** medium.

**Contract relation.** 0355 goal promises "review/decision policy **at
completion time**". Step 2 ("contract pin and review/decision policy evaluated
against the pinned subject, not current HEAD") pins the *subject*, but the
implementation still evaluates **live** policy inputs.

**Root cause / code evidence (gate.ts).** `evaluateDoneTaskCompletionGate`
pins the subject from the completion record, then calls
`evaluateCompletionGateForCandidate` (`gate.ts:585-594`), which evaluates:

- live task policy `resolveTaskPolicy(task)` (`gate.ts:633`);
- live agent registry `listAgents` (`gate.ts:636`) — `isGateEligibleEvidence`
  requires `registeredAgents.has(record.agent)` (`gate.ts:249-257`);
- live review budget / frontier usage `listTaskReviews` + `countFrontierUsage`
  (`gate.ts:852-963`), where stale/historical/non-gate-eligible review records
  **still count** against the scarce budget (`gate.ts:918-920`);
- live human decisions (`gate.ts:871-883`), including a later
  `changes-required` decision blocking the historical gate (`gate.ts:1039-1043`);
- (per prior verification) live reconciliation (`gate.ts:683-721`), live
  dependency task files (`gate.ts:743-754`; `allTaskFiles` includes archived,
  `index.ts:1262-1280`), and the live repository package contract
  (`gate.ts:667-674`).

**Concrete invalidation paths (later activity flips a valid completion to BLOCKED):**

1. Post-completion frontier review/worker runs push `frontierUsage` over the
   task-bound caps → "Frontier run/worker budget exhausted" blocker
   (`gate.ts:921-928, 954-963`).
2. A later `changes-required` human decision → blocker (`gate.ts:1039-1043`).
   *(Arguably intended: a decision may legitimately demand reopening.)*
3. A later conflicting reconciliation → blocker (`gate.ts:683-721`).
4. Editing a dependency task file's state → dependency blocker.
5. Agent deregistration → all of that agent's evidence becomes non-gate-eligible
   → "completion record is not gate-eligible" (`gate.ts:486`). **Theoretical
   only today**: no deregister/remove/unregister API exists in `src/core/agents`
   (verified); it would require a manual registry edit. It remains a latent
   design trap for any future deregistration feature.

**Severity rationale.** Fail-closed (no synthetic PASS), so not a security hole;
but it produces false BLOCKED on legitimate completions and would block the
0361 release re-proof of done dependencies.

**Fix direction (corrective task 0363) — owner decision confirmed
(2026-12-08): snapshot completion-time policy.** The historical gate evaluates
the completion-time snapshot recorded at `done`, not the live registry, budget,
decision, reconciliation, or dependency state. Confirmed constraints:

- Snapshot the completion-time state; do not duplicate everything when
  immutable references, evidence, or identities already suffice.
- The snapshot must not become an unconditionally trusted PASS; provenance,
  ownership, candidate, contract, and evidence integrity remain verifiable.
- Evidence that appears after completion must not be able to impersonate
  historical evidence.
- Compatibility with existing completion records is required; absent snapshot
  data is labeled explicitly legacy/unknown, never synthesized into PASS.
- No identity-hash input mutation without separate justification; no complex
  compatibility subsystem without necessity.

Live evaluation is retained only for inputs that are inherently current and
cannot silently invalidate a completion (e.g. the package contract). The
alternative (accept live re-evaluation as intended) was rejected.

---

## H3 — Historical tree match ignores proven other-task exclusions

**Classification:** CONFIRMED DEFECT (against 0355 acceptance criterion "done
tasks pass the gate after later unrelated commits"). **Severity:** medium.

**Root cause / code evidence.**

- The live capture excludes files proven to belong to other tasks:
  `verifyTaskFileScopeSinceBaseline` applies `baseline.provenOtherTaskCommits`
  (`index.ts:7034-7042, 7090`), and lineage fails closed `intervening` when a
  proven other-task commit overlaps task-owned/pre-existing-dirty files
  (`index.ts:6545-6564`), so proven exclusion applies only to disjoint files.
  The subject's `worktreeId` fingerprint is therefore computed over the
  **excluded** changed-file set.
- The historical tree match `assessCompletionGitTree` (`index.ts:5403-5443`)
  recomputes changedFiles with a raw `git diff baseline.headSha head` plus
  carry-forward and bookkeeping exclusions, **without** applying
  `provenOtherTaskCommits`. It compares the resulting fingerprint to the
  recorded `worktreeId`.

**Impact (interleaved-but-provable history).** When another task's commits fall
*within* the pinned `baseline..head` range on files disjoint from this task's
owned files (the parallel-workspace case the exclusion machinery exists for),
the historical raw diff includes those files while the live subject excluded
them → fingerprint mismatch → `treeAssessment.matches === false` →
`comparisonKnown: false` (`gate.ts:592`) → "Baseline-aware Git comparison could
not be established" → the done task can **never** be re-proven. This is exactly
reproduction A4's failure mode, but for *interleaved* commits inside the pinned
range rather than commits after completion.

**Test-coverage gap.** `task.test.ts:9933` covers a later task committing
*after* completion (outside `baseline..head`); the interleaved-inside-range
case is uncovered.

**Severity rationale.** Fail-closed false BLOCKED in the supported
parallel-workspace workflow; blocks 0361 re-proof of any interleaved completion.

**Fix direction (corrective task 0362).** Persist the exclusion set the live
capture used (normalized excluded-file list + proven commit SHAs) into the
completion record's subject as an **additive optional field that is not an
input to any identity-hash derivation** (compatibility guardrail: invariant
#2, byte-stable id derivations). The historical gate reapplies that exclusion
set before fingerprinting so it reproduces the recorded `worktreeId`. Fail
closed / label `legacy/unknown` when the field is absent but the live subject
had exclusions. Add an interleaved-history regression test.

---

## H4 — `doneTask` crash windows leave unrecoverable or inconsistent state

**Classification:** CONFIRMED DEFECT (lifecycle-integrity gap in
`doneTask`'s operation ordering; pre-existing, adjacent to 0356's run journal).
**Severity:** medium-high.

**Root cause / code evidence (workflow.ts:461-555).** `doneTask` sequences:
`requireState(["doing","review"])` (471) → gate (475) → recapture candidate
(484-501) → **append completion evidence** (504-514, no `uniqueness` guard) →
**write task file** (521) → **append run-log `done` event** (524-533) →
**release reservation** (538-543). `withTaskLock` spans one update but not
sequential re-runs after a crash.

**Window A — crash between completion-evidence append (504-514) and task-file
write (521).** The task stays `doing`; the completion record is already
persisted. A re-run of `done` passes `requireState` and appends a **second**
completion record → the historical gate then fails closed on
`gateEligibleCompletions.length > 1` (`gate.ts:490-497`) **permanently**. There
is no supported recovery: `apk task recover`
(`claim-recovery.ts:629 recoverTaskClaim`, `434 recoverTerminalReservation`)
handles claim ownership and terminal reservations only, not duplicate
completion records, and manual journal editing is forbidden (audit guardrail).
This is an unrecoverable state created by a crash.

**Window B — crash between task-file write (521) and run-log `done` append
(524-533).** The task is `done` but the run log lacks its `done` event. A
re-run is rejected by `requireState(["doing","review"])` (471). The missing
`done` event degrades cross-task commit attribution (`readAuthoritativeRunLog`
filters `event === "done"`, audit guardrail `agents/index.ts:437-482`).

**Window C — crash between run-log append (524) and reservation release
(538-543).** A reservation leaks on a `done` task. *(Partially mitigated:
`recoverTerminalReservation` may cover terminal reservations — the corrective
task must verify whether Window C is already recoverable and only fix what is
not.)*

**Severity rationale.** A crash — which downstream (Nuts Garden) has actually
experienced — can leave a done-path task permanently un-completable (Window A)
or attribution-inconsistent (Window B), with no operator-legal repair.

**Fix direction (corrective task 0364).**

1. **Idempotent completion append:** use `appendTaskEvidence`'s `uniqueness`
   parameter (the existing precedent, `evidence.ts:544`) keyed on
   `(taskId, subject.candidateId, agent, type=completion)` so a re-run after a
   Window-A crash detects the existing completion record and proceeds to the
   task-file write instead of appending a duplicate.
2. **Resumable `done`:** allow re-running `done` on a task already in `done`
   state that lacks its run-log `done` event, completing the sequence without
   re-appending completion evidence (guarded by the same uniqueness key).
3. **Window C:** confirm whether `recoverTerminalReservation` already releases
   a leaked reservation on a done task; if not, make release idempotent and
   covered by recovery.

Each window requires a crash-injection test (no mocks for the crash itself, per
the sprint constraint "не подменять crash-тесты моками").

---

## V1 — Help text claims a killed run "writes no evidence"; evidence↔terminal crash window

**Classification:** PARTIAL — confirmed documentation defect + narrow deviation
from 0356 step 4. **Severity:** low-medium.

**Contract relation.** 0356 step 4: "interrupted runs produce no gate-eligible
evidence". CLI help (`task.ts:267`): "A run killed abnormally leaves its
started record unsettled and **writes no evidence**".

**Root cause / code evidence.** `verifyTask` appends gate-eligible evidence
(`index.ts:8409-8427`, `gateEligible = ownerAgent && !ownerless &&
!ownerMismatch && candidateStable && !hostedCheck`) and only **then** appends
the terminal run event (`index.ts:8431`), then the run-log event (`8444`). A
SIGKILL in the window between the evidence append and the terminal append
leaves a **gate-eligible evidence record with no terminal run record**, and the
gate does not cross-check evidence `runId` against the run journal
(`isGateEligibleEvidence`, `gate.ts:249-257`, checks the record's own flags and
the agent registry only). The help-text claim is therefore false for that
window, and 0356 step 4's guarantee does not hold for it.

**Impact.** The orphaned evidence is still a legitimate pass/fail record bound
to the real candidate and owner, and the gate honors it (mostly benign). The
real defects are (a) the false documentation claim, and (b) an undetected,
unexplained journal inconsistency (evidence without terminal).

**Severity rationale.** Narrow window (two adjacent appends); fail direction is
not a synthetic PASS; downstream has seen SIGKILL so the window is reachable.

**Fix direction (corrective task 0366) — owner decision confirmed
(2026-12-08): proof-first.** The help-text correction is **required before
release** (do not ship a false claim in v0.6.6), but it is not sufficient on
its own. The task must prove with crash-injection tests (no mocks for the
crash itself) the behavior of the gate and `verify --resume` when evidence is
partially written without a terminal event: whether the orphan evidence is
gate-eligible, whether resume recovers it unambiguously, whether recovery is
repeatable, and how partial results of required checks are handled. If the
current architecture is proven correct, the proof plus the documentation fix is
the deliverable; otherwise implement a minimal crash-consistent
publication/recovery protocol. An orphan-evidence diagnostic in
settle/recovery is included. The nested-lock inversion risk (evidence append
holds `evidence.append.lock`; the run journal holds
`verification-runs.append.lock`) must be assessed before any protocol change.

---

## V2 — No run-level mutual exclusion; duplicate terminals undetected

**Classification:** DESIGN GAP (confirmed). **Severity:** low-medium.

**Root cause / code evidence (verification-runs.ts).**

- There is no run-level lock or uniqueness constraint: two concurrent `verify`
  runs on the same task both proceed (each appends its own `started` with a
  distinct `runId`).
- `settleInterruptedVerificationRuns` reads the journal under the append lock
  (`verification-runs.ts:365`) and settles `started` records whose process is
  provably dead. A TOCTOU exists: if a concurrent run's process-start identity
  is momentarily unavailable, settle may classify it interrupted
  (`verification-runs.ts:397-403` leaves it unsettled when liveness is not
  provably dead, but a transient "dead" reading would settle a live run); the
  live run later appends its **own** terminal → **two terminal records for one
  `runId`** with conflicting outcomes (`interrupted` + `pass`/`fail`).
- The read path (`verification-runs.ts:316-346`) validates per-record shape
  only. It does **not** detect: terminal-without-started, duplicate terminals
  for one `runId`, conflicting outcomes, `endTime < time`, cross-task `runId`
  reuse, or a dangling `settledByRunId`. `settle` detects only duplicate
  `started` (`verification-runs.ts:371-378`).
- The gate can mix records from two runs (same candidate → both `current` →
  latest wins per check). Not unsound, but ambiguous.

**Severity rationale.** Requires concurrent verify on the same task (discouraged
but possible, e.g. double invocation); the consequence is journal ambiguity,
and the gate's fail-closed checks still apply.

**Fix direction (corrective task 0367) — owner decision confirmed
(2026-12-08): consequences proof + documented semantics.** Detection alone is
not sufficient. The task must check the consequences of concurrent runs (same
task/checkout, same task/candidate, `verify` + `verify --resume`, linked
worktrees, concurrent settlement, rerun while a child process is alive, PID
reuse / uncertain liveness), document the admissible concurrency semantics,
and — where evidence integrity or recovery is violated — add coordination
through the existing task/checkout ownership architecture plus minimal
fencing or mutual exclusion. The TOCTOU between detection and a new `started`
publication must be checked separately. No global verification lock; parallel
development of independent tasks must remain possible. The cross-record
structural detection itself (duplicate terminals, conflicting outcomes,
terminal-without-started, temporal ordering, failing closed with an explicit
diagnostic) ships with task 0365 (V3+V4+structural validation).

---

## V3 — Append path does not validate journal containment; no cross-record checks

**Classification:** CONFIRMED DEFECT (containment asymmetry) + DESIGN GAP
(consistency checks). **Severity:** low.

**Root cause / code evidence (verification-runs.ts).**

- `appendVerificationRunRecord` validates only the **lock** path
  (`verification-runs.ts:303`, `resolveContainedAgenticPath(...,
  VERIFICATION_RUNS_LOCK_PATH, "file")`), not the journal path it appends to
  (`289-291`). `readVerificationRunRecords` validates the **journal** path
  (`verification-runs.ts:320`). The evidence journal validates **both**
  (`evidence.ts:534` lock, `560` journal). A symlinked
  `.agentic/verification-runs.jsonl` would let append write through the
  symlink (escape) while read rejects it — divergence plus a potential escape
  write, against the codebase's own precedent.
- Cross-record consistency checks are absent (see V2).

**Severity rationale.** Cooperative-filesystem threat model; requires a
pre-planted symlink; fail direction is mostly closed. Low, but the asymmetry is
a defect against established precedent and is trivial to fix.

**Fix direction (corrective task 0365).** Validate the journal path on append
exactly as read does (mirror `evidence.ts`). Add the cross-record structural
consistency checks (shared with V2's detection scope; concurrency semantics
are task 0367). Torn-write whole-file fail-closed parsing is **per contract**
(0356 step 5; audit invariant #3) and must be preserved; the only gap is the
absence of a sanctioned repair path (note for the guide, not a code change).

---

## V4 — Run-journal reads are unbounded

**Classification:** CONFIRMED DEFECT (against the spirit of 0356 step 5
"keep appends bounded"; reads are unbounded). **Severity:** low.

**Root cause / code evidence (verification-runs.ts).** `readVerificationRunRecords`
reads the whole file with `readFile(path, "utf8")` (`verification-runs.ts:324`)
and `settleInterruptedVerificationRuns` re-reads it in full (`365`); there are
no size, line, or record caps. Contrast the bounded precedents:
`lifecycle-sources.ts` (8 MiB/file, 64 MiB total, 32 worktrees, 8192 entries)
and `MAX_TASK_ATTRIBUTION_FILES`. The journal is append-only and grows with
every verify; a long-lived repository can accumulate a large journal, imposing
unbounded memory/CPU on every gate evaluation (a local DoS vector).

**Severity rationale.** Local resource exhaustion only; no privilege escalation;
the fail-closed direction is preserved. Low.

**Fix direction (corrective task 0365).** Add bounded reads consistent with the
`lifecycle-sources` caps plus an explicit diagnostic on cap breach. The cap must
be generous and must **preserve whole-file fail-closed parsing** (invariant #3):
no silent truncation, no dropping of records. Not a hard release blocker, but
cheap and worth including.

---

## Operator decisions (confirmed 2026-12-08)

The following directions were confirmed by the operator after this audit. They
are architectural direction confirmations, **not** authorization to bypass APK
safety gates, substitute evidence, alter historical approvals, or automatically
accept unknown amendment digests.

1. **H2 (task 0363) — snapshot semantics confirmed.** The historical gate uses
   a completion-time snapshot, not live re-evaluation, under the constraints
   listed in the H2 fix direction above.
2. **Bundling confirmed.** 0362 = H1+H3 (one historical-completion read path);
   0363 = H2 (completion-time snapshot); 0364 = H4 (`doneTask` crash
   consistency); 0365 = V3+V4 plus structural started/terminal lifecycle
   validation; 0366 = V1 (crash-consistent evidence publication/recovery
   proof); 0367 = V2 (concurrent coordination/run ownership). A different
   split is acceptable only when justified; the criterion is one coherent
   invariant set per task, an intelligible scope, and independent
   verifiability.
3. **V1 (task 0366) — proof-first.** The help-text fix alone is not sufficient;
   crash-injection proof of gate and `verify --resume` behavior with partially
   written evidence is mandatory (see the V1 fix direction).
4. **V2 (task 0367) — consequences proof.** Detection alone is not sufficient;
   concurrent-run consequences must be checked and admissible semantics
   documented, with minimal fencing/mutual exclusion through the existing
   ownership architecture where integrity is violated (see the V2 fix
   direction).
5. **Dependency wiring.** Every release-blocking corrective task is a formal
   dependency of 0361; 0357 relies on a correct verification-run lifecycle
   (0365–0367); 0359 accounts for all new authoritative journals, completion
   metadata, and recovery records; 0360 pins final formats, not intermediate
   implementations; 0361 qualifies the fully integrated result. No dependency
   cycles and no unnecessary serialization.
6. **Execution order.** (1) task contracts + dependency graph; (2) failing
   signals; (3) foundational historical-completion and verification-lifecycle
   fixes; (4) 0357–0359; (5) 0360 compatibility/migration; (6) integrated
   adversarial audit; (7) fix any new release-blocking findings; (8) 0361 +
   v0.6.6 publication; (9) actual-tag installation + post-tag validation.

## Corrective tasks (confirmed split)

Corrective tasks extend the v0.6.6 sprint and are formal dependencies of the
0361 release qualification. They correct the output of 0355/0356 and depend on
the 0354 audit record.

| Task | Title (short) | Findings | Depends on | Primary files |
|------|---------------|----------|------------|---------------|
| 0362 | Make the historical done gate honor the persisted completion record | H1, H3 | 0354,0355 | `src/core/tasks/gate.ts`, `src/core/tasks/index.ts`, `src/core/tasks/workflow.ts` |
| 0363 | Snapshot completion-time policy for historical re-proof | H2 | 0354,0355,0362 | `src/core/tasks/gate.ts`, `src/core/tasks/workflow.ts`, `src/core/tasks/index.ts` |
| 0364 | Make `doneTask` crash-consistent and idempotent | H4 | 0354,0356,0363 | `src/core/tasks/workflow.ts`, `src/core/tasks/evidence.ts`, `src/core/tasks/claim-recovery.ts` |
| 0365 | Harden the verification-run journal: containment, bounds, structural lifecycle validation | V3, V4, V2 (structural detection) | 0354,0356 | `src/core/tasks/verification-runs.ts`, `src/core/config/mutation-boundary.test.ts` |
| 0366 | Prove or fix crash-consistent verification evidence publication | V1 | 0354,0356,0365 | `src/core/tasks/verification-runs.ts`, `src/core/tasks/index.ts`, `src/cli/commands/task.ts` |
| 0367 | Define run-level concurrency semantics and ownership | V2 | 0354,0356,0365,0366 | `src/core/tasks/verification-runs.ts`, `src/core/tasks/lock.ts`, `src/cli/commands/task.ts` |

Sprint rewiring: 0357 additionally depends on 0365,0366,0367 (orphan recovery
needs a trustworthy journal, crash-consistent recovery semantics, and
unambiguous run ownership); 0359 additionally depends on 0362–0367 (preservation
must account for every new authoritative record format, including the 0362
exclusion-set field); 0360 additionally depends on 0356,0357,0359,0362–0367
(final formats, excluding only 0358 which has no format surface); 0361
additionally depends on 0362–0367.

Each task must establish a documented failing signal / minimal reproducer before
a fix (repository invariant), preserve the compatibility guardrails in
`2026-12-07-lifecycle-integrity/README.md` (additive optional fields only; no
identity-hash input mutation; whole-file fail-closed parsing), and not reduce
coverage or gates.

## Provenance

- Corrective audit: independent source inspection at HEAD `9109a98`
  (Linux, Node v24.22.3, pnpm 10.28.1). Findings H1–H4 concern task 0355;
  V1–V4 concern task 0356.
- Operator decisions: confirmed by the operator on 2026-12-08 after this
  audit (see "Operator decisions" above); they fix the task split, the
  snapshot-vs-live semantics for H2, the proof-first requirements for V1/V2,
  the dependency wiring, and the execution order.
- Adjacent reproduction evidence: `2026-12-07-lifecycle-integrity/reproduction/
  run-05-final.txt` (scenarios A, E, F), `run-06-focus.txt` (scenarios C, D).
- Sprint contract: `2026-12-07-lifecycle-integrity/README.md`; tasks 0354–0361
  plus corrective tasks 0362–0367.