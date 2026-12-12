# v0.6.6 research briefs A–D

These briefs are for independent read-only researchers. They deliberately do
not select a storage engine, lock mechanism or data model. Every proposed
direction must be justified by evidence and compared against the alternatives
listed in its brief.

Common inputs:

- `docs/audits/2026-12-12-v066-corrective-findings/README.md` (F01–F07)
- `docs/releases/v0.6.6-lifecycle-checkpoint.md`
- `docs/releases/v0.6.6-architecture-handoff.md`
- `docs/architecture.md`, `docs/task-system.md`, `docs/decisions.md`
- source at `ff8e161a70257168254bae4ab5ec19fa97e75734`

Boundaries: no production edits, no merge, no release, no tag, no downstream
mutation, no journal rewrite, no destructive workspace operations. Disposable
reproductions under `tmp/apk/` and read-only measurements are allowed.

## Research A — Internal architecture and technical debt audit

**Question:** Which internal structures demonstrably cause correctness,
recovery, scalability or agent-workflow cost in APK as it exists today?

Required areas:

- module boundaries and dependency direction;
- large modules with multiple responsibilities (evidence, not line count alone);
- duplicated lifecycle readers/writers and repeated metadata parsing;
- task state machine and completion/historical re-proof complexity;
- validation duplication (scope, candidate, baseline, ownership, review);
- recovery and crash-window duplication;
- Git attribution architecture, subprocess counts and ancestry queries;
- journal readers/writers and source discovery;
- locking mechanisms, lock ordering and ownership domains;
- error handling, fail-closed boundaries and diagnostic quality;
- test architecture, fixture cost and coverage gaps;
- documentation/agent-context and token overhead;
- CLI/workflow complexity and operator friction.

For each finding: source paths, evidence, reproduction/measurement, impact,
existing guarantee at risk, and whether it is a defect or a design tradeoff.
Do not propose a big-bang rewrite without a measured seam.

## Research B — External agentic harness and infrastructure research

**Question:** Which externally proven approaches apply to APK's specific
lifecycle, evidence, concurrency and agent-workflow problems?

Use current primary sources: official repositories, design docs, ADRs,
technical papers and production implementations. Cover at least:

- agent harness architecture and tool/context boundaries;
- durable execution and workflow engines;
- multi-agent orchestration and ownership;
- task lifecycle/state machines;
- Git worktree coordination;
- event sourcing and transactional journals;
- evidence/provenance systems;
- crash recovery and idempotency;
- resource coordination and admission control;
- context engineering and agent memory;
- testing/evaluation of agent workflows;
- developer experience and operator ergonomics.

For every approach record: source, maturity, exact mechanism, assumptions,
failure modes, operational cost, and applicability to APK. Reject popularity as
evidence. No integration proposal without a demonstrated APK benefit.

## Research C — Lifecycle storage, concurrency and performance

**Question:** What is the smallest correct architecture that resolves or bounds
F01–F07 while preserving historical proof?

Required alternatives to compare:

1. improve the current JSONL + content-addressed receipt model;
2. source-preserving indexed journals;
3. consolidated immutable lifecycle storage;
4. content-addressed records and segments;
5. embedded transactional storage, with SQLite investigated as one option, not
   a preselected answer;
6. hybrid storage;
7. command-local snapshots/caches;
8. checkout-scoped coordination and admission fencing;
9. migration, export/import and portability.

Compare on: correctness, crash consistency, concurrency, provenance, read/write
performance, storage growth, portability, backward compatibility, implementation
complexity, operational complexity, migration risk, agent-context consumption,
maintenance cost.

Mandatory investigations:

- F01 source exhaustion with live + preserved sources;
- F02 complete writer inventory and a checkout-scoped fence, including lock
  order and deadlock analysis;
- F03 source-local vs global conflict validation, including the three-source
  counterexample;
- F04 receipt retention/consolidation without destroying provenance;
- F05 relocation/export/import and stable repository identity;
- F06 technical enforcement boundaries for mixed-version mutators;
- F07 real commands, Git subprocess count, JSON parse count and peak RSS.

Deliver a decision matrix and a recommended direction with rejected
alternatives, migration phases and rollback.

## Research D — Architecture decisions and refactoring roadmap

**Question:** Given A/B/C and F01–F07, what should be fixed before v0.6.6, what
should be one architecture task, what is separate corrective work, and what is
deferred or invalidated?

Depends on Research A, B and C. For every proposed change:

- problem and evidence;
- related backlog card(s);
- architecture alternatives;
- selected direction and why;
- expected benefit;
- guarantees that must not regress;
- regression and migration risk;
- implementation scope and allowed seams;
- acceptance criteria;
- dependency graph;
- release relevance.

Produce ADR proposals and a recommended implementation task set. Explicitly
classify every F01–F07 finding as: fix before v0.6.6, fold into one architecture
task, separate corrective implementation, defer to next release, or invalid
after research.

Update Task 0361's dependency graph only after the operator accepts the research
conclusions. Do not publish, tag or merge.
