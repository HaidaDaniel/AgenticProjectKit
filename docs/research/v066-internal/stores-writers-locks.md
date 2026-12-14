# Lifecycle store, writer and lock inventory

## Authoritative stores

| Store | Owner/authority | Canonical identity | Read paths | Write paths | Validation | Synchronization | Recovery | Retention | Dependencies |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Task Markdown `.tasks/*.md` | Git + task domain | task id/path | `loadTaskFile`, `listTaskFiles`, gate/workflow/CLI | `writeTaskFile`, transitions | contract parser, required sections, allowed/forbidden paths | task mutation lock + common task lock for transitions | task-file write failure recovery, done resume | Git history | baselines, evidence, gates |
| Evidence `.agentic/evidence.jsonl` | task domain | evidence id + candidate subject | `readTaskEvidence`, gate, provenance, recovery, preservation | `appendTaskEvidence` | whole-file JSONL parse, candidate/freshness, gate eligibility | `.agentic/evidence.append.lock` | append-only; malformed fails closed | append-only, no compaction | agents, task contract, baselines |
| Baselines `.agentic/task-baselines.jsonl` | task domain | baselineId + independent chain | local and merged readers, gate, scope, provenance | claim/epoch/handoff capture | per-source chain validation, predecessor/lineage | task mutation + baseline journal lock | epoch/reclaim/recovery | append-only | task file, Git, evidence |
| Recoveries `.agentic/task-recoveries.jsonl` | recovery domain | recovery transaction/id | `readTaskRecoveries`, gate duplicate classification | `claim-recovery` | recovery schema, actor/reason, committed/intent | common task lock | intent/committed recovery | append-only | reservations, evidence |
| Reconciliations `.agentic/task-reconciliations.jsonl` | reconciliation domain | reconciliation id | `readTaskReconciliations`, gate | `applyHistoricalReconciliation` | operator assertion, DAG range, path contract | reconciliation lock | append-only idempotent | append-only | Git, task contract |
| Verification runs `.agentic/verification-runs.jsonl` | verification domain | runId + process identity | verify settlement, status/provenance | `appendVerificationRunRecord` | structural whole-journal validation, terminal fence | `verification-runs.append.lock` | settlement as interrupted | append-only | guardian receipts, evidence |
| Guardian receipts `.agentic/runs/verification-processes/*.jsonl` | verification domain | runId + hash path | `inspectVerificationGuardians`, preservation | guardian admission | canonical header, PID ticks/boot/namespace, single-link | file append under guardian | unresolved on uncertainty | local runtime; preserved | verification runs |
| Agent shards `.agentic/agents/*.json` | agent domain | agent id | `listAgents`, `requireAgent` | `registerAgent` | shard conflict, canonical fields | write-once/exclusive | migration/legacy read | append-only-ish | run log, ownership |
| Run log `.agentic/runs/*.jsonl` and legacy `.agentic/runs.jsonl` | agent domain | event identity | `readRunLog`, `readAuthoritativeRunLog`, provenance | `appendRunLog` | canonical event shape | local append lock only | read as history | append-only | agents, task transitions |
| Review sessions `.agentic/reviews/<task>/*.json` | review domain | reviewRunId | `readPreparedReview`, review record | `writePreparedReview` | review protocol/subject | review budget lock + local write | prepared review cleanup | transient | evidence, candidate |
| Work sessions `.agentic/sessions/*` | work domain | run/resource id | worker/run assessments | work session writer | protocol/identity | worker review lifecycle lock | session recovery | transient | tasks, agents |
| Workspace records `.agentic/workspaces/*.json` | workspace domain | workspaceId/worktreeId | workspace list/status/cleanup | create/prepare/adopt/cleanup | record/marker/registration proof | workspace mutation + common task lock | intent reconciliation, stale metadata | until cleanup | Git, reservations |
| Workspace reservations `<git-common>/apk-reservations/*.json` | ownership domain | taskId/branch | claim/workspace/cleanup | claim/release/rebind/force recovery | owner/checkout/common binding | common task lock | operator recovery | until terminal | workspace records |
| Preservation receipts `<git-common>/apk-lifecycle-preservation/*.json` | lifecycle source domain | content digest | discovery, gate, provenance | cleanup/preserve | protocol, source binding, per-file digest/size, owner/mode | workspace/common lock around publication | byte re-read; fail closed | append-only, bounded 32 | all preserved journals |
| Verify output logs `.agentic/verify/*` | operator opt-in | path | operator/readers | explicit `--output-log` | bounded/mode 0600 | none | operator | transient | verification |
| Perf traces `.agentic/perf/*` | perf domain | session/invocation | perf report | perf instrumentation | schema/bounds | none | discard/rotate | transient | none |
| Human decisions | evidence store | decision evidence id | review/gate/provenance | `task decision` | actor/trust/result | evidence append lock | append-only | append-only | review, gate |

Transient stores are not completion evidence and must not be promoted to
authority merely because they contain lifecycle-looking data.

Transient lock artifacts include `.tasks/.apk.lock`, `.agentic/evidence.append.lock`,
`.agentic/verification-runs.append.lock`, `.agentic/task-locks/*`, review budget
locks and shared `<git-common>/apk-task-locks/*`. They are coordination state,
not evidence. A preserved receipt must never be interpreted as signal or
cleanup authority.

## Writers and current synchronization

| Writer | Entry point | Current lock(s) | Fenced with cleanup? |
| --- | --- | --- | --- |
| Claim/epoch/release/block/cancel | `workflow.ts` | common task + task/baseline | yes |
| Completion evidence + task file + done log | `workflow.ts` | common task + task + evidence append | yes for the completion portion |
| Verification admission/terminal | `tasks/index.ts` | common task + verification-runs append | yes |
| Per-check evidence | `tasks/index.ts` | evidence append only | not directly; run remains unsettled until terminal |
| Verify run-log event | `tasks/index.ts` after terminal | none beyond append lock | **no** (F02) |
| External `--record` evidence/run log | `tasks/index.ts` | evidence append only | **no** (F02) |
| Review evidence/run log | `review.ts` | evidence append/local | **no** (F02) |
| Human decision evidence | `workflow.ts`/review | evidence append | **no** (F02) |
| Agent registration/run log | `agents/index.ts` | none/local append | **no** (F02) |
| Worker-result evidence/run log | `work/index.ts:992,1022` | evidence append/local | **no** (F02) |
| Worker package issuance log | `work/index.ts:838` | local append | **no** (F02) |
| Dogfood evidence/run log | `tasks/dogfood.ts:397,335,431` | evidence append/local | **no** (F02) |
| Reconciliation | `reconciliation.ts` | reconciliation lock | not the common task lock (F02) |
| Claim recovery | `claim-recovery.ts` | common task | yes |
| Workspace handoff/prepare | `workspaces/index.ts:1478,1532,1773` | workspace + common task | yes |
| Workspace adoption | `workspaces/adoption.ts:234` | workspace + common task | yes |
| Workspace creation/cleanup | `workspaces/index.ts` | workspace + common task | yes for cleanup |
| Preservation | `workspaces/index.ts` | workspace + common task in cleanup | preview/manual apply workspace lock only |
| Perf trace | `perf/index.ts` | none | transient, not authority |

The distinction matters: "fenced with cleanup" above means the supported path
takes the same shared task lock while cleanup holds it. It does not claim
OS-level containment against external processes. Worker-result, dogfood and
registration writers are supported APK paths, not test-only fixtures.

## Lock domains and order

Observed locks:

- workspace mutation lock (`workspace-mutation`);
- shared per-task coordination lock (`task-coordination`) in the Git common
  directory, fallback `.agentic/task-locks`;
- checkout-local task mutation lock (`task-mutation`);
- evidence append lock;
- verification-runs append lock;
- baseline journal lock;
- review budget lock;
- worker-review lifecycle lock;
- reconciliation lock;
- recovery locks (`<kind>-recovery`);
- candidate lock (`task-candidate`).

Documented/observed order in the lifecycle paths: **workspace mutation lock ->
shared task lock -> checkout-local task/evidence/run append lock**. Claim takes
the shared lock then reservation then local task lock. Recovery holds the local
lock while releasing/rebinding the reservation under the shared lock. The
common lock must not be acquired while holding a checkout-local lock.

Open risks:

- F02 writers do not all take the common lock.
- A checkout-scoped admission fence would need a new lock domain or a shared
  read-side mechanism; adding it without a lock-order table risks deadlock.
- Cleanup removes the whole checkout, not one task's metadata, so a per-task
  lock alone is insufficient for other-task writers in the same checkout.

## Atomic operations and recovery boundaries

- Append-only JSONL writes are protected by append locks; malformed journals
  fail closed rather than truncating.
- Completion is published before the task file becomes `done`; recovery reuses
  the persisted completion.
- Verification publishes `started` before checks and `terminal` after evidence;
  a killed run is settled as interrupted only after liveness/identity proof.
- Guardian admission publishes a receipt header and process identity before
  releasing GO; a pre-GO death launches nothing.
- Preservation uses exclusive staging, hard-link publication, exact byte
  read-back and content addressing.
- Workspace cleanup preserves before native removal; it never force-deletes
  non-lifecycle content.

## Cache and provenance inventory

- Command-local diagnostic snapshot: memoizes reads and detects input changes.
- No global lifecycle cache.
- Content-addressed preservation receipts provide stable byte provenance.
- Git DAG/tree replay is the provenance mechanism for historical completion.
- Agent/review/decision records carry explicit identities; completion snapshots
  pin policy inputs at done time.

Any future index/cache must preserve these identities and must not answer a
destructive operation from stale authority.
