# APK v0.6.7 — Consolidated implementation recommendation

**PROPOSED · code baseline `51019449393cf337a1e673926853df79176ae186` (published v0.6.6).** This is a decision package, not approval, task creation, release work or a claim of an observed availability improvement.

## Recommended minimum release

Ship **one measured change that actually resumes a blocked operation**, not a diagnostics-only availability release. My first choice: [R02](reboot-recovery/RESEARCH.md) trusted durable terminal witness and settlement-only replay for positively proven outcomes. It is narrower than redesigning native cleanup and does not authorize a second destructive command. Pair it with [R01](worktree-lifecycle/RESEARCH.md) reason-coded capacity and a safe action link so administrators can free an eligible slot before hitting 32. Prototype [R03](blocker-isolation/RESEARCH.md) as the second availability change **only** if real or representative pressure shows that persistent A frequently stops unrelated cleanup B, and the witnessed multi-intent protocol passes. Keep the simplest serial native executor. If R02's observed incident coverage is too small and R03 proves more impact, choose R03 instead; don't release either merely because its happy path is green. Maintain published limits until evidence supports change.

| Area | Prevent | Automatic recovery / isolate | Independent operations and operator |
|---|---|---|---|
| R01 capacity | Plan/prioritize eligible checkout retirement before hard cap | Metadata-only retirement not a slot; no arbitrary auto-delete. Consider explicit opt-in safe policy only after independent control suite | Existing operations continue within full coverage; operator handles unmanaged/dirty/unknown checkout and explicit authorization |
| R02 reboot | Safe admission before GO, durable terminal witness to shrink uncertainty window | Automatic settlement only of provably terminal exact subject; lost-outcome remains held | R03 may reduce blast radius; unsafe storage, unresolved residue or foreign host needs operator |
| R03 head-of-line | Earlier removal and keep native Git serial | Separate bounded holds so positively disjoint B can progress; no dropping incomplete A evidence | Non-target writes work today where authority is complete. If A might still mutate shared Git or sources are unreadable, hold B |
| R04 attribution | Keep task histories bounded / use explicit reviewable epochs where appropriate | Prototype full proof vs bounded display; no blind increase. Remove 16-row coupling only after integrated parity and load | 18/93 historical 0361 also had separate competing 0221; successor decisions are operator-owned |
| R06 missing lineage | Pinned material contract and explicit lifecycle handoffs for new tasks | Recover scope from a pin, not a missing historical release | Preserve 0221 and legacy snapshots; authentic original evidence or approved separate new work only |
| R05 continuation | Long-running task review before limits | No auto-supersession; existing block + independently qualified successor can continue a specifically authorized scope | Operator maps obligations, authorizes new claim and any exceptions; no inherited PASS |
| R07 churn | Existing bounded fresh capture; shrink measured witness window | Classify only per-entry benign races; no general retry of failed mutations | Mixed/incomplete authority remains held; neutral-environment rerun and real-lane measurement outstanding |

## 1. Диагностические улучшения

Unify cause/action mapping: live slots vs authority, recognized cleanup phase vs unknown, status capture churn vs blocked lifecycle, projected proof limit vs actual graph limit. Use current CLI where possible. R05/R06 runbook+read-only preview is independently useful if it reduces manual steps, but goes in documentation/planning, not the release availability numerator. Never put credentials, raw receipts or paths in public telemetry.

## 2. Реальные исправления availability

- **Primary candidate**: positively witnessed native terminal settlement across process loss; explicit current operator cleanup already authorized; no new deletion policy.
- **Conditional candidate**: case of unrelated B cleanup blocked by A whose shared Git activity is proven stopped; retain A's recognized durable hold while B finishes. If A source is unknown or its native Git may run, B stays blocked.
- **Candidate only after prototype / evidence:** allow long but complete and unambiguous live proof even when report can show only 16 items. Not equivalent to raising DAG, file or resource bounds. R07 retry extensions require a demonstrated new false refusal; no blanket repeat.

## 3. Архитектурные улучшения

Separate three independently validated facts: **resource quiescence, outcome persistence, lifecycle authority**. Preserve one writer-version per common directory; no schema-blind rollback. A witnessed registry of per-generation removal holds can replace singleton publication only after migration, lock-order and full-inventory checks prove genuine isolation. Keep Git execution serial even if several intents are held. For attribution, use full internal computation and bounded diagnostic view as distinct results. Don't add a daemon/infrastructure scheduler as a prerequisite. A quarantine-first remover or richer transaction log may ultimately cover the mid-removal failure tail; compare cost and safety duration before adopting.

## 4. Необходимые прототипы и будущий порядок работ

These are planning briefs, not executable task contracts.

| Order | Work | Exit |
|---:|---|---|
| 1 | Establish stable synthetic/workload baseline for R02/R03 and rerun R07's one failed guard on neutral pinned Linux; collect per-operation holds, traces and p95 | Classify fixture vs product, separate normal vs injected failures, record denominator and initial blocked minutes |
| 2 | VM kill/reboot/power-cut test with exact tag, then R02 terminal-witness-only research variant | Test every publication boundary, duplicated settlement, corrupt/missing identity, and case where false recovery would delete files |
| 3 | Same-common-dir R03 model and disposable prototype with stopped A and disjoint B; unknown native A and bad source controls | Show A remains fenced, B frees a slot, C task progress survives where authority is complete. Measure whether R03 earns release scope |
| 4 | [R04 integrated parity spike](attribution-scaling/PROTOTYPE.md), in parallel with #2 or #3 | Disposable exact fixture; 18/93 clean and late conflict, consumer proof/format/semantic parity. No effect from five-case model claimed |
| 5 | Select minimum production scope with operator; only then prepare tasks | Choose one demonstrably beneficial fix and minimal capacity UX, keep others gated |
| 6 | If separately approved: implement, run independent read-only review and exact release qualification | No uncontrolled writer mix, no changes to historic evidence, bounded failure/rollback and measured actual improvement |

**Release qualification proposals:** in pinned Linux/POSIX VM with 1/2/4 agents, 0/24/100 archived receipts, at fixed 27/31/32 plus overload boundaries, report median/p95 time-to-safe-progress, held operations per 100 runs, held minutes including operator time, manual settlements and concurrent unrelated completion rate. Paired baseline/candidate, same load and phase injection, at least 100 per selected supported recovery class for the improvement claim; report counts/uncertainty, zero attributable false deletion/release/signals/ownership/evidence changes or regression in F02/F03/F08/N1. Targets: **≥50% fewer held operations in the selected recoverable class**, 100% success on eligible terminal-witness/disjoint fixtures, 0 enabled unknown-outcome cases; p95 idle no more than +10%, track cross-task advancement separately. If positive class is rare, state class-only impact, not overall 50%. Keep result raw for cold/warm and power-cut vs normal reboot. R07 optional improvement only if its current-build false refusals appear outside the artificially constrained environment.

## 5. Отложенное

Full multi-Git native concurrency; infinite worktree capacity and solitary per-task interpretation of shared sources; purge/packing/DB storage; unqualified reboot takeover; automatic supersession or recovery of absent closing evidence; mandatory infrastructure service; hard SLOs for Windows/macOS/network FS. Some can be revisited after measured evidence, not policy bypass.

**Next:** R09 → R08 → R10 → R11; then v0.7.0 by dependency graph. The v0.6.7 evidence gap in R07 stays open and does not stop independent profiling.
