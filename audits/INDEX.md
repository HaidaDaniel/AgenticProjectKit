# APK independent audit index

Workflow: [WORKFLOW.md](WORKFLOW.md). Verdict applies to the full candidate SHA, not to this branch or the release as a whole.

| Release | Audited candidate SHA | Verdict | Findings and open gates |
|---|---|---|---|
| v0.6.6 | [13de98a29b1f080f29f7db4ab7ebbb041490264f](v0.6.6/13de98a/review/REPORT.md) | CHANGES_REQUIRED (historical) | Publication writers and recovery, package issuance after claim, hosted qualification. Later candidates reviewed separately. |
| v0.6.6 | [4220006b8f01af6e58ee9789cc44ec72243a1c4b](v0.6.6/4220006/review/REPORT.md) | CHANGES_REQUIRED (historical) | N1/C1 supported cleanup recovery fails; exact CI red. N1 corrected on the next SHA, not on this one. |
| v0.6.6 | [66bbdda5c8f66c8ae58cc91d6d8f6267a2b222f9](v0.6.6/66bbdda5/review/FINAL-VERDICT.md) | APPROVED_WITH_OPERATOR_DECISIONS (final delta) | No new production blocker; public evidence sufficient for delta qualification. Operator decisions, authorized 0361 preparation and exact release-candidate gates remain. [Previous review](v0.6.6/66bbdda5/review/REPORT.md). |

Per-candidate SHA-256 manifests cover the public review output. Historical reports remain immutable; new evidence, corrections and verdicts get new files and commits.
