# Supported lifecycle writer inventory

Source baseline: production `ff8e161a` plus Research A/B; paths are relative to
the repository root. "Common" means the shared per-task coordination lock in the
Git common store; "local" means a checkout-local append/task lock. Cleanup holds
the workspace lock and common lock across preservation + removal.

| # | Writer | Source | Data | Lock(s) | Linearization / crash | Concurrent with cleanup? |
| ---: | --- | --- | --- | --- | --- | --- |
| 1 | Agent registration | `src/core/agents/index.ts:374` | `.agentic/agents/<id>.json`, run log | exclusive shard write; run log uses append mode | write then run-log append; crash may leave shard without event | **yes** — reproduced lost registration |
| 2 | Evidence append | `src/core/tasks/evidence.ts:681` | `.agentic/evidence.jsonl` | evidence append | append under lock; partial line fails closed | via run/other task; not directly fenced |
| 3 | Verification admission | `src/core/tasks/index.ts:8301` | guardian header + `started` run | common + local run/guardian | started visible before checks; pre-GO death launches nothing | no (common) |
| 4 | Per-check evidence | `src/core/tasks/index.ts:8604` | evidence journal | evidence append | append before terminal; orphan evidence candidate-bound | not directly, but run remains unsettled |
| 5 | Verification terminal | `src/core/tasks/index.ts:8627` | `terminal` run | common + run append | terminal fence; crash leaves unsettled | no (common) |
| 6 | Post-terminal verify run log | `src/core/tasks/index.ts:8642` | `.agentic/runs/*.jsonl` | append mode | after terminal lock release | **yes** |
| 7 | External `--record` | `src/core/tasks/index.ts:8885,8899` | evidence + run log | evidence lock; run log append mode | evidence then run log; no common | **yes** |
| 8 | Review evidence | `src/core/tasks/review.ts:622,902` | evidence journal | evidence append | append after review assessment | **yes** |
| 9 | Review run log | `src/core/tasks/review.ts:651,922` | run log | append mode | after evidence | **yes** |
| 10 | Human decision | `src/core/tasks/review.ts:817` | evidence journal | evidence append | append-only decision | **yes** |
| 11 | Claim | `src/core/tasks/workflow.ts:343` | reservation, baseline, task file, run log | common → reservation → local task/baseline | baseline before doing publication; release/recovery repairs | no (common) |
| 12 | Release/block/cancel/review transition | `src/core/tasks/workflow.ts` | task file, handoff baseline, reservation, run log | common + local | handoff then reservation release | no |
| 13 | Epoch/amendment | `src/core/tasks/workflow.ts:399` | baseline/epoch, task file | common + local | append-only epoch publication | no |
| 14 | Completion | `src/core/tasks/workflow.ts:641` | completion evidence, task file, run log, reservation | common + local + evidence | completion before task file; resume/idempotent release | no |
| 15 | Claim recovery | `src/core/tasks/claim-recovery.ts` | recovery journal, reservation, task file | common + local | intent/committed transaction | no |
| 16 | Reconciliation | `src/core/tasks/reconciliation.ts` | reconciliation journal | common-dir reconciliation lock → local task lock | append-only, DAG validation | **not common** |
| 17 | Workspace handoff/prepare | `src/core/workspaces/index.ts:1478,1532,1773` | reservation, workspace record, task file | workspace + common | rebind after worktree creation | no (common) |
| 18 | Workspace adoption | `src/core/workspaces/adoption.ts:234` | marker/record | workspace + common | marker/record publication | no |
| 19 | Workspace cleanup | `src/core/workspaces/index.ts:2563,2685` | receipt, runtime cleanup, record | workspace + common | preserve → native remove → settle | holds fence |
| 20 | Worker result evidence | `src/core/work/index.ts:992` | evidence | evidence append | after run validation | **yes** |
| 21 | Worker result/issuance run log | `src/core/work/index.ts:838,1022` | run log | append mode | after evidence/issuance | **yes** |
| 22 | Dogfood evidence/run log | `src/core/tasks/dogfood.ts:335,397,431` | evidence + run log | evidence lock; run log append mode | append | **yes** |
| 23 | Work session state | `src/core/work/session.ts` | `.agentic/sessions/*` | worker-review lifecycle | session activation/result | **yes** (not common) |
| 24 | Perf trace | `src/core/perf/index.ts` | `.agentic/perf/*` | none | transient diagnostic | outside proof authority |
| 25 | Standalone preservation apply | `src/core/workspaces/index.ts:2676` | common receipt inventory | workspace mutation | durable receipt admission | serialized with cleanup, changes source coverage |
| 26 | Workspace create / intent reconciliation | `src/core/workspaces/index.ts:1205` | native registration, intent, marker, workspace record | workspace mutation; shared task on rebind | create → rebind where needed → record or rollback | serialized with cleanup, changes live coverage |
| 27 | Prepared review publish / consumption | `src/core/tasks/review.ts:388,453,680` | local review session | review budget and worker-review lifecycle where applicable | persist or clean up prepared subject | no checkout fence |
| 28 | Verify output log | `src/core/tasks/index.ts:8367` | opt-in `.agentic/verify/*` | contained path validation | diagnostic output | outside proof authority |
| 29 | Verification guardian process publication | `src/core/tasks/index.ts:8301` and guardian child | local process receipt | shared task on admission; guardian appends after launch | record identity before GO | unsettled-run check, no direct checkout fence |
| 30 | Task create / backlog promotion | `src/core/tasks/index.ts:2362,2496`, `src/core/backlog/promote.ts:279` | authoritative Task Markdown; promotion also updates card | checkout-local task mutation | exclusive task publication; promotion supports recovery of card update | dirty-worktree check, no checkout admission |
| 31 | Task archive apply | `src/core/tasks/index.ts:1683` | moves terminal Task Markdown into archive | checkout-local task mutation | validates current archive plan before moves; rolls back failures | dirty-worktree check, no checkout admission |
| 32 | Agent log migration apply | `src/core/agents/index.ts:576` | appends migrated legacy events to run shards | append mode after duplicate check | per-event copied identity | no checkout fence |

## Classification

- **Same-task coordination or unsettled-run check:** 3–5, 11–15, 17–19 (common lock).
- **Outside direct checkout admission:** 1, 2 (indirect), 6–10, 16, 20–23,
  27, 29–32. The native cleanliness check may still refuse task-file changes.
- **Workspace lock only or conditional shared task coverage:** 25–26.
- **Transient/non-authority:** 24, 28.
- **External writers** (direct file writes, arbitrary Git, editors, scripts) are
  outside any APK fence. They are not covered by the supported-writer guarantee.

## Observed lock domains

The workspace mutation lock is shared repository-wide at
`<git-common>/apk-workspace-locks/workspace.lock`. Its task ID argument is
diagnostic. The existing order is workspace mutation → shared per-task
coordination → checkout-local mutation or append. Branch reservations and
ownership use Git-common state, with a checkout fallback outside Git.
Other domains include evidence, verification-runs, baseline, reconciliation,
candidate, review budget, worker-review lifecycle and per-kind recovery.
Run-log shards use append mode without a separate append lock in
`writeRunEvent`. Review and candidate serialization alone cannot fence a
checkout. New lock
ordering must account for workspace creation, rebind, and standalone
preservation. See the [Research A inventory](../v066-internal/stores-writers-locks.md)
and the [proposed consistency model](concurrency-model.md).

## Reproduction

`python3 prototypes/cleanup-regressions.py race` pauses a supported cleanup after the real
preservation receipt is published, runs supported `apk agent register`, resumes
removal, and checks the receipt. Result: 10 acknowledged registrations, workspace
removed, 0 IDs in the receipt (`measurements/f02-writer-race.json`).

This is sufficient to reject the claim that the existing per-task lock fences
all supported writers. The fix must cover the whole checkout resource, not only
the task being removed.
