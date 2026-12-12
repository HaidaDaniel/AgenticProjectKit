# Operator decision and release boundary

## Recommended decision

Approve the proposed ADRs and the three-task mandatory sprint as one package.
Accept the same-instance POSIX/local-filesystem scope and one qualified
mutator version per repository. Use 100 archived memberships plus 8 live
worktrees under explicit byte ceilings as the initial qualification
envelope. Keep path-bound receipts private and retain them. Make performance
stretch targets, persistent backend selection and broader decomposition
conditional on the evidence from that sprint.

These are the remaining operator decisions. One package-level approval can
cover the defaults.

| Decision | Recommended choice | Consequence of another choice |
| --- | --- | --- |
| Release envelope | Qualify the 100+8 authority fixture within declared resource ceilings. Larger histories get explicit unavailability beyond proved limits. | Any smaller envelope or wider platform claim needs revised acceptance and a recorded risk decision. |
| Cleanup and old binaries | Require all F02/F03 checks. Exclude earlier mutators from the shared repository and qualify new-version preflight. | If this cannot be enforced operationally, default to supported refusal for affected mutations with an explicit revised release contract, or keep the hold. |
| Identity and retention | Same-instance, no automatic relocation. Keep original histories and receipts; defer pruning. | Portability or trimming becomes a separately qualified scope change. |
| Schedule and backend | Ship the three mandatory contracts once qualified. Escalate only measured gaps and keep optional work out of the critical path. | A persistent backend or extra refactor needs its own parity and rollback evidence. F09 may be pulled forward as a small separate correction if worker packaging is essential to the chosen rollout. |

## Formal release prerequisites

- Complete and independently review all Research A–D and record operator
  acceptance of the decision package.
- Create real tracked tasks for Foundation, Authority and Publication after
  approval. Set the dependencies from the roadmap and bind their candidate
  verification and independent reviews. Keep F01/F02/F03/F06 release blocking.
- Amend 0361 to list all three mandatory task IDs directly, plus completed
  0375. Preserve existing prerequisites. Add the proof-inclusive qualification
  matrix to 0361's approved acceptance. Backlog entries carry no Gate weight.
- Require source-local/merged replay equivalence, F08 original evidence and
  ownership identity, F01 large complete coverage, F02/F03 races and
  interruption/settlement, and exact mixed-version and portability boundaries
  on disposable data. Preserve A–F audit regressions, prior v0.6.x guarantees,
  package cold install, CLI aliases, dist parity and isolated downstream-style
  migration. Use pinned toolchain coverage and the existing release quality
  contract.
- Require hosted Quality CI on the exact integrated candidate SHA and an
  independent review of the sprint diff. A different SHA or local PASS
  cannot satisfy the hosted condition. The release hold remains until the
  separate publication authorization.

## Supported amendment for 0361, after approval

Wait until mandatory task IDs and candidate scope exist and dependencies allow
claim. In the claiming checkout, a registered owner claims 0361 under the
unchanged contract and preserves the claim snapshot. Draft the agreed dependency
and acceptance changes as a pending amendment, then run the documented
read-only preview.

```text
apk claim 0361 --owner <registered-owner>
apk task amendment preview 0361 --actor <operator> --reason "<approved scope and dependencies>"
apk task epoch 0361 --owner <registered-owner> --actor <operator> --reason "<same reason>" --approval-digest <operator-approved-digest>
```

Claim before preparing the draft so the prior contract remains pinned.
Present the preview and exact digest to the operator. The operator reviews
it and explicitly runs the epoch command with that digest. If the old contract snapshot
is missing, use the documented `--prior-snapshot` path and the same source
for preview and apply. Refresh evidence on the amended epoch. This package
neither authorizes a digest nor changes 0361.

## Deferred improvements

Broader Git batching, persistent index engine election, immutable packing
and reachability pruning, verified relocation/export, import-cycle reduction,
large facade splits, generalized recovery views, coverage toolchain expansion
and role-context redesign remain follow-up. A validated fixture or measured
target miss can justify an individual proposal. No generic transition engine,
external runtime or hosted metadata store belongs in the sprint.

[Release hold](../../releases/v0.6.6-release-hold.md) ·
[Task 0361](../../../.tasks/0361-qualify-the-lifecycle-sprint-externally-and-release-v066.md) ·
[Amendment rules](../../task-system.md#benchmark-verification)
