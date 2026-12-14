# APK internal architecture research (v0.6.6 pre-release)

**Task:** 0371. **Checkpoint:** `ff8e161a70257168254bae4ab5ec19fa97e75734`
plus research bookkeeping `11ea3b7`. **Scope:** internal architecture,
lifecycle, stores/locks, performance, agent experience and testing. **No
production code was changed.**

## Executive summary

APK is functionally strong and unusually well tested for its stage, but its
internal architecture has accumulated a large coupled lifecycle core:

1. **Structural coupling.** Relative imports (including 14 dynamic imports) form a 34-file combined cluster (26-file value-only runtime cycle) across
   tasks, config, agents, work and workspaces, plus a preservation/source cycle.
   `src/core/tasks/index.ts` is a 9,001-line facade with 125 exports and 37 static importers (28 value).
2. **Repeated lifecycle work.** A single `status` performs 267 Git subprocesses
   on this repository and 449 on Nuts Garden; status/attention take 3–7.5 s and
   peak at ~200–525 MB RSS on measured histories. A 211-task fixture with 31
   worktrees took ~11.6 s for status.
3. **Source/history scaling.** Preserved receipts are re-read and re-parsed on
   every discovery. With 31 receipts carrying 3.4 MB journals, discovery plus
   evidence parsing took ~2.4 s and ~749 MB RSS; at 32 receipts F01 starts
   failing closed, and at 33 it discards the preserved list.
4. **Writer/authority gaps.** F02 (writer fence), F03 (cross-source conflict),
   F01 (source exhaustion) and F06 (mixed-version mutation) remain potential
   release blockers. They are preservation/coordination architecture, not
   cosmetic issues.
5. **Agent cost.** A research task can require ~138k estimated tokens of
   context; task contracts average 114 lines and ~10 context files. The CLI and
   docs are correct but not optimized for limited-context agents.
6. **Test cost.** 38,958 test lines, a 19.8k-line task test, and Node 24 c8 OOM.
   Node 22 passes with strong coverage; thresholds must not be lowered.

The highest benefit-to-risk direction is **not** a rewrite: introduce a
command-local immutable lifecycle snapshot, batch Git queries, and extract
proven seams from the task/workspace modules while preserving all authority and
fail-closed behavior. Storage/retention/concurrency architecture remains
Research C's decision.

## Deliverables

- [Architecture map](architecture-map.md)
- [Lifecycle flow map](lifecycle-map.md)
- [Module responsibility inventory](module-inventory.md)
- [Store and writer inventory](stores-writers-locks.md)
- [Locking and recovery inventory](locking-recovery.md)
- [Technical debt register](technical-debt-register.md)
- [Performance report](performance.md)
- [Agent experience report](agent-experience.md)
- [Testing architecture report](testing-architecture.md)
- [Refactoring candidates](refactoring-candidates.md)
- [Dependencies and questions for Research C](research-c-dependencies.md)
- [Conclusions for Research D](research-d-conclusions.md)
- [Do not refactor list](do-not-refactor.md)
- Measurements: `measurements/*.json`
- Reproducer: `repro/import-graph.mjs`

## Method and evidence rules

- Source inspection at the checkpoint; exact paths are cited in each report.
- Import graph from TypeScript AST relative imports: 361 value edges
  (including 14 dynamic imports) + 40 type-only edges, 4 overlapping pairs =
  397 unique pairs. Value-only (26-file) and combined (34-file) SCCs are
  reported separately.
- Performance measured on Linux 6.8, Node 24.22.3, pnpm 10.28.1; canonical
  release check on pinned Node 22.22.1.
- Downstream repositories were read-only copies; no real repository, claim,
  journal or workspace was modified.
- Line/export counts are inventory, not severity proof.
- Confirmed defects, performance defects, architecture debt, design tradeoffs,
  operational limitations and hypotheses are distinguished in the debt register.
- Empty-vs-populated datasets are not used as proof of identical-operation
  slowdown; the preserved-history experiment repeats identical journal bytes.

## Top findings by evidence strength

| Finding | Evidence | Consequence |
| --- | --- | --- |
| Cyclic lifecycle core | 34-file combined SCC (26-file value cycle); 37 static importers (28 value) of `tasks/index.ts` | change risk, context cost |
| Repeated Git/lifecycle discovery | 267/449 Git subprocesses; 1→11.6 s worktree scaling | status/attention latency, host load |
| Preserved-history parsing | 8→2,372 ms; 95→749 MB RSS | F01/F07 release risk |
| F01 source cap | 31 complete / 32 incomplete / 33 discard | historical proof unavailable |
| F02 writer fence | source inventory of unsynchronized writers | lost/partial lifecycle writes |
| F03 conflict scope | scoped preservation vs global merge | post-removal Gate failure |
| Test monolith/OOM | 19.8k lines; Node 24 c8 OOM | feedback and CI fragility |
| Agent context size | 552 KB / ~138k estimated tokens for 0371 | limited-context agent failure modes |

## What not to do

See [do-not-refactor.md](do-not-refactor.md). In particular: do not raise the
source cap as a fix, do not add a global cache, do not choose SQLite or any
storage engine here, do not split files by line count, and do not weaken
review/approval/evidence guarantees.

## Next research

Research B (external approaches) and Research C (storage/concurrency/
performance) run independently. Research D consumes all three and must classify
F01–F07, propose ADRs and create the implementation roadmap. Task 0361 remains
on hold and must not be changed by direct task-file edits.
