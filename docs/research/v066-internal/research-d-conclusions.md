# Conclusions for Research D

This is Research A input, not the final architecture decision. It distinguishes
what is proven from what needs B/C.

## What is proven

1. APK's lifecycle domain is structurally coupled: a 28-file combined cluster (11-file value-only runtime cycle) and
   a 2-file preservation/source cycle; `tasks/index.ts` is a 9k-line facade with
   125 exports and 37 static importers (28 value).
2. Status/attention repeatedly perform Git and lifecycle discovery: 267 Git
   subprocesses on the self repo, 449 on Nuts Garden, 258 on Translator Agent.
   Wall time is multi-second and RSS is hundreds of MB on real histories.
3. Worktree count alone drives status from ~1 s (0) to ~11.6 s (31) in a
   synthetic 211-task fixture.
4. Preserved-history parsing scales to ~2.4 s and ~749 MB at 31 receipts with
   3.4 MB journals; F01 makes 32 receipts incomplete and 33 receipts discard the
   preserved list.
5. Test feedback is expensive: 38,958 test lines, a 19.8k-line task test, and a
   Node 24 c8 OOM; Node 22 passes.
6. Agent context can reach ~138k estimated tokens for a research task; task
   contracts average 114 lines / ~10 context files.
7. F01–F07 are preserved and independently classified in the corrective audit;
   F01/F02/F03/F06 are potential release blockers.

## Provisional dispositions (D decides)

- **Pre-release architecture blockers:** F01, F02, F03, F06 unless C proves a
  bounded safe alternative; F07 likely requires at least a bounded read/index
  decision before release.
- **Architecture task candidates:** R1 (command-local snapshot), R2 (batched
  Git), R4 (cycle break), R3/R5 seams.
- **Separate corrective work:** F02 writer inventory/fence, F03 conflict model,
  F05 relocation/export, F06 enforcement boundary.
- **Deferred/next release:** broad module decomposition beyond the safe seams,
  test-suite split (can start earlier), agent-context pack redesign.
- **Invalid after research:** any claim that line count alone proves a defect;
  any "just raise 32" fix; any global cache; any attempt to enforce guarantees
  in already-shipped old binaries.

## Must remain invariant in any refactor

- independent baseline/epoch chains and exact provenance;
- append-only, fail-closed journals;
- candidate-bound evidence and historical completion snapshots;
- review independence, operator approvals and attribution decisions;
- preservation-before-removal and exact-byte receipts;
- per-task/workspace locks without global serialization;
- dist parity and CLI behavior.

## Recommended D outputs

1. ADR proposal for the storage/source authority direction (with C).
2. ADR proposal for checkout-scoped writer coordination (with C).
3. Implementation task set:
   - bounded lifecycle snapshot + batched Git (R1/R2);
   - module seams R4 then R3/R5;
   - test fixture/domain split R7;
   - agent context/diagnostics R8;
   - F01/F02/F03/F04/F05/F06 fixes as confirmed.
4. Formal dependency wiring into Task 0361 after operator acceptance.
5. Explicit list of deferred items and their residual risk.

## Open questions for D

- Is F05 (relocation) a v0.6.6 blocker or a documented operational boundary?
- Can F06 be technically enforced without a breaking storage marker?
- Is F07 acceptable if R1/R2 reduce command cost enough, or does it require a
  storage index before release?
- Which module seams are prerequisites for the F01/F02/F03 fixes?
- What test/fixture work must precede any destructive-path refactor?
