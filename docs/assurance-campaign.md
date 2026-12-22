# Assurance campaign for APK agents and operators

## Review submission on main after 0390

Task 0398 closes CLI ambiguity found during independent inspection. Submit either a complete `--result-json` object or individual result options, never both. Only `--finding` and `--commit-id` are repeatable value flags in worker results. Standalone review accepts repeated findings and one verdict.

For an issued review, use the assigned reviewer and exact run ID. A positive review with no notes still uses `--role review --status completed`. Each optional `--finding` and `--reason` on that pass must be a single line starting with `advisory: ` followed by content. The same rule applies to JSON reviewFindings and reason, and to each standalone `review --result pass --finding`. Completed reviews must use only v1 result fields. This is a deliberate tightening for existing callers because v1 also copies a lone reason into findings.

Use `--status changes_requested --finding "Preserve live slot occupancy" --reason "Doctor reports a live worker as free"` for a required fix. Standalone reviewers use `--result changes_requested`. Never treat a failed reviewer process as a pass. On rejection, correct the submission against the same run after checking its currency. Rejection appends no verdict. Existing evidence stays readable and unchanged. Treat suspicious historical passes as requiring independent reinspection. No prose classifier can establish that a reviewer labelled the finding honestly.

## Reproduction and checks

At Orchestrator candidate 6b1eb28, evidence-1797940113942-15v977 passed with a live orphan occupancy defect. A second verdict rejected that candidate. Completion used 1488a68. The exact input flag is unknown. In the CLI worker-cycle regression, the pre-fix completion with a plain orphan finding returned exit 0 instead of 1. The regression tests both possible input channels, mixed notes, journal preservation, correction on the same run, direct review, advisory acceptance and eventual gate. Parser tests also cover incompatible verdict fields, conflicting review references, clean completion and implementation compatibility. Use the task verification journal for actual check outcomes.

## Handoff to OpenCode

Work one approved task at a time. Read its current contract, inspect baseline and dependencies, register the actual agent, claim or prepare once, then issue the v1 package. Commit the candidate before canonical verification. Have a distinct registered reviewer inspect the complete candidate and current evidence. Return changes to the owner through fix, verify the new candidate and obtain fresh review. Only the passing native gate permits owner completion. Commit lifecycle changes separately.

With 0390 and 0398 passed, W2 starts with 0391: fix-worker handoffs select current candidate evidence, ignore stale worker failures, clear old failures after a newer current pass, preserve run IDs and omission markers, and hold on missing provenance or ambiguous ordering. Regression controls cover those cases and malformed sources in `src/cli/cli.test.ts`. W2 continues with 0392 and 0393, then coordinates the approved immutable version with Orchestrator before W3. Never update other consumers automatically. W4 (0394 and 0395) follows the first external pilot. W5 (0396) follows a real fix cycle. W6 (0397) compares recommendations against observed review outcomes in two external projects without changing gate behavior. These are planned capabilities. The current patch does not publish a version or activate any of them.
