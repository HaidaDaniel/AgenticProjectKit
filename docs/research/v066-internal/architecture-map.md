# Internal architecture map

Source inventory at `ff8e161a70257168254bae4ab5ec19fa97e75734` plus the
bookkeeping checkpoint `11ea3b7`. This map is factual inventory; it is not a
refactoring decision.

## Runtime entrypoints

- `src/cli/index.ts` — process entry, argument dispatch.
- `src/cli/command-registry.ts` — command registration.
- `src/cli/commands/*.ts` — command adapters (`task.ts` alone is 1,591 lines).
- `src/core/tasks/index.ts` — the main task-domain facade and implementation
  barrel (9,001 lines, 125 exports, 141 local functions).
- `src/core/tasks/workflow.ts` — claim/release/block/review/done/cancel and
  epoch transitions.
- `src/core/tasks/gate.ts` — live and historical completion gate.
- `src/core/workspaces/index.ts` — workspace record, creation, adoption,
  cleanup, preservation and safety assessment (2,820 lines, 63 exports).
- `src/core/agents/index.ts` — agent registry and run log.
- `src/core/repository/lifecycle-sources.ts` — cross-worktree/preserved source
  discovery and merged reads.
- `src/core/repository/lifecycle-preservation.ts` — content-addressed
  preservation receipt publication/validation.
- `src/core/config/*` — config schema, defaults, paths and compatibility.
- `src/core/perf/index.ts` — local instrumentation and trace/report.
- `src/core/status`, `src/core/work`, `src/core/quality`, `src/core/audit`,
  `src/core/docs`, `src/core/proposals`, `src/core/backlog` — projections and
  supporting workflows.

## Effective layering

The intended direction is:

```
CLI commands
  -> task / workspace / agent / config / repository domain APIs
    -> filesystem, Git, process and JSONL primitives
```

The actual import graph is not acyclic. Relative imports (including 14 dynamic
imports) produce 397 unique `(from,to)` pairs: 361 value + 40 type-only, with 4
pairs carrying both. The value-only graph has a 26-file cycle plus the 2-file
preservation/source cycle:

1. `lifecycle-preservation.ts` <-> `lifecycle-sources.ts` (2 files).
2. A 34-file combined lifecycle/config/task/workspace cluster (26-file value-only runtime cycle) containing
   `tasks/index.ts`, `gate.ts`, `workflow.ts`, `review.ts`, `claim-recovery.ts`,
   `workspaces/index.ts`, `agents/index.ts`, config modules, `work/session.ts`
   and others.

The 34-file combined cluster is driven substantially by barrel imports:

- `src/core/tasks/index.ts` is imported by 37 static source files (28 value importers) and re-exports
  `workflow`, task types and helpers.
- `src/core/config/index.ts` is imported by 33 files.
- `src/core/config/paths.ts` is imported by 29 files.
- `config/compatibility.ts` imports `tasks/index.ts`; `tasks/index.ts` imports
  config modules; `agents/index.ts` imports both task diagnostics and the task
  facade; `workspaces/index.ts` imports task/evidence/agent readers.

This is a real dependency-direction problem, not only a line-count concern: the
domain facade participates in cycles across configuration, agents, work
sessions and workspaces.

Raw graph: `measurements/source-inventory.json`.

## Core domain responsibilities

| Area | Primary modules | Responsibility |
| --- | --- | --- |
| Task contract | `tasks/index.ts` | Markdown parse/render/validate, state/dependency metadata, task file I/O, archive planning |
| Ownership | `workflow.ts`, `claim-recovery.ts`, `workspaces/reservations.ts` | claim, release, block, cancel, owner transfer, shared reservation |
| Baseline/epoch | `tasks/index.ts`, `workflow.ts` | claim/epoch baselines, contract hashes, dirty fingerprints, lineage/carry validation |
| Attribution/scope | `tasks/index.ts`, `gate.ts` | Git candidate resolution, DAG attribution, scope verification, exclusions |
| Verification | `tasks/index.ts`, `verification-runs.ts`, `verification-processes.ts` | check execution, process guardian, run journal, evidence records |
| Evidence | `tasks/evidence.ts` | append-only journal, candidate binding, freshness, merged reads |
| Review/decisions | `tasks/review.ts`, `workflow.ts` | review sessions, review evidence, operator decisions, frontier budget |
| Completion | `gate.ts`, `workflow.ts` | live/historical gate, completion record/snapshot, done transition |
| Recovery | `claim-recovery.ts`, `lock.ts`, `verification-runs.ts`, `workflow.ts` | claim recovery, lock recovery, interrupted-run settlement, done resume |
| Workspace | `workspaces/index.ts`, `reservations.ts`, `adoption.ts` | create/prepare/adopt/handoff/cleanup/preserve native worktrees |
| Lifecycle sources | `repository/lifecycle-sources.ts`, `lifecycle-preservation.ts` | cross-checkout/preserved discovery, merged reads, receipts |
| Agent registry | `agents/index.ts` | registrations, run log, developer identity |
| Projections | `status`, `provenance`, `attention`, `workers` | read-only summaries over lifecycle state |

## Source-to-dist architecture

- TypeScript source is compiled by `tsc -p tsconfig.build.json` into `dist/`.
- `dist/` is committed and CI verifies it is current.
- Tests compile to a temporary directory in `scripts/test-source.mjs` and run
  against compiled JS with source maps.
- CLI bins (`apk`, `apkit`, `agentic-project-kit`) all point at
  `dist/cli/index.js`.
- Package runtime dependency is small (`handlebars`); the practical runtime
  dependency is Node plus a Git binary.

## Extension points

There is no formal plugin interface. Practical extension points are:

- task templates and generated docs (`src/core/templates`, `src/core/init`);
- command registry/adapters;
- lifecycle source readers (worktree/preserved);
- workspace adoption and reservation records;
- proposal/backlog/document workflows;
- agent prompt generation (`renderAgentSetupPrompt`, `apk prompt`).

These are source-level seams, not a versioned extension contract. A refactor
must preserve CLI behavior and file formats rather than inventing a plugin
system.

## Shared mutable state and caches

- `PROCESS_START` and lock identities are process-level constants.
- `diagnosticSnapshot` memoizes reads within one invocation and asserts input
  stability; it is command-local.
- `src/core/perf/index.ts` has process/session trace state and writes runtime
  traces.
- No global cross-command lifecycle cache exists. This is a strength: a stale
  verdict cannot leak between commands today.
- Lifecycle source discovery and evidence/baseline parsing are repeated within
  one command (12 discovery call sites plus repeated evidence/baseline reader
  calls in non-test source), which is the main command-local duplication.

## Architectural boundaries at risk

1. **Facade/barrel boundary**: `tasks/index.ts` is both a public facade and the
   implementation home for parser, baselines, Git attribution and verification.
2. **Config ↔ task domain**: config compatibility imports the task facade while
   the task facade imports config.
3. **Agents ↔ tasks/workspaces**: run-log and agent readers participate in the
   same cycle as lifecycle readers.
4. **Workspace ↔ task**: workspace safety imports evidence, reconciliation,
   recovery and verification readers directly rather than through one lifecycle
   snapshot.
5. **Repository ↔ domain**: lifecycle-source discovery imports preservation,
   while preservation imports source constants; the direction is currently
   circular.

These are concrete seams for Research D; no split is prescribed here.
