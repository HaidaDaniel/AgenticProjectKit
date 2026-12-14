# Qualification observations for 51019449393cf337a1e673926853df79176ae186

These observations cover the pre-tag candidate on Linux. The [handoff](README.md) records the overall decision. The [local environment](logs/environment.txt) uses Node 22.22.1 and pnpm 10.28.1. The dist digest from qualification_io.py is `6a503e7a547ea607e0375645156fc5799ba139c0e85651727b285f3cac8b37bd`.

## Consumer and lifecycle reproductions

| Check | Result and supporting logs |
| --- | --- |
| Cold install | [PASS](logs/cold.log). The fresh non-Git store downloaded seven packages with zero reused. The lock resolved to the full public SHA. All three aliases report 0.6.6 with matching help. Init, sync --write, dry sync and lint passed. The [first attempt](logs/cold-first.log) used default pnpm 12 and stopped at dry sync before generation. |
| A | [A1 through A4](logs/af-repro.log) retain the same proof through done, bookkeeping and unrelated work. |
| B | [Downstream copies](logs/downstream.jsonl) distinguish a missing completion record from a missing policy snapshot. Both refuse historical PASS. |
| C and D | [Focused signal log](logs/af-focus.log), [journal](logs/focus-verifications.jsonl) and [tests](logs/focused.log). TERM produced a recorded failure and exit 1. KILL exited 137, leaving a durable start. The next verify recorded interruption. Both focused runs observed the child and no surviving sleep. The broad KILL sample did not observe the child at the first poll. It cannot prove termination alone. [Normal subsequent run](logs/repro-verifications.jsonl) passed. |
| E | [Ignored artifacts](logs/af-repro.log) produce blocked status and a refused preview. |
| F | The original harness deliberately deletes the fixture journal before cleanup. Zero records and a blocked Gate are the resulting negative control. In the [positive replay](logs/af-positive.log) normal cleanup removed the checkout, preserved original evidence bytes in the verified receipt and retained the exact Historical Gate proof and unrelated sibling. |

The only operator exceptions are **0354, 0355, 0356, 0362**. [Unique IDs, line hashes excluding LF, complete Markdown hashes and bookkeeping revisions](logs/legacy/checks.json) match the contract. Each historical result remains **BLOCKED** with one missing completion-time snapshot as the sole blocker. Current regression observations are separate.

| Historical refusal | Current release regression |
| --- | --- |
| [0354](logs/legacy/0354.log) | A–F, including legacy controls, inventory and preservation |
| [0355](logs/legacy/0355.log) | A1–A4, retained subject and selected evidence after unrelated commits |
| [0356](logs/legacy/0356.log) | C/D and focused TERM, KILL, next-run interruption settlement |
| [0362](logs/legacy/0362.log) | Historical replay, empty evidence, legacy snapshot refusal and [proof integrity](logs/gate-integrity.json) |

## Corrective findings

| Area | Evidence and disposition |
| --- | --- |
| F01, F04 | [Archive profiles](logs/controls/) and [all 18 candidate samples](logs/archives.csv). Historical proof matched the original at 31, 32, 33, 100 plus 8 live, 256 and 1,000 archives. Status and attention also exited zero. Each large fixture includes 20,000 padding records. One sample per command is a controlled observation. Parse ratio is total instrumented JSON.parse bytes divided by archive bytes. RSS is process maxRSS in KiB. The checkpoint in the raw reports has its own expected refusals. |
| F02, F06, 0383 | [77 barriers](logs/controls/0383-matrix.jsonl) over 16 entry families. All 16 generation replacements, 16 interruptions, 16 unsupported markers and 13 applicable seals refused. All 16 unrelated sibling publications succeeded. [Late writer](logs/controls/writer.json) was unacknowledged and cleanup refused. [Migration resumed](logs/controls/0383-migration-interruption.jsonl) with one run. [Changed shard](logs/controls/0383-shard-change.jsonl) retained legacy journals until retry. |
| F03, 0383 | [Conflict](logs/controls/conflict.json) blocked Gate and removal. [Changed inputs](logs/removal-retry.json) stopped native start, then settled after retry. [Registration](logs/controls/registration.jsonl) preserved unrelated data. Pending cleanup still requires proof of the prior operation. |
| F05, F07, 0385 | [Integrity probes](logs/gate-integrity.json) cover live and historical refusal and restoration. [Git controls](logs/git-parity.json) exercise this workflow under the harness label 0385. Drift and failing Git status commands fail closed. [Resource observations](logs/archives.csv) include latency and Git calls. See A18 below. |
| F08 | [Original 0373](logs/original-0373.json) re-proved in both retained and merged views. Eight journal hashes matched before and after. [Two independent disposable histories](logs/f08-preserved.jsonl) check multi-hop transfer and recovery through removal. In each case the original completion, baselines and applicable recovery bytes survived in the receipt with identical live, pre-cleanup and post-cleanup proofs. [Focused suite](logs/focused.log) includes invalid handoffs and missing or conflicting recovery. The old temporary repository used to first demonstrate F08 is gone. Fresh fixtures have their own IDs. |
| F09, 0384 | Short and long multiline issuance in [focused tests](logs/focused.log). [23 limits](logs/controls/worker-boundaries.json) include four refused before claim. [10 activation fault cases](logs/controls/worker-interrupt.jsonl) and [four review interruption controls](logs/controls/review-interrupt.jsonl) check retries and budgets. |
| 0386 C1/N1 | [Raw matrix](logs/n1/) includes Git 2.47.3 and 2.56.1 on ext4 and tmpfs. Both exact test blocks passed in every cell without skips. Native Git exited 255 and left the original pointer with the registration removed. C1 verifies unrelated publication during fencing. All 16 [additional CLI probes](logs/n1/n1-cli.log) passed after fixing the harness working directory. The [initial log](logs/n1/n1.log) includes the failed Python imports. The locked harness compares initial and retry intent and receipt bytes across EACCES, then receipt and historical subject and evidence after successful recovery. It prints one receipt hash after equality checks. Altered pointers, replacement administration, unidentified residue and corrupted proof refuse cleanup. |
| 0387 | [29/29 focused tests overall](logs/focused.log) include the 18 vs 16 limit and exact, overlapping, changed, unpinned, shifted and symbolic competing anchors. [Historical Gate](logs/0387-gate.log) passes for 0387. The two refusals for 0361 remain. |
| Architecture | [Metrics](logs/architecture.json) for frozen, correction and release. The correction adds 37 production lines. The candidate remains at 104 production source files, 48,975 lines and 9,253 lines in the task index. |

## Compatibility and accepted boundaries

The [downstream matrix](logs/downstream.jsonl) uses isolated fixture copies. Nuts Garden, Translator Agent, Media Core and Release Watcher had 224/161, 588/493, 96/95 and 32/26 listed/done including archives. Done tasks displayed legacy/unknown. The current Translator copy has 1,322 journal records compared with 1,321 in the earlier document. No journal was adjusted. Task and metadata hashes matched before and after. Old readers v0.6.5, v0.6.4 and v0.6.3 listed their respective fixtures. On Release Watcher an empty valid receipt was admitted, while a foreign identity and unknown protocol made done evidence unavailable. The old CLI ignored all three. [An initial diagnostic control](logs/downstream-config-control.log) refused when Git configuration input locations were unavailable. It was repeated with ordinary configuration on the copies. The harness uses the precise no-completion-record diagnostic to avoid a substring match on no-completion-time-snapshot.

The operator accepted single-version mutations, local Linux/POSIX deployment, path-bound identity and fail-closed recovery. Unprovable native outcomes may block cleanup indefinitely. Older tools are read-only diagnostics. No human attestation substitutes for technical proof.

The operator accepted the [paced A18 series](https://github.com/HaidaDaniel/AgenticProjectKit/blob/51019449393cf337a1e673926853df79176ae186/docs/audits/v066-final-corrective/0385-owner.md) at 0, 24 and 100 archives on its original 0385 subject `3f2723d17456f7d393dff9b1d7b0d69a52d56cb3`. The series was not rerun or relabelled. No saturation SLA applies. Saturation optimization and broad restructuring are deferred to v0.6.7. The accepted async/batch coverage differences preserve the existing thresholds. The earlier redacted package and stopped logs cannot authenticate the original ZIP, signal sender, exact cancellation cause or serial execution.

## Original 0362–0367 failure signals

The [corrective transcripts](logs/corrective/) retain original labels, including pre-fix predictions. 0362 passed 3/3 on interleaving and evidence selection. 0363 passed 11/11 on completion-time policy, later changes and invalid snapshots. 0364 passed 3/3 on the three interrupted completion windows. The [21/21 window and journal tests](logs/corrective/windows.log) cover 0365–0367 including orphan evidence, chained interruption, resume, publication order, structural checks and concurrency.

The 0365 and 0367 probes require plain temporary directories outside a Git checkout. Their first attempts inherited the surrounding Git root and refused on root identity, including exit 1 for 0367. The standalone logs are the relevant diagnostic observations. Symlink writes and oversized or broken journals refused. The normal pair remained readable. G1 rejected duplicate terminal publication. G2 directly constructs a dangling reference below the normal producer and the reader rejected it. The start-order test checks that the real producer publishes the referenced start first. G3 left the live run unsettled and accepted its single terminal. The old harness appends a static defect label on acceptance, even when the total journal has only the valid pair. G4 permits independent run IDs on the same task under the documented 0367 semantics.
