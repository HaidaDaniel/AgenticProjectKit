# 0361 amendment preview · approval pending

**Exact APK approval digest**
`49e2a7f44992515cdbc4037b0365d3df78b1a25f7da468dcd53ac12042f94cda`

[Complete normalized before and after](preview.txt) · [Material changes](contract.diff) · [APK response](preview.json) · [Read-only recheck](lineage.json) · [Checksums](SHA256SUMS)

The operator accepted [Dots APPROVED_WITH_OPERATOR_DECISIONS](../../../review/FINAL-VERDICT.md) at `7f149335e17311e369043fcfedd37b319180539a` for frozen candidate `66bbdda5c8f66c8ae58cc91d6d8f6267a2b222f9` as satisfying the independent delta review requirement. The [source proposal](../../0361.proposed.md) has SHA-256 `faadcd4bd3ab22aa84a903cda7bdbb2dfac7b129e64a99edc5bf47aa5902faa5`. This supplement preserves the original evidence commit and its original manifest. Its own manifest covers this directory only.

## What approval would cover

The revised contract preserves the existing scope and required checks. It includes 32 direct dependencies through 0386, the specific N1/C1 controls, F01–F09, single-version mutation on local Linux/POSIX, path-bound identity, indefinite fail-closed recovery when proof is unavailable, the accepted A18 workload and the documented coverage and evidence limitations. Saturation optimization and broad refactoring remain deferred to v0.6.7.

Only 0354, 0355, 0356 and 0362 have an operator-approved conditional exception. Each exact line and completed Markdown hash must match. Each Historical Gate must remain BLOCKED solely for the missing completion-time policy snapshot. Fresh regressions must pass on the actual release SHA. Any discrepancy blocks release.

## How the preview was prepared

The existing managed checkout was clean at `29b14b00fa74e2b1675bf8e4f22ddf46ea4b07ae` before and after preview. Its active task, registered owner, claim, workspace and reservations matched the stored lineage. The sole applied epoch remains `epoch:13b11b1957e4305fd8f23096d92e102f55590ac22292c127f00ddaf695383864`.

The APK function `previewTaskContractAmendment` ran with that checkout as root and the draft in a separate scratch task directory. It read the real predecessor and used its original task path. The draft retained the actual doing state and owner. Both managed and frozen builds returned identical objects. APK normalizes both material snapshots to `State: doing`, `Owner: none` and empty Notes. Never copy the normalized snapshots over the live task. The full raw draft remains in managed scratch for comparison on approval.

The SHA-256 values for the contract snapshots, pair and approval were independently recomputed from compact JSON. The actor label `operator` follows the prior amendment. It does not record approval. The approval binds the exact reason, actor, task ID, file, predecessor and normalized contract pair.

All 32 dependencies are done in the frozen tree. The managed HEAD lacks 0380–0386 and diverges from frozen by one managed commit and 77 frozen commits. Keep the current owner. Recheck the lineage and digest before applying any approved amendment. Reconcile history under the existing APK attribution and scope rules before qualifying a release candidate. No integration eligibility or readiness is asserted here.

**No new epoch, qualification, merge, tag or publication of the release has occurred.** The release hold continues. Exact release-SHA hosted Quality, the full regression and compatibility matrix, independent full-sprint review and separate final release authorization remain required.
