# Supported lifecycle writer inventory

Source baseline: production `ff8e161a` plus Research A/B; paths are relative to
the repository root. "Common" means the shared per-task coordination lock in the
Git common store; "local" means a checkout-local append/task lock. Cleanup holds
the workspace lock and common lock across preservation + removal.

| # | Writer | Source | Data | Lock(s) | Linearization / crash | Concurrent with cleanup? |
| ---: | --- | --- | --- | --- | --- | --- |
| 1 | Agent registration | `src/core/agents/index.ts:374` | `.agentic/agents/<id>.json`, run log | none/local append | write then run-log append; crash may leave shard without event | **yes** — reproduced lost registration |
| 2 | Evidence append | `src/core/tasks/evidence.ts:681` | `.agentic/evidence.jsonl` | evidence append | append under lock; partial line fails closed | via run/other task; not directly fenced |
| 3 | Verification admission | `src/core/tasks/index.ts:8301` | guardian header + `started` run | common + local run/guardian | started visible before checks; pre-GO death launches nothing | no (common) |
| 4 | Per-check evidence | `src/core/tasks/index.ts:8604` | evidence journal | evidence append | append before terminal; orphan evidence candidate-bound | not directly, but run remains unsettled |
| 5 | Verification terminal | `src/core/tasks/index.ts:8627` | `terminal` run | common + run append | terminal fence; crash leaves unsettled | no (common) |
| 6 | Post-terminal verify run log | `src/core/tasks/index.ts:8642` | `.agentic/runs/*.jsonl` | local append | after terminal lock release | **yes** |
| 7 | External `--record` | `src/core/tasks/index.ts:8885,8899` | evidence + run log | evidence/local append | evidence then run log; no common | **yes** |
| 8 | Review evidence | `src/core/tasks/review.ts:622,902` | evidence journal | evidence append | append after review assessment | **yes** |
| 9 | Review run log | `src/core/tasks/review.ts:651,922` | run log | local append | after evidence | **yes** |
| 10 | Human decision | `src/core/tasks/workflow.ts` / review evidence path | evidence journal | evidence append | append-only decision | **yes** |
| 11 | Claim | `src/core/tasks/workflow.ts:343` | reservation, baseline, task file, run log | common → reservation → local task/baseline | baseline before doing publication; release/recovery repairs | no (common) |
| 12 | Release/block | `src/core/tasks/workflow.ts` | task file, handoff baseline, reservation, run log | common + local | handoff then reservation release | no |
| 13 | Epoch/amendment | `src/core/tasks/workflow.ts:399` | baseline/epoch, task file | common + local | append-only epoch publication | no |
| 14 | Completion | `src/core/tasks/workflow.ts:641` | completion evidence, task file, run log, reservation | common + local + evidence | completion before task file; resume/idempotent release | no |
| 15 | Claim recovery | `src/core/tasks/claim-recovery.ts` | recovery journal, reservation, task file | common + local | intent/committed transaction | no |
| 16 | Reconciliation | `src/core/tasks/reconciliation.ts` | reconciliation journal | reconciliation lock | append-only, DAG validation | **not common** |
| 17 | Workspace handoff/prepare | `src/core/workspaces/index.ts:1478,1532,1773` | reservation, workspace record, task file | workspace + common | rebind after worktree creation | no (common) |
| 18 | Workspace adoption | `src/core/workspaces/adoption.ts:234` | marker/record | workspace + common | marker/record publication | no |
| 19 | Workspace cleanup/preservation | `src/core/workspaces/index.ts:2563,2685` | receipt, runtime cleanup, record | workspace + common | preserve → native remove → settle | holds fence |
| 20 | Worker result evidence | `src/core/work/index.ts:992` | evidence | evidence append | after run validation | **yes** |
| 21 | Worker result/issuance run log | `src/core/work/index.ts:838,1022` | run log | local append | after evidence/issuance | **yes** |
| 22 | Dogfood evidence/run log | `src/core/tasks/dogfood.ts:335,397,431` | evidence + run log | evidence/local | append | **yes** |
| 23 | Work session state | `src/core/work/session.ts` | `.agentic/sessions/*` | worker-review lifecycle | session activation/result | **yes** (not common) |
| 24 | Perf trace | `src/core/perf/index.ts` | `.agentic/perf/*` | none | transient | yes (not authority) |

## Classification

- **Same-task coordination or unsettled-run check:** 3–5, 11–15, 17–19 (common lock).
- **Not fenced:** 1, 2 (indirect), 6–10, 16, 20–23.
- **Transient/non-authority:** 24.
- **External writers** (direct file writes, arbitrary Git, editors, scripts) are
  outside any APK fence. They are not covered by the supported-writer guarantee.

## Reproduction

`python3 prototypes/cleanup-regressions.py race` pauses a supported cleanup after the real
preservation receipt is published, runs supported `apk agent register`, resumes
removal, and checks the receipt. Result: 10 acknowledged registrations, workspace
removed, 0 IDs in the receipt (`measurements/f02-writer-race.json`).

This is sufficient to reject the claim that the existing per-task lock fences
all supported writers. The fix must cover the whole checkout resource, not only
the task being removed.
