# 0385 observations before the contract amendment

Runtime under test was the committed dist at `3e642ed77df9ddbe3e8561024346c2885ee0f7b7`. These isolated controls establish causes and check the workflow change. They do not qualify the final candidate.

## Snapshot invalidation

In each fresh synthetic Git repository, project `summarizeStatus` inside `withDiagnosticSnapshot`, then change one input just before final validation. Compare the original witnessed inventory to new discovery and the final diagnostic. The [six controls](0385-invalidation.json) include an unchanged success.

Creating and removing only `.git/apk-lifecycle-publication.lock` changes the version of the common directory despite unchanged source membership. An unreadable pending intent instead makes discovery incomplete. Both end up reported as the same journal change because snapshot finalization catches every inventory assertion failure. They require different handling. A one-line journal append independently invalidates the local witness.

Creating and removing `.tasks/.apk.lock` has the same final parent-directory effect as creating and removing a task. Simply ignoring directory timestamps would also lose evidence of the transient task. Keep identity, ancestry, absent-path and membership checks. A safe recapture must discard the whole projection, re-read inputs and revalidate. Any incomplete authority, policy conflict or corruption must retain its own refusal or explicit incomplete diagnostic. None of these controls establishes data loss or a false Gate PASS.

## Git and coverage

[Workflow observations](0385-git-parity.json) execute each relevant Bash block with errexit and pipefail. A Git function returns 73 with no stdout only for the selected status query. The old workflow accepted all three injected errors. All three updated queries rejected them. Both steps accepted clean repositories and refused modified, staged, missing, untracked and ignored dist files. The task command generator and exact 0385 command still require the proposed amendment.

[The coverage check](0385-coverage.mjs) derives report flags from the canonical script, inventories every raw file, replays incremental and batch merges with c8 debug errors visible and verifies the original hashes after each replay. It compares each source with the tracked TypeScript inventory and records per-file variance. The two algorithms group V8 ranges differently. A green verdict does not imply identical branch totals. A disposable ESM fixture passed both reports. An invalid coverage object and an additional unreported TypeScript file each caused refusal. The final candidate needs its own raw-input check.
