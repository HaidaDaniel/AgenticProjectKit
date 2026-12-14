# 0361 · approved amendment and blocked integration

**Release hold continues.** The operator approved the [separate amendment preview](../0361-49e2a7f4/preview.txt) with digest `49e2a7f44992515cdbc4037b0365d3df78b1a25f7da468dcd53ac12042f94cda`. The managed CLI preview matched the published bytes. The [epoch receipt](epoch.log) and [selected journal fields](amendment.json) bind the existing claim, prior epoch, new contract and a new epoch. The owner and reservation were preserved. This is an addition to the frozen candidate's evidence. The [independent verdict](../../../review/FINAL-VERDICT.md) remains specific to that earlier SHA.

## Integration

| Local managed history | SHA |
| --- | --- |
| Approved contract | `40df204682777a03b012bb9b70817a4492c89b42` |
| Frozen sprint, second parent | `66bbdda5c8f66c8ae58cc91d6d8f6267a2b222f9` |
| Integration, first parent is the approved contract | `cb6bec25cf34d64091997219d5fdb20225aaf71f` |

The Git merge was clean. The [tree comparison](integration.json) found only the 0361 card different from frozen. The source and distribution trees are identical to frozen. The IDs above describe local Git objects. The current package remains 0.6.5. No release SHA, hosted candidate job, cold install, full release matrix, independent release review, main merge, tag or publication is claimed.

## Why qualification stopped

1. [File-only verification](verify-integration.log) exited 1 at the live attribution limit of 16 commits or 128 files. APK reported 175 paths and skipped the verification commands. The [Live Gate](live-gate.log) also exited 1 with an unestablished baseline comparison. Inspect the [bounded proof check](https://github.com/HaidaDaniel/AgenticProjectKit/blob/66bbdda5c8f66c8ae58cc91d6d8f6267a2b222f9/src/core/tasks/index.ts#L6577-L6589).
2. [Merged epoch recovery](merge-epoch.log) exited 1 while inspecting 79 commits and two merges. APK could not prove merge `904aad77e45abb39196ff238508b9ee8435dc889`. The [historical ownership scan](https://github.com/HaidaDaniel/AgenticProjectKit/blob/66bbdda5c8f66c8ae58cc91d6d8f6267a2b222f9/src/core/tasks/index.ts#L6247-L6271) tried to read 0221 at claim HEAD `cc58a395d5206e5627b7d7608e553b82aed147a5`. Its claim has no stored contract snapshot. That path was absent at the anchor and the [card](https://github.com/HaidaDaniel/AgenticProjectKit/blob/66bbdda5c8f66c8ae58cc91d6d8f6267a2b222f9/.tasks/0221-add-explicit-audited-task-contract-amendments.md) appeared later, then was blocked. The current card says blocked and owner none. The local baseline journal still ends at claim. The CLI truncated the Git error. No later proof stages are assumed successful.
3. The failed recovery left the baseline, verification and evidence journals byte-identical to their pre-recovery contents. APK's verification run journal remains local. No fallback approval, synthetic record, contract expansion or ownership transfer was used. The existing 0361 scope forbids source changes. The integration must satisfy APK attribution before release qualification.

## Operator decisions and legacy cases

The accepted [contract pair](../0361-49e2a7f4/preview.json) records the conditional delta decision, local Linux/POSIX single-version mutation and path-bound identity, fail-closed cleanup, paced A18 workload, v0.6.7 deferrals, coverage semantics and evidence limits. Final publication requires separate authority.

The [four exact legacy records](legacy/index.json) matched both the approved completion-line hashes and the completed task Markdown hashes. The sole recorded refusal remains a missing completion-time policy snapshot for [0354](legacy/0354.log), [0355](legacy/0355.log), [0356](legacy/0356.log) and [0362](legacy/0362.log). All four Historical Gates remain BLOCKED. Current regressions on a future release SHA remain mandatory. No exception extends to 0221 or 0361.

## Reproduction and limits

From the owning checkout at the integration SHA, inspect `apk task provenance 0361 --json` and `apk task gate 0361`. The file-only run used `apk task verify 0361 --check-files-only --owner <existing-owner>`. A fresh file check writes a new local run. Epoch recovery can mutate the journal on success. Do not replay it as a read-only check. The public export omits private journals and personal identifiers. A fresh clone cannot reconstitute local authority. The [offline check](verify.py) compares these exports against the previous preview and frozen evidence without invoking APK. Run `sha256sum -c SHA256SUMS` and `python3 verify.py` here in the audit checkout.
