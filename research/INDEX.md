# APK continuous architecture research

**Scope:** post-v0.6.6 technical research only. Separate from independent release audits, task contracts and production. See [roadmap](ROADMAP.md), [decisions](DECISIONS.md), [open questions](OPEN-QUESTIONS.md) and [architecture inventory](BASELINE.md).

| ID / topic | Target | Priority | Status | Confidence | Depends on |
|---|---|---|---|---|---|
| [R01](v0.6.7/worktree-lifecycle/RESEARCH.md) · Worktree lifecycle/capacity | v0.6.7 | P0 | READY_FOR_IMPLEMENTATION_PLANNING (только диагностика) | Высокая по границам; средняя по эффекту UX | – |
| [R04](v0.6.7/attribution-scaling/RESEARCH.md) · Attribution scaling | v0.6.7 | P0 | PROTOTYPE_REQUIRED | Высокая для причины отказа; не измерена цена расширенного proof | – |
| [R05](v0.6.7/task-supersession/RESEARCH.md) · Supersession / baseline renewal | v0.6.7 | P0 | READY_FOR_IMPLEMENTATION_PLANNING (runbook/preview only) | Высокая по случаю 0361→0388; средняя по обобщению | R04, R06 |
| [R06](v0.6.7/historical-provenance/RESEARCH.md) · Historical provenance | v0.6.7 | P0 | READY_FOR_IMPLEMENTATION_PLANNING (diagnostics only) | Высокая по семантике; подлинный локальный handoff не доступен | – |
| [R02](v0.6.7/reboot-recovery/RESEARCH.md) · Reboot recovery | v0.6.7 | P1 | PROTOTYPE_REQUIRED | Высокая по текущей границе; гипотеза recovery требует VM | R01 |
| [R03](v0.6.7/blocker-isolation/RESEARCH.md) · Blocker isolation | v0.6.7 | P1 | PROTOTYPE_REQUIRED | Высокая по lock/intent; эффект в нагрузке не измерен | R01, R02 |
| [R07](v0.6.7/process-churn/RESEARCH.md) · Process churn | v0.6.7 | P1 | ADDITIONAL_RESEARCH_REQUIRED (neutral/load) | Высокая по ветвям; один environment-sensitive контроль не зелёный | R02 |
| [R08](v0.6.8/history-compaction/RESEARCH.md) · Retention / compaction | v0.6.8 | P1 | PROTOTYPE_REQUIRED (index only); destructive retention DEFERRED | High on preservation; cost split unmeasured | R09 |
| [R09](v0.6.8/performance-scaling/RESEARCH.md) · Performance scaling | v0.6.8 | P1 | READY_FOR_IMPLEMENTATION_PLANNING (measurement/preflight); PROTOTYPE_REQUIRED (optimizations) | Sparse + published strong; E2E and tokens unmeasured | R01, R04 |
| [R10](v0.6.8/verification-reuse/RESEARCH.md) · Verification reuse | v0.6.8 | P1 | READY_FOR_IMPLEMENTATION_PLANNING (preflight); broader reuse PROTOTYPE_REQUIRED | High on existing resume; savings not proven | R09 |
| [R11](v0.6.8/workflow-overhead/RESEARCH.md) · Workflow overhead | v0.6.8 | P1 | READY_FOR_IMPLEMENTATION_PLANNING (phase ledger/preflight) | Release case traceable; representative costs unmeasured | R09, R10 |
| [R12](v0.7.0/agent-delegation/RESEARCH.md) · Delegation model | v0.7.0 | P2 | PROTOTYPE_REQUIRED | Current APK issuance tested; runtime/cost gain untested | – |
| [R13](v0.7.0/static-dynamic-delegation/RESEARCH.md) · Static / dynamic delegation | v0.7.0 | P2 | JOINT_MOCK_E2E_PASS; durable lifecycle PROTOTYPE_REQUIRED | Actual 2.5.1 transport into accepted fixture; no LLM | R12, R15 |
| [R14](v0.7.0/harness-adapters/RESEARCH.md) · Harness adapters | v0.7.0 | P2 | OPEN_CODE_MOCK_TRANSPORT_PASS; DEV real provider pending | High on pinned CLI transport; actual model untested | R12 |
| [R15](v0.7.0/workspace-isolation/RESEARCH.md) · Worker authority / isolation | v0.7.0 | P2 | MOCK_E2E_PASS; real harness isolation PROTOTYPE_REQUIRED | High for mock; no real sandbox/LLM extrapolation | R01, R12 |
| [R16](v0.7.0/agent-onboarding/RESEARCH.md) · Onboarding / identity | v0.7.0 | P2 | READY_FOR_IMPLEMENTATION_PLANNING (read-only onboarding) | Exact init/sync/register control; identity authority unchanged | – |
| [R17](v0.7.0/agent-branches/RESEARCH.md) · Publication branches | v0.7.0 | P2 | READY_FOR_IMPLEMENTATION_PLANNING (opt-in process) | Native ref and stale-tip tested; production ACL untested | R16 |
| [R18](v0.7.0/experimental-qualification/RESEARCH.md) · Experimental qualification | v0.7.0 | P2 | BENCHMARK_READY; real runs OPERATOR_DECISION_REQUIRED | Mock oracles and calculator passed; no model savings claim | R12–R15 |

| Completed | Exact analyzed SHA | Evidence / recommendation | Last publication | Next |
|---|---|---|---|---|
| R01 | `51019449393cf337a1e673926853df79176ae186` | [Results](v0.6.7/worktree-lifecycle/EVIDENCE.md): expose current capacity and preview routes; no auto-cleanup or higher operating cap | [Commit history for the report](https://github.com/HaidaDaniel/AgenticProjectKit/commits/dots/audit/research/v0.6.7/worktree-lifecycle/RESEARCH.md) | R04 on the 16-commit projection; then R06 and R05 |

| R04 | `51019449393cf337a1e673926853df79176ae186` | [Executed standalone model and integrated prototype plan](v0.6.7/attribution-scaling/PROTOTYPE.md); keep safety ceilings until integrated parity and load are measured | [Report history](https://github.com/HaidaDaniel/AgenticProjectKit/commits/dots/audit/research/v0.6.7/attribution-scaling/RESEARCH.md) | R06, then R05 |

| R06 | `51019449393cf337a1e673926853df79176ae186` | Preserve unresolved claims; provide read-only missing-witness triage | [Report history](https://github.com/HaidaDaniel/AgenticProjectKit/commits/dots/audit/research/v0.6.7/historical-provenance/RESEARCH.md) | R05 |

| R05 | `51019449393cf337a1e673926853df79176ae186` | Reuse block + independent claim; compare obligations and candidate authority without transferring earlier PASS | [Report history](https://github.com/HaidaDaniel/AgenticProjectKit/commits/dots/audit/research/v0.6.7/task-supersession/RESEARCH.md) | R02, then R03 and R07 |

| R02 | `51019449393cf337a1e673926853df79176ae186` | Recover automatically only when terminal outcome and durable authority are both proven; measure avoided holds | [Report history](https://github.com/HaidaDaniel/AgenticProjectKit/commits/dots/audit/research/v0.6.7/reboot-recovery/RESEARCH.md) | R03 |

| R03 | `51019449393cf337a1e673926853df79176ae186` | Preserve readable pending fences and admit a later disjoint cleanup from a witnessed bounded intent set | [Report history](https://github.com/HaidaDaniel/AgenticProjectKit/commits/dots/audit/research/v0.6.7/blocker-isolation/RESEARCH.md) | R07 |

| R07 | `51019449393cf337a1e673926853df79176ae186` | Preserve typed recapture; confirm one anomalous environment-sensitive test in neutral host; quantify before broader retry | [Report history](https://github.com/HaidaDaniel/AgenticProjectKit/commits/dots/audit/research/v0.6.7/process-churn/RESEARCH.md) | v0.6.7 recommendation, then R09 |

**v0.6.7 synthesis:** [Implementation recommendation](v0.6.7/IMPLEMENTATION-RECOMMENDATION.md). R07 retains a neutral-environment evidence gap; research disposition does not unlock an implementation or release gate. Next: R09 → R08 → R10 → R11.

| R09 | `51019449393cf337a1e673926853df79176ae186` | Disposable timing/FS/Git counts; expensive verification admission outranks speculative caching | [Report history](https://github.com/HaidaDaniel/AgenticProjectKit/commits/dots/audit/research/v0.6.8/performance-scaling/RESEARCH.md) | R08 |

| R08 | `51019449393cf337a1e673926853df79176ae186` | Preserve original bytes; evaluate command-local normalization before sidecar | [Report history](https://github.com/HaidaDaniel/AgenticProjectKit/commits/dots/audit/research/v0.6.8/history-compaction/RESEARCH.md) | R10 |

| R10 | `51019449393cf337a1e673926853df79176ae186` | Resume already reuses current owner-local checks; prevent invalidated long runs first | [Report history](https://github.com/HaidaDaniel/AgenticProjectKit/commits/dots/audit/research/v0.6.8/verification-reuse/RESEARCH.md) | R11 |

| R11 | `51019449393cf337a1e673926853df79176ae186` | Measure verified critical path, reduce ordering/representation costs without collapsing operator authority | [Report history](https://github.com/HaidaDaniel/AgenticProjectKit/commits/dots/audit/research/v0.6.8/workflow-overhead/RESEARCH.md) | Consolidated v0.6.8 |

**v0.6.8:** [Consolidated implementation recommendation](v0.6.8/IMPLEMENTATION-RECOMMENDATION.md). Next research: R12, then R15/R14 and other tracks according to the dependency graph.

| R12 | `51019449393cf337a1e673926853df79176ae186` | One canonical Task, bounded packet and disposable workspace; no extra task/ref per attempt | [Report history](https://github.com/HaidaDaniel/AgenticProjectKit/commits/dots/audit/research/v0.7.0/agent-delegation/RESEARCH.md) | R15/R14, then R13; R16 independently before R17 |

| R15 | `51019449393cf337a1e673926853df79176ae186` | Disposable existing-Task workflow: 5/5 mock controls, no child Task/worktree | [Report history](https://github.com/HaidaDaniel/AgenticProjectKit/commits/dots/audit/research/v0.7.0/workspace-isolation/RESEARCH.md) | R14 |

| R14 | `51019449393cf337a1e673926853df79176ae186` | Actual OpenCode 2.5.1 with loopback mock: result, resume, capability deny, cancellation observations | [Report history](https://github.com/HaidaDaniel/AgenticProjectKit/commits/dots/audit/research/v0.7.0/harness-adapters/RESEARCH.md) | R13 |

| R13 | `51019449393cf337a1e673926853df79176ae186` | Joined actual OpenCode CLI loopback + mock patch + restricted deterministic accept controls | [Report history](https://github.com/HaidaDaniel/AgenticProjectKit/commits/dots/audit/research/v0.7.0/static-dynamic-delegation/RESEARCH.md) | R16 |

| R16 | `51019449393cf337a1e673926853df79176ae186` | Reuse exporter and explicit collision-safe registration | [Report history](https://github.com/HaidaDaniel/AgenticProjectKit/commits/dots/audit/research/v0.7.0/agent-onboarding/RESEARCH.md) | R17 |

| R17 | `51019449393cf337a1e673926853df79176ae186` | Stable publication ref is optional; Git ref CAS and no extra worktree demonstrated | [Report history](https://github.com/HaidaDaniel/AgenticProjectKit/commits/dots/audit/research/v0.7.0/agent-branches/RESEARCH.md) | R18 |

| R18 | `51019449393cf337a1e673926853df79176ae186` | Pre-registered A/B/C/D DEV experiment, matched quality and cost, no paid calls | [Report history](https://github.com/HaidaDaniel/AgenticProjectKit/commits/dots/audit/research/v0.7.0/experimental-qualification/RESEARCH.md) | Consolidated roadmap/handoff |

**v0.7.0 synthesis:** [Implementation recommendation](v0.7.0/IMPLEMENTATION-RECOMMENDATION.md). Mock/control goals met; DEV and real harness safety/economics still gate implementation.

**Research program complete:** [cross-version roadmap](CONSOLIDATED-IMPLEMENTATION-ROADMAP.md) · [implementation handoff](IMPLEMENTATION-HANDOFF.md). Unresolved experiments stay explicit and do not authorize production work.

Queued entries have no analyzed SHA or recommendation. Apply a delta review when a later exact tree touches any source, test, contract or measurement input; mark STALE where a conclusion no longer has current evidence. Git path history is the authoritative pointer to the publication commit, avoiding a self-referential SHA inside the same commit.
