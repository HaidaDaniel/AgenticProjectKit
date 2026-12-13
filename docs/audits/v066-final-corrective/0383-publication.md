# 0383 lifecycle publication qualification

The lock orders below describe the changed production entrypoints. P is the common publication guard, C the common per-task coordination lock, W the workspace membership lock, and T the checkout-local task lock. Checkout admission pins directory generation and common identity. Local locks protect local multi-stage workflows, and P orders authoritative writes against the target seal.

| Writer family | Entry and sink boundary | Acquire order and recovery oracle |
| --- | --- | --- |
| Agent records | Registration writes the agent shard and records its run event. Migration reads legacy inputs under a generation pin, then copies shards and separately retires the legacy input pair. | P at each write and at retirement. Before retirement both file witnesses must match. Runs retire before agent metadata. Marker/target seal refusal preserves legacy bytes. Retrying a partially copied journal deduplicates exact events. |
| Run logs | Normal append and migration use the same shard writer. | P at append. Migration reads existing shard outside P and rechecks its file identity under P. Run telemetry can follow a durable task or evidence write. |
| Evidence | Verification, review, decisions, completion and worker results use the evidence sink. | Evidence append lock then P. Uniqueness prepares complete combined proof and rechecks its witnesses before appending. Partial publication of unrelated telemetry cannot stand in for evidence. |
| Verification runs | Started and terminal receipts, manual verification, guardian receipts and output logs. | C then local verification journal lock then P for journal append. Started publication includes the guardian header. Guardian observation after admission and optional output rely on the unsettled-run fence. Manual verification orders against completion through C. |
| Baselines | Claim, epoch and handoff journal writes. | C then T then the baseline lock. Checkout sealing waits for T. Native Git epoch witnesses retain their original checks. |
| Recovery journals | Claim recovery and deduplication journals feed task authority. Reconciliation uses its own task-bound lock. | Claim recovery uses C/T as applicable then P at journal write. Reconciliation coordinates its publication with the active or archive T. Lock-recovery metadata is operational state guarded by live-owner checks. |
| Task contracts | Create, archive, promotion, claim, transitions, workspace handoff and recovery. | T, with C first for per-task transitions. Seal takes active T then archive T before P. |
| Reviews | Prepare and result have generation admission. Results append canonical revision-bound evidence. | Preparation takes the local review-run lock then P. Review result takes C then review-budget lock then evidence append lock then P. Worker activation and orphan cleanup share the review-run lock. |
| Human decisions | Initial generation pin, exact subject capture and canonical evidence append. | C before evidence lock and P. The decision and `done` are ordered on the same C. |
| Worker sessions | Package plus activation and worker result. | Stage under T, then use P for the directory rename. Activation uses P separately, inside the review-run lock for review. Recoverable issuance after claim belongs to 0384. |
| Workspace records | Creation, adoption, removal and quarantine. | W precedes C when required. A seal uses W, C, active T, archive T, P. Git history and native effects occur outside P. Recovery checks current authority and original intent, workspace and administration binding before destructive effects. |
| Reservations | Claim, handoff, recovery, terminal transition and workspace retirement. | Claim creates its reservation inside C and T after checkout admission and the deterministic state check. Release rollback covers only a newly created reservation. Workspace membership operations additionally use W where applicable. |
| Preservation receipts | Manual preserve and cleanup prepare a content-addressed immutable receipt. | W orders receipt publication against membership changes. Manual capture, validation, encoding, hashing and staging happen before P. Under P the source version witnesses are rechecked and the staged receipt is linked. Cleanup owns the target seal before capture. |
| Protocol metadata | Marker initialization, original seal, native intent admission and settlement. | Marker-aware writers check protocol on admission. W/T/P establish the seal. W and C serialize the native phases. The guardian control gate opens only after the durable attempt record. |

Marker-blind binaries remain outside the supported concurrent writer set. A native attempt remains fenced when the original guardian's outcome cannot be proved. A reboot, a different PID namespace, or an unavailable guardian identity can make an existing attempt permanently unverifiable. Preserve the intent, checkout or quarantine residue, and receipt in that state. Supported destructive removal requires a Linux guardian and proof of quiescence. Fresh destructive cleanup is refused on other platforms. Read-only inspection and owner-private preservation remain available where their own preconditions hold.

## Disposable verification

The [raw fixture results](0383-dynamic-evidence.json) bind production behavior to `c08700f50fbef7f890553c37c044a5f3d8383348`. The sealed-workspace probe invoked registration, migration, journal and manual verification, epoch, claim recovery, task creation, review preparation, human decision, worker issuance and claim with the target seal in place. It compared bytes under the target task and lifecycle directories after each refusal. The sibling checkout published while the seal remained active. The original checkout migrated its legacy journal after rollback.

The F02 barrier paused cleanup after linking the receipt. Current CLI refused the late target registration, cleanup succeeded and Historical Gate retained the same proof. The F03 three-source conflict fixture refused cleanup and kept the target. A separate retirement fixture injected a competing evidence identity after the first receipt-backed unlink. The second file survived, the intent remained present and the guardian had not started. Focused native-resume coverage also exercised a replacement Git administration directory and a source that disappeared after the initial attempt.

The Git stall fixture deliberately delayed Git discovery in one checkout while an unrelated checkout registered. On the audit baseline the stall occurred under P and the independent registration failed after 5310.80 ms. On the corrective implementation the stall occurred in preflight and the independent registration succeeded in 243.26 ms.

| Build and phase | Samples | Wait p50 / p95 / max, ms | Hold p50 / p95 / max, ms |
| --- | ---: | ---: | ---: |
| Audit baseline, idle | 38 | 14.1 / 42.1 / 51.1 | 6.1 / 54.2 / 362.6 |
| Audit baseline, pending native cleanup | 39 | 12.1 / 31.7 / 37.2 | 7.7 / 58.0 / 102.8 |
| Corrective implementation, idle | 38 | 3.2 / 19.8 / 44.1 | 3.9 / 21.6 / 52.1 |
| Corrective implementation, pending native cleanup | 39 | 4.6 / 23.2 / 263.4 | 5.6 / 35.7 / 98.3 |

The paired diagnostic workload used nine live registrations and zero archived receipts, with 12 seconds of polling per phase and an 18-second native-removal delay. These are small contention samples. The corrected hold span includes the entire lock callback, while the old span omitted admission, so the wait and hold partition differs. Both builds completed all four claim, verify and done cycles in each phase and all independent registration attempts. Status failed throughout this short stress fixture on both builds. Typical status and attention availability remain a separate 0385 acceptance condition.

The independent first review of `d5947a4ffd29e6a1948ea88a8fca05081c09bd27` requested changes on actual Git work under P, registration identity and the retirement interleaving. The successor contains those fixes and still requires canonical qualification, the completed writer-family evidence inventory and fresh review.
