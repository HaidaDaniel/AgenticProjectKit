# Module responsibility inventory

Line/export counts are inventory context only; the judgment below is based on
actual responsibilities and coupling.

## `src/core/tasks/index.ts` — 9,001 lines, 125 exports, 141 local functions

Actual responsibilities:

- task Markdown parser/renderer and contract validation;
- task file I/O, listing and archive planning;
- claim/epoch baseline capture, dirty fingerprints and lineage;
- Git candidate resolution, DAG attribution and scope verification;
- verification profile/check execution, evidence append and run command;
- provenance/next-task/status helpers and many exported types;
- historical completion helpers and journal read helpers.

Cohesive duties: task contract parsing/rendering, task file I/O, baseline
capture, Git attribution, verification runner. These are individually cohesive
but not one responsibility.

Independent duties: archive planning, next-task selection, provenance
projection and diagnostics could live outside the task domain facade.

Shared dependencies: `config/*`, `agents`, `evidence`, `gate`, `workflow`,
`reconciliation`, `workspaces`, `perf`.

Duplicated mechanisms: evidence/baseline reads, candidate/scope resolution,
state/owner checks, Git path queries.

Decomposition seams:

- contract parser/renderer/validator;
- baseline/epoch store and lineage;
- Git attribution/candidate/scope;
- verification runner (process/guardian/run journal);
- projections (provenance/next/status);
- archive planning.

Cost/risk: high because it is imported by 37 static files (28 value importers) and participates in the
34-file combined cycle (26-file value cycle). Extract pure functions first; keep a compatibility facade.

## `src/core/tasks/gate.ts` — 1,429 lines, 14 exports

Responsibilities: live completion gate, historical done gate, candidate
capture, evidence/review/policy assessment, frontier usage, rendering.

Cohesive: gate evaluation. Independent: rendering and frontier usage can be
separate.

Duplication: evidence/baseline reads overlap with `tasks/index.ts`,
`provenance.ts`, `claim-recovery.ts`; candidate/freshness logic overlaps with
verify and provenance.

Seam: a gate evaluator that consumes an immutable lifecycle snapshot instead of
rediscovering journals.

## `src/core/tasks/workflow.ts` — 874 lines, 10 exports

Responsibilities: claim, epoch, release, block, review transition, done,
cancel, stale-lock creation.

Cohesive: transitions. It is the best existing home for a visible transition
pipeline.

Duplication: owner/state/reservation checks repeated with `claim-recovery`,
`workspaces`, `reservations`; done-time snapshot/candidate reuse logic overlaps
with gate.

Seam: a shared transition guard/result type; keep each transition's trust
checks explicit.

## `src/core/tasks/task.test.ts` — 19,841 lines, 542 tests

Responsibilities: almost every task, lifecycle, verification, gate, review,
recovery, workspace and preservation behavior.

Cohesive: none at this size. It is a suite of many domains in one file.

Duplication: 487 `withTempDirectory` occurrences, 15 setup helpers, repeated
real Git fixtures and agent/task scaffolding.

Seams: split by domain (contract, ownership, verification, gate/history,
workspaces, preservation, recovery); extract reusable fixture builders and a
crash/process harness.

Cost/risk: high feedback cost, c8/Node 24 OOM, hard to isolate failures.

## `src/core/workspaces/index.ts` — 2,820 lines, 63 exports

Responsibilities: workspace records/intents/markers, canonical Git context,
creation/prepare/adoption, safety/cleanup assessment, preservation, native
removal, branch reservations, statuses/inventory.

Cohesive duties: canonical workspace context, safety assessment, lifecycle
mutation. Independent: Git porcelain parsing, marker/record serialization,
renderers.

Duplication: workspace safety and cleanup assessment share Git/content checks;
preservation validation overlaps with lifecycle readers; Git queries repeat per
record (F07).

Seams: context/resolver, safety classifier, creation/prepare, adoption,
cleanup/removal, preservation. Keep one public workspace facade.

## `src/core/repository/lifecycle-sources.ts` — 750 lines, 20 exports

Responsibilities: lifecycle Git environment/args, checkout/root proof,
worktree registration discovery, preserved-source admission, merged JSONL and
directory reads, inventory assertions.

Cohesive: source discovery/read. It mixes Git authority checks, filesystem
safety, parsing/merge and preserved-source policy.

Duplication: discovery called from 12 sites; readers re-read the same journals.

Seam: `LifecycleSnapshot` provider with explicit source inventory, then pure
merge/validate functions. This is a strong candidate for Research C/D.

## `src/core/repository/lifecycle-preservation.ts` — 413 lines, 12 exports

Responsibilities: exact-byte capture, archive serialization, content-addressed
publication, receipt enumeration/validation, repository identity binding.

Cohesive. It is a relatively clean seam already. Do not merge it into the task
domain. Its dependency on `lifecycle-sources` constants creates the 2-file cycle;
moving shared constants/types to a small module would break it without changing
behavior.

## `src/core/agents/index.ts` — 679 lines, 29 exports

Responsibilities: agent shards/legacy log, registration, run log, authoritative
run-log read, developer normalization, rendering.

Cohesive: agent registry/run log. It is also a lifecycle source consumer and a
writer used by every workflow.

Duplication: run-log append occurs at many transition sites; no common
transition event emitter. It imports task diagnostics and the task facade,
contributing to the 34-file combined cycle (26-file value cycle).

Seam: split registration storage from run-log event emission; expose a narrow
event writer.

## `src/cli/commands/task.ts` — 1,591 lines, 29 local functions

Responsibilities: CLI parsing/help for task subcommands, calls into core,
rendering.

Cohesive: task CLI surface, but it duplicates option parsing/validation and
help text patterns with other command files. It is an adapter, not a domain
module; its size reflects command surface, not necessarily bad design.

Seam: shared CLI option/help primitives; keep command-specific semantics.

## `src/core/tasks/review.ts` — 996 lines, 30 exports

Responsibilities: review preparation/session storage, record review, decisions,
review assessment, budget/frontier, rendering.

Cohesive: review domain. It mixes persistence, policy and projection.

Seam: review store/session vs review policy/assessment; evidence append remains
a shared primitive.

## `src/core/tasks/claim-recovery.ts` — 1,227 lines, 18 exports

Responsibilities: claim inspection/recovery, terminal reservation recovery,
duplicate-completion classification, recovery journal, run-log reads.

Cohesive: recovery. It overlaps with workflow transitions and evidence/gate
reads.

Seam: a recovery coordinator with explicit recovery kinds; keep each repair's
authorization checks.
