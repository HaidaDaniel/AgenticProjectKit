# 0387 · v0.6.6 release attribution

Task 0387 is complete. Both 0387 Gates and the independent correction review passed. The release remains **BLOCKED**. The correction can prove the scope of a legacy competing claim. The remaining conflict prevents a new 0361 epoch. There is no release SHA.

## Developer handoff

The [commit, tree and parent list](commits-trees-parents.txt) identifies the sources. The frozen implementation stays at `66bbdda5c8f66c8ae58cc91d6d8f6267a2b222f9`. The release checkout stays at `cb6bec25cf34d64091997219d5fdb20225aaf71f`. A separate APK-managed checkout holds the narrow correction.

| Change | Local commit |
| --- | --- |
| 0387 contract | `3ce5d6a90a9b7d8d6e0b56acbe53863213ef90f8` |
| Pinned scope, bounded diagnostic and regressions | `3bf92ff1492f4bf06e7e9a30aca6ad393a58b040` |
| Review fix and reviewed correction candidate | `2562db52af343162e575a80293c17c8f85a5b91c` |
| Completion bookkeeping | `479f4eccd51535ca1dc669b8e5bc2f9cf4173565` |

The [public patch replay](logs/trees.log) produced candidate tree `e0256cba176740d536cdff506d1ca2415f3c1daf` and the original integration tree. Patches preserve file contents without exposing local commit contact details. The [architecture metrics](architecture-metrics.json) compare the frozen and correction trees with the existing sprint script. No dependencies changed.

See the [verification ledger](verification.md) for results, stopped runs and review scope.

## Findings and disposition

1. Live scope stops on the count of proven commits. APK evaluated 79 commits, including two merges. It found 18 foreign proofs with 93 total file entries. The 16-commit projection bound applies even though the file count is below 128. This is distinct from the DAG traversal bound of 128 commits. The [first run](logs/before.log) and [final replay](logs/final.log) have identical live measurements. The diagnostic now exposes the two actual counts. The limit, bounded returned list and refusal are preserved. Neither the first 16 proofs nor all 18 would establish the entire incoming history.
2. Historical recovery previously tried to read the 0221 card at `cc58a395d5206e5627b7d7608e553b82aed147a5`. The card was dirty at claim, absent from that commit and first tracked at `6846f30`. There is a claim with a material contract hash. There is no 0221 epoch to restore. The card changed to blocked at `14e71b4`. The [Git checks](logs/public-check.log) confirm that both material contracts match the pin. Recovery now reads the regular blocked card at the exact descendant target only under the documented single-claim checks. It binds this evidence for replay and continues to treat the unresolved claim as a possible competitor. It never writes a legacy snapshot or authorizes the claim to own any commit.
3. Independent review of the first correction found that shifting the anchor to the dependency candidate with the original baseline ID could hide overlap. The [original counterexample](logs/review-before-shift.log) asserts reproduction of this defect. The fix checks a full immutable commit and recomputes the claim identity. [Two overlap cases](logs/shift-2562db52.log) and [nine additional controls](logs/controls-2562db52.log) passed on the correction. [Seven regression cases](logs/focused2.log) cover projection overflow, missing or mismatched proof, active overlap, shifted and symbolic anchors, exact recovery and invalidation if the claim disappears.
4. On the real graph, [one canonical claim](logs/state.json) is visible for 0221. The [selected claim fields](logs/claim-fields.json) allow baseline ID recomputation. No closing handoff is present. All three paths of `904482cc3d370376036b6f6c090dc902cdcfa05a` fit its scope. This commit in the 0385 series cannot be uniquely attributed by that proof. [Read-only recovery](logs/recover.json) also reports no shared reservation to recover. The [independent replay](logs/inspect-2562db52.log) confirmed the conflict. The 0221 card remains blocked with no owner. Its historical claim is unchanged.
5. The current [0361 contract and amendment](../../66bbdda5/development/amendments/0361-49e2a7f4-applied/README.md) are unchanged. No new approval digest was requested. A change to dependencies cannot supply the missing lifecycle boundary. A merged epoch also carries source history for scope checks and 0361 forbids source edits. No later proof stages or eligibility for a fresh epoch are assumed. No alternative approval, reconciliation, lifecycle transition or expanded file list was applied.

## Remaining operator decision

Look for authentic pre-existing lifecycle evidence of the missing handoff and re-evaluate all remaining checks if it can be established through a supported authority. Otherwise a bounded successor release task would require a separate explicit operator decision on the disposition of 0361 and a fresh reviewed baseline. Keep the original history and every release obligation. Do not treat either option as authorization to close 0361, bypass attribution or ship.

The accepted [Dots verdict](../../66bbdda5/review/FINAL-VERDICT.md) and the operator decisions remain scoped to frozen. They cover single-version mutation, local Linux/POSIX, path-bound identity, indefinite fail-closed cleanup if needed, qualified A18 availability, deferred saturation and broad refactoring, coverage semantics with unchanged thresholds, stopped-run and redacted evidence limits. Historical Gates 0354, 0355, 0356 and 0362 remain BLOCKED. The exact line and Markdown hashes, sole missing completion policy snapshot refusal and current regressions at an actual release SHA remain required. No additional exception is implied. Release checks, hosted release Quality, independent full-sprint release review, merge, tag and publication have no new result here.

## Reproduction and limits

Use Node 22.22.1, pnpm 10.28.1 and Git 2.43.0 on Linux. Download this directory at a pinned audit commit and keep it separate from the software checkout. Verify the manifest inside the downloaded directory. Run the following in an isolated software checkout containing frozen Git history. Set E to the absolute development directory.

```bash
(cd "$E" && sha256sum -c SHA256SUMS)
bash "$E/reproduction/trees.sh"
pnpm install --frozen-lockfile
node "$E/reproduction/check.mjs"
```

The tree script uses a separate temporary index and writes Git objects. It leaves the checked out files alone. For executable tests use an empty disposable directory with a copy of the frozen tree, or extract the verified tree from the preceding script. Do not use these steps in a live APK checkout.

```bash
mkdir -p tmp/apk
work=$(mktemp -d "$PWD/tmp/apk/test-0387.XXXXXXXX")
git archive e0256cba176740d536cdff506d1ca2415f3c1daf | tar -x -C "$work"
cd "$work"
pnpm install --frozen-lockfile
bash "$E/reproduction/focused.sh"
```

The repository test fixtures create their own Git histories. Use the reviewer script `review-before-shift.ts` only on the earlier 3bf92ff tree, under its tmp/apk/review/ directory, with node --import tsx --test. Its successful reproduction is expected to fail on corrected code.

The [measurement script](reproduction/measure.mjs) requires the original managed 0361 checkout and local authority. Run it from that directory with the absolute path to the relevant dist/core/tasks/index.js. It exposes two private read-only functions in memory and logs counts before truncation. It does not alter decisions or invoke an epoch writer. The empty dirty-path input models the tracked integration, excluding operational files. The unproven array lists nonempty single-parent nodes without a foreign proof at that point, including the owner's own work. It is not a list of confirmed violations. The [original CLI refusal](../../66bbdda5/development/amendments/0361-49e2a7f4-applied/merge-epoch.log) is separate from these probes.

The local [state probe](reproduction/state.mjs) takes the earlier applied-amendment directory and the frozen development/evidence directory as arguments. The [review inspection](reproduction/inspect-2562db52.mjs) uses the original managed layout and local scratch logs. Public readers can check the patches, tree IDs, Git objects, transcript consistency and disposable regressions. The private lifecycle journals, contact details and local Git commit objects are omitted. The package cannot independently authenticate the local commit headers, journal contents or actors. Test fixture addresses use example.test.
