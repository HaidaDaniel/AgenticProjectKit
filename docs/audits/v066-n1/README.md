# 0386 partial native removal

Dots subject `4220006b8f01af6e58ee9789cc44ec72243a1c4b`. Release hold continues. No change to the 0361 contracts or historical evidence.

Git can delete the registration even when unlinking checkout files fails. The checkout can then contain its original `.git` file. Recovery required a live administration path to explain that file, even after proving that the sealed path was absent. This made the result depend on directory traversal order.

The existing recovery proof still requires the original registration witness and rejects a missing witness, a replaced entry, an unreadable remnant or a competing registration. Only after that proof does the residue walk compare a regular, single-link file byte for byte with the canonical absolute pointer derived from the seal, including its LF. It never follows a surviving pointer. The checkout generation, technical quiescence, verified receipt, history, quarantine and final publication checks are unchanged.

## Disposable tests

Linux, unprivileged, Node 22.22.1. [Results and tested file hashes](controls.json). Each cell gives the original repository C1 result followed by the [read-only root probe](readonly-root.ts.txt). The probe creates the task lock directory before removing write permission on the root. It checks that native Git actually failed, the pointer survived unchanged and the administration disappeared before restoring permissions and retrying. The standalone Dots report and any separate test attachment were unavailable at measurement time. These are independent runs of the repository test and a local reproducer.

| Git | Filesystem | 13de98a | 4220006 | 0386 |
| --- | --- | --- | --- | --- |
| 2.43.0 | ext4 | pass / pass | pass / fail | pass / pass |
| 2.43.0 | tmpfs | pass / pass | fail / fail | pass / pass |
| 2.53.0 | ext4 | pass / pass | pass / fail | pass / pass |
| 2.53.0 | tmpfs | pass / pass | fail / fail | pass / pass |

Every failure in this matrix reported unexplained `.git` residue. An earlier fixture attempt lacked the lock directory and stopped before Git. A concurrent diagnostic capture also refused changed inputs during setup. Neither established the partial-removal precondition.

For the paired replay, extract each revision's `src`, `package.json` and `tsconfig.json` under `tmp/apk` with dependencies available. Append the probe to a disposable copy of `src/core/tasks/task.test.ts` in the same directory. Use the selected Git first on PATH and a fresh TMPDIR on each filesystem. Select `^(C1 a failed native|N1 readonly)` with the command below on that copy. The candidate and fixed labels in the JSON refer to the same code with the paired and permanent tests respectively.

```sh
node --import tsx --test --test-name-pattern='^(N1 |C1 a failed native)' src/core/tasks/task.test.ts
node --import tsx --test --test-name-pattern='^(F08|C1 |legacy migration)' src/core/tasks/task.test.ts
```

The permanent N1 and original C1 passed on all four combinations. They cover another worktree's pointer, changed text, appended data, symlinks, operator notes, failed deletion, rollback refusal, replaced administration, unavailable sources, conflicting evidence, quarantine replacement and final settlement. The second command passed all 22 cases, including 16 F08 ownership checks.

The [existing replay](../v066-final-corrective/replay/run.sh) supplied the writer and conflict probes and the migration interruption, shard replacement and unrelated registration controls. F02 refused the late target writer. Some concurrent cleanups refused before Git as the journal witness changed. Four additional trials compared the Historical Gate proof and retried once after any refusal. One completed directly and three completed on retry with identical proof. F03 blocked Gate and cleanup on a conflicting third source, retaining the checkout. An unrelated unavailable checkout blocked cleanup until restored. Its registration and untracked data survived and the Historical Gate passed. Interrupted migration resumed with one event and a changed shard prevented premature retirement.

## Prior evidence for Dots

* [Developer archive identity](evidence/archive.json) includes the measured SHA-256 and manifest digest. All 219 names were unique, ZIP integrity passed and the 218 payload hashes matched both the manifest and the expanded files. The revision, tree, source and dist matched Git. This checks consistency without an independently signed digest.
* [Original exported quality log](evidence/first-proc-quality.log.gz) is the developer ZIP log compressed without changes. Its only difference from local raw output is the repository path placeholder. On 62a1487 the reused-PID fixture saw ENOENT during lstat of /proc/32343. The guardian refused unresolved identity. This was a transient test failure consistent with process exit during enumeration. The scanner was unchanged from 13de98a and the same revision passed on rerun. This does not rule out recurrence.
* [Four original lines](evidence/original-completion-records.jsonl) matched the audit intake and each occurred once in the primary journal. [SHA-256 values](evidence/legacy.json) cover the file and individual records with and without LF. Their missing completion-time snapshots still block Historical Gate for 0354, 0355, 0356 and 0362. The ignored journal cannot establish pre-intake immutability.
* [Read-only 0361 capture](evidence/0361.json) distinguishes the unchanged managed checkout from primary. [Applied amendments](evidence/amendments.json) index exact epoch lines by task and first eight approval digits. The 0361 [approved preview](../../research/v066-roadmap/0361-amendment-preview.txt) matches the intake copy. The five other previews are in [the corrective sprint](../v066-final-corrective/). No later 0361 epoch was present. No preview grants new authority. Keep these copies outside runtime journals.
