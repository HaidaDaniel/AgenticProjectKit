# Dots §10 · N1/C1 qualification on 66bbdda

**The frozen candidate meets the N1/C1 acceptance criteria supplied in §10.** APK task 0386 remains done. No implementation, release or 0361 changes were made.

## What was verified

The [Dots logs](dots/c1/) are from `APK-v066-delta-evidence-4220006.zip` (SHA-256 `cd5026b354d84260ca07a981e9eed3897e90d7a5d87269c89dc52791f3b229e5`). All 45 entries in its manifest verified. The [neutral canonical log](dots/canonical-neutral.log) reports one failure among 1,314 tests. All four focused failures name the same test and the same assertion at `src/core/tasks/task.test.ts:16602` on 4220006. Instead of the expected EACCES on repeated deletion, recovery classified the surviving `.git` as unexplained residue.

The [original C1 body](replay/C1-original.ts.txt) is byte-identical on 4220006 and 66bbdda. Its SHA-256 is `b56c374c5685cf083dc68ea92c7f98a0765c087b8c7a607d665d5cffd7e5f5e9`, measured from the test declaration up to the newline preceding the next test. [The implementation diff](replay/production.diff) removes the dependency on the live administration path in the residue walk. It verifies a single-link regular file against the canonical bytes of the sealed absolute Git pointer, including LF. The pre-existing checks of directory generation, quiescence, sealed registration or proven absence, receipt, source authority, quarantine and settlement still apply.

## Results

Linux, non-root, Node 22.22.1. Each cell in the last two columns gives results in order for 13de98a, 4220006 and 66bbdda. N1 means that the old subject refused the exact canonical pointer. [Full results](replay/results.json) and [individual logs](replay/logs/) are included.

| Git | Filesystem | Unmodified C1 | CLI resume after permissions restored with pointer present |
| --- | --- | --- | --- |
| 2.56.1 | ext4 | pass / pass / pass | pass / N1 / pass |
| 2.56.1 | tmpfs | pass / N1 / pass | pass / N1 / pass |
| 2.47.3 | ext4 | pass / pass / pass | pass / N1 / pass |
| 2.47.3 | tmpfs | pass / N1 / pass | pass / N1 / pass |

* Both Dots and the local native Git control observed permission denial, exit 255, missing registration and surviving pointer. On this ext4 mount, **unmodified C1 on the old subject passed**, unlike the two Dots ext4 failures. [Separate observations](replay/witness.log) explain the difference. The local ext4 C1 lost both the pointer and the administration entry. Both local tmpfs cases retained only the pointer and failed on 4220006. The controlled checkout-root fixture guaranteed pointer survival on all four combinations.
* The permanent N1 test passed in every cell. The built CLI returned the expected EACCES with permissions still restricted, retained the exact intent and receipt, restored the workspace path, and settled after permissions were restored. The immediate retry control on 4220006 still failed after restoring permissions. Each successful recovery preserved the original Historical Gate subject and evidence set, receipt bytes and sibling data.
* In each cell the CLI refused four changed pointers, an unknown user file, a damaged receipt and an unavailable sibling. Eight additional checks covered hard links, directories, FIFO, missing LF, CRLF, path aliases, invalid bytes and dangling administration. All 60 refusal checks passed. Restoring the original proof allowed cleanup. The permanent N1 test also covers a symlink. [Historical Gate 0386](replay/historical.log) still passes with its original evidence set.

## Section 10 acceptance

The operator supplied the full report in chat after the first replay. Its [acceptance paragraph](checks/acceptance.txt) resolves the earlier uncertainty about the scope of N1. The Dots ZIP supplies the original logs. The restored-permission TAP log omits its modified test source, so the direct CLI restoration probe reconstructs that sequence. Its assertions verify the actual state after cleanup.

| Requirement | Observed on 66bbdda |
| --- | --- |
| Accept the exact sealed pointer when Git has retired the administration | The recovery authority check at src/core/workspaces/index.ts lines 3385–3411 still demands matching presence or independently proven absence. Lines 3311–3368 compare the regular file to the sealed bytes. The earlier prefix check stays removed. |
| Reject changed pointers, replacements and unexplained residue | The unchanged [C1](replay/C1-original.ts.txt) covers a replaced administration entry, conflicting evidence, unknown data and replacement of the quarantine. The [N1 regression](replay/N1-frozen.ts.txt) and the additional CLI checks passed in all four cells. |
| Return EACCES and preserve proof until the filesystem permits cleanup | The locked retry left the original pointer, intent and receipt intact. Restoring permissions alone allowed supported cleanup in 4/4 cells. No Git repair was performed. |
| Ordinary successful removal | 4/4 first attempts succeeded. The checkout, registration, administration and intent were gone. The sibling data and historical subject and evidence remained intact. |
| Independent sibling publication | 4/4 registrations in a separate linked checkout succeeded while a real partial removal was pending. The agent record and its single run event survived retry and settlement byte for byte. The intent and receipt stayed unchanged during publication and the EACCES retry. |
| Original Dots writer controls | 77/77 passed using Git 2.56.1 on ext4 with the original Dots Python script that hashes the standalone intent. All 61 negative controls refused with no changes in the compared files. All 16 sibling publications succeeded on the first attempt, including cleanup. |

[Adjacent checks](checks/adjacent.py) · [Git 2.47.3](checks/adjacent-2.47.3.jsonl) · [Git 2.56.1](checks/adjacent-2.56.1.jsonl) · [Writer results](checks/writers.jsonl) · [C1 replay](replay/REPRODUCE.md) · [Additional replay](checks/REPRODUCE.md)

## Canonical verification on the frozen commit

Local Linux verification ran on `66bbdda5c8f66c8ae58cc91d6d8f6267a2b222f9`. The command `pnpm quality:ci` exited 0 with 1,315/1,315 source tests and 38/38 documentation tests, zero skipped. Coverage was 91.46% for lines and statements, 98.36% for functions and 83.13% for branches. Node 22.22.1, pnpm 10.28.1 and system Git 2.43.0 ran with two CPUs, explicit empty Git config files and a dedicated external TMPDIR. The Git 2.47.3 and 2.56.1 runs above cover the focused matrix.

A clean `pnpm build` from the frozen source and build scripts extracted into scratch matched every one of the 124 tracked dist files. The comparison used the Git objects, the local dist and the clean output. Checked Git status including ignored and untracked paths under dist returned exit 0 with empty stdout. Tracked files stayed unchanged. The copies of build and CI logs and the coverage summary replace the repository path with `<repo>`.

[CI log](checks/quality-ci.log) · [Coverage](checks/coverage-summary.json) · [Build](checks/parity.log) · [Verification metadata](checks/verification.json)

This addendum supersedes the earlier pending §10 assessment. It records local verification for Dots. The original Dots verdict applies to 4220006. Hosted release qualification, operator decisions and 0361 remain pending. Release hold continues.

Run `sha256sum -c SHA256SUMS` at the root of this extracted supplement. The nested dots/SHA256SUMS is the original manifest for the full supplied ZIP. Only the relevant original files are included here.
