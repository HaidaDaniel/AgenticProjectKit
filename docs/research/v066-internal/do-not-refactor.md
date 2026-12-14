# Do not refactor (without new evidence)

These mechanisms are either correct, protect a trust boundary, or have a change
cost that exceeds the demonstrated benefit. This list is a guardrail for
Research D, not a claim that they are perfect.

## Keep separate

- **Independent claim/epoch baseline chains.** Merging them would make
  cross-worktree histories look like one chain and could invalidate historical
  proof.
- **Verification run journal, per-check evidence and guardian receipts.** They
  serve different authorities: process containment, candidate evidence and
  run settlement. Collapsing them would lose semantics.
- **Review independence and evidence eligibility.** A shared reader is fine; a
  shared pass/fail decision is not.
- **Operator approvals, amendments and reconciliation.** These are explicit
  trust assertions, not ceremony to automate away.
- **Fail-closed malformed-journal behavior.** Repair must remain explicit and
  out-of-band; no auto-truncation.
- **Content-addressed preservation receipts.** Exact bytes and source binding
  are the provenance mechanism.
- **Per-task/workspace locks.** A global lifecycle lock would serialize
  independent work and create deadlock risk.
- **Dist parity and source-to-dist build.** CI depends on it; do not replace
  with an ad-hoc runtime build.

## Do not optimize prematurely

- Do not raise `MAX_LIFECYCLE_WORKTREES` as a "fix" for F01.
- Do not add a global cross-command lifecycle cache to make status faster.
- Do not replace JSONL with SQLite (or any store) before Research C compares
  correctness, provenance, migration and operational cost.
- Do not split `tasks/index.ts` purely by line count; split at proven seams with
  parity tests.
- Do not reduce coverage thresholds or delete expensive regression tests to fix
  the Node 24 OOM.
- Do not remove real Git/process fixtures in favor of mocks for crash and
  containment tests.
- Do not merge recovery authorization paths just because they share owner/state
  checks.

## Low-value cosmetic changes

- Renaming modules without changing dependency direction.
- Reformatting large files.
- Adding abstractions with a single implementation and no measured seam.
- Rewriting documentation for style while leaving context size and duplication
  unchanged.

Any exception requires new evidence and a stated guarantee that remains intact.
