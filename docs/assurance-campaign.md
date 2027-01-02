# Assurance campaign for APK agents and operators

## Review submission on main after 0390

Task 0398 closes CLI ambiguity found during independent inspection. Submit either a complete `--result-json` object or individual result options, never both. Only `--finding` and `--commit-id` are repeatable value flags in worker results. Standalone review accepts repeated findings and one verdict.

For an issued review, use the assigned reviewer and exact run ID. A positive review with no notes still uses `--role review --status completed`. Each optional `--finding` and `--reason` on that pass must be a single line starting with `advisory: ` followed by content. The same rule applies to JSON reviewFindings and reason, and to each standalone `review --result pass --finding`. Completed reviews must use only v1 result fields. This is a deliberate tightening for existing callers because v1 also copies a lone reason into findings.

Use `--status changes_requested --finding "Preserve live slot occupancy" --reason "Doctor reports a live worker as free"` for a required fix. Standalone reviewers use `--result changes_requested`. Never treat a failed reviewer process as a pass. On rejection, correct the submission against the same run after checking its currency. Rejection appends no verdict. Existing evidence stays readable and unchanged. Treat suspicious historical passes as requiring independent reinspection. No prose classifier can establish that a reviewer labelled the finding honestly.

## Reproduction and checks

At Orchestrator candidate 6b1eb28, evidence-1797940113942-15v977 passed with a live orphan occupancy defect. A second verdict rejected that candidate. Completion used 1488a68. The exact input flag is unknown. In the CLI worker-cycle regression, the pre-fix completion with a plain orphan finding returned exit 0 instead of 1. The regression tests both possible input channels, mixed notes, journal preservation, correction on the same run, direct review, advisory acceptance and eventual gate. Parser tests also cover incompatible verdict fields, conflicting review references, clean completion and implementation compatibility. Use the task verification journal for actual check outcomes.

## Handoff to OpenCode

Work one approved task at a time. Read its current contract, inspect baseline and dependencies, register the actual agent, claim or prepare once, then issue the v1 package. Commit the candidate before canonical verification. Have a distinct registered reviewer inspect the complete candidate and current evidence. Return changes to the owner through fix, verify the new candidate and obtain fresh review. Only the passing native gate permits owner completion. Commit lifecycle changes separately.

W1 and W2 are integrated. The repository CLI is `node dist/cli/index.js`. 0399–0401 established standalone policy and tooling. The [consolidation map](delivery/consolidation-v068.md) records the previous release order. Use the [v0.6.15 plan](delivery/v0.6.15.md) for current work. 0402 and 0403 are retired on this line. Numeric 0431, 0433, 0434 and 0435 separate freeze, remote qualification, approved publication with post-tag proof and stable bookkeeping. No consumer or live session is required for local operation.

ADR-0176 replaces the external W3 prerequisite with 0521 for kit development. Keep 0393 and 0434. Execute 0394 → 0395 → 0396, then 0522. Only evaluate 0397 after 0530 and 30–50 consented observations across two pilots. Publication, adapter enrollment and each deployment have separate authorization boundaries.

## Adapter acceptance

Start with the [immutable build and operation profile](guides/consumer-migration.md).
Keep the 0392 pin for existing operations. Before qualifying another build,
test the exact supervised, serial and restart paths in a disposable consumer.
The kit's synthetic tests cover the CLI and model operation transitions.
Only an authorized consumer exercise can demonstrate an actual adapter,
enrollment, deployment and W3 acceptance. No real pilot results are inferred.

## Standalone evidence for 0521

The [public cycle](api-v1.md#a-strict-worker-cycle) exercises a real
Git commit, a current negative verdict, restart, repair, fresh verification,
independent pass and owner completion. It checks drift, duplicate submissions,
a blocked null role and replay after the lifecycle commit. It also replays
a worker package, result and gate captured from an isolated installation of
the [0392 SHA](releases/orchestration-pin.md). Its v0.6.6 rollback control
refused the gate JSON option with exit 1. The cases use synthetic identities
and never launch a model. They qualify local contract behavior for 0394.
Consumer adoption and hosted release checks remain separate.

## Self-report for 0394

The optional [self-report](api-v1.md#optional-author-self-report) was
exercised through the public CLI with synthetic identities. A report that
claimed success left verification and independent review outstanding.
Malformed and oversized blocks recorded nothing and the same run accepted
a corrected result. A failed run handed over only its reason. The 0521
strict consumer and the captured 0392 replies passed unchanged. 0395 adds
typed review findings and must keep both separate.

## Typed findings for 0395

A repeated [typed finding](api-v1.md#typed-review-findings) was carried
through the public CLI over several candidate commits, with a fresh process
for each command. Only the in-scope blocker reached the fixer. The
pre-existing note stayed in evidence. A pass with a blocker was refused by
both result commands, and a stored pass edited to contain one was refused
on reading. Legacy string findings parsed unchanged.

## Technical failures for 0396

Synthetic callers submitted a timeout, a quota wait, lost replies and a real
rejection through the [public CLI](api-v1.md#technical-failures-and-resource-use).
An activated scarce run counted before any result and could not be issued
twice. Each failure used one pass and returned the task to review. The
rejection still went to the fixer when a failure followed it. Repeated
failures reached the ordinary review ceiling. No provider was called.

## Local freeze

The [v0.6.8 candidate](releases/v0.6.8.md) retains the reviewed 0431
commit selected by the passing gate. Read its gate, local release checks and installed-artifact
receipts before opening R1. Never use the completion tip as the remote
candidate. A changed payload or failed check holds promotion. Preserve
the reviewed 0392 profile and require independent consumer acceptance.
