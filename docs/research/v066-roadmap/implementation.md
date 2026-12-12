# Implementation roadmap

The table uses task labels. After acceptance, allocate real APK IDs and bind
their verification plans and release dependencies. The first three rows are the
bounded sprint. The existing 0361 performs integrated qualification. Later
rows can be planned when their triggers are met.

## Dependency graph

```mermaid
flowchart LR
    R["Accepted 0374 package"] --> Foundation
    F08["0375 completed"] --> Foundation
    Foundation --> Authority
    Authority --> Publication
    Publication --> Q["0361 integrated qualification"]
    F08 --> Q
    Q -. after release .-> Performance
    Q -. after release .-> Decomposition
    Q -. after release .-> DX["Testing and DX"]
    Performance -. profile evidence .-> Decomposition
```

Do not assign parallel mutable work to a shared checkout. Foundation gates
both implementation changes. Authority can land behind the existing reader
interface. Cleanup remains subject to existing holds until Publication is
qualified. Minimum Git/snapshot reuse is included in Authority, and minimal
diagnostics and version preflight are included in Publication.

## Proposed contracts

### Foundation · Correctness and reusable regression oracles · mandatory

- **Goal and scope.** Extend disposable fixture helpers and focused
  integration suites. Start with checkpoint parity and short process barriers.
  Production behavior stays unchanged in this task.
- **Causes and findings.** F01–F03/F06/F08, D11 and R7. Existing tests lack the
  full matrix spanning competing worktrees, version boundaries and original
  completion evidence.
- **Dependencies.** Accepted 0374 and completed 0375.
- **Guarantees and migration.** Keep existing checks, thresholds, test
  selection and real Git/CLI behavior. Add test-only fixtures by domain.
  Record observed unsafe checkpoint cases explicitly as failing reproducers
  or known-failing outcomes; qualify final positive and refusal behavior.
- **Risks.** Uncontrolled timing can obscure a race, and copied histories can
  collapse independent chain identity.
- **Acceptance and verification.** Reusable barrier controls, raw baseline
  evidence and reproducible cases for 31/32/33 receipts, missing/ambiguous
  sources, F02 late writes, F03 pre-existing and concurrent third-source
  conflicts, a stale writer after same-path recreation and a third-source
  collision attempt during post-crash recovery, plus 0375 ordinary,
  multi-hop, invalid, interrupted/abandoned and
  legacy terminal replay. Include after-removal preserved-source proof and
  exact old-version fixture identities. Run focused tests and existing
  discovery checks. CI retains the qualified pinned toolchain and thresholds.
- **Benefit.** A repeatable oracle for subsequent patches and clear refusal
  reasons when replay cannot establish authority.

### Authority · Bounded history and command-local snapshot · mandatory

- **Goal and scope.** Introduce separate discovery budgets, bounded archive
  enumeration and metadata coverage with an authoritative streaming fallback.
  Share one validated snapshot across relevant readers. Reuse equivalent Git
  inventory facts in the same invocation. Keep persistent index evaluation
  optional inside this contract if the simple implementation misses the
  agreed envelope.
- **Causes and findings.** F01/F04/F07, D03–D05/D08/D15/D20, R1/R2/R9.
  The combined cap and repeated parse/discovery prevent complete bounded proof.
- **Dependencies.** Foundation and current 0375 semantics.
- **Guarantees and migration.** Preserve raw bytes, namespaces, local scope
  and independent chains. Shadow compare with baseline on overlapping
  complete workloads; use explicit unavailable results above the new bounds.
  Detect stale or corrupt derived state and rebuild or fall back safely.
- **Risks.** Filtering before coverage hides conflicts. Memory work can
  migrate from parse to inventory; snapshot reuse can observe stale state.
- **Acceptance and verification.** Meet the authority and duplicated-work
  targets in [the measurement plan](performance-targets.md). Prove the same
  positive and negative Gate/scope outcomes, exact identities, and workload
  availability across 31/32/33 and 100 receipts plus live worktrees. Observe
  corruption, unknown format, absence, duplicate and conflict cases. Track
  raw input versions, parse counts, RSS, Git calls and cold/warm diagnostics.
  Verify package build/dist parity for the implementation candidate.
- **Benefit.** Older valid completions remain provable as ordinary archives
  grow; lower repeated status and attention work.

### Publication · Writer fencing, durable cleanup and version boundary · mandatory

- **Goal and scope.** Introduce checkout admission and shared final generation
  validation for destructive operations. Bind an intent to native outcome
  and provide read-only inspection plus resumable settlement. Validate new
  mutator preflight and document the supported single-version operation.
- **Causes and findings.** F02/F03/F06, D06/D07/D10/D14/D19, R6, with F05
  documentation scope and F08 identity preservation.
- **Dependencies.** Foundation and Authority.
- **Guarantees and migration.** Keep all current writer semantics, source
  bytes, review/ownership and candidate validation, existing task lock
  domains, guardian threat model and native containment. Migrate supported
  writer call sites behind the shared guard before enabling removal. Capture
  non-reusable generation tokens before work, reject stale tokens at every
  publication boundary and retain unresolved-intent fences across restarts. Keep
  prior-format read support and keep intent readers during writer rollback.
- **Risks.** Inverted lock order, a late third-source writer, ambiguous Git
  result, an older binary bypass and unexpected filesystem behavior.
- **Acceptance and verification.** No lost acknowledged supported publication.
  Bound and verify unrelated-checkout progress under the guard; no lock spans
  agent or test execution. Snapshot includes all candidate conflicts and
  membership changes; unsupported or incomplete proof refuses. Exercise each
  writer family, start/append/final publication, replacement checkout reuse,
  third-source publication after interruption with pending native-effect
  proof, and resume after interruption at
  each durable boundary, rollback before native effect, recovery after native
  effect, exact older-binary paths and unknown-format refusal. Observe two
  successive recovery invocations. Preserve then remove a disposable
  completed worktree and re-prove from primary, including 0375 handoff.
- **Benefit.** Cleanup is auditable, fail-closed and recoverable under the
  supported tool boundary.

### Performance · Broader Git batching and persistent index tuning · deferred

- **Goal/scope.** Profile and remove remaining redundant ancestry/ref/blob
  subprocesses. Trial a sidecar only if the simple complete implementation
  misses measured targets. Keep unsupported topologies on verified paths.
- **Causes/findings.** F07, D04/D20, R2/R9. Depends on Authority and parity
  fixtures, plus Publication for mutation-side index performance.
- **Migration/guarantees.** Change one equivalent fact source at a time,
  hold the fallback and compare exact verdict, identifiers and diagnostics.
- **Risks, acceptance, verification.** Test detach, missing objects,
  rewritten ancestry, ambiguous refs, stale sidecar and interrupted rebuild.
  Adopt an engine only with measured proof-inclusive p50/p95, RSS, rebuild
  cost and operational portability gains. No speculative production tuning.
- **Benefit.** Lower status/attention latency and RSS on larger histories.

### Decomposition · Stable seams and dependency direction · deferred

- **Goal/scope.** Reduce reach of the value-import cycle, separate parser and
  proof logic from task orchestration, then split pure workspace decisions
  from IO. Keep facade exports and CLI entrypoints compatible.
- **Causes/findings.** D01/D02/D15/D16/D17, R3–R5. Depends on Foundation and
  stable Authority/Publication semantics. Profile results identify expensive
  shared calls before moving them.
- **Migration/guarantees.** Leaf types first, pure functions next, one writer
  seam at a time. Maintain task Markdown, provenance, guarded transitions
  and historical result equality.
- **Risks, acceptance, verification.** Compare value-import graph, exported
  API, canonical fixtures and proof parity; no advance if behavior changes
  outside the selected seam. Prove a cycle reduction without a file-count goal.
- **Benefit.** Smaller review and failure-localization surfaces.

### Testing and DX · Role context, fixtures and actionable guidance · deferred

- **Goal/scope.** Reuse fixture setup beyond Foundation, separate heavy
  domains, scope generated role context and improve read-only explanations.
  Keep F09 independently runnable as a small correction if needed sooner.
- **Causes/findings.** D11–D13/D18, R7/R8. Depends on Foundation and stable
  Publication diagnostics. F09 can be scheduled independently.
- **Migration/guarantees.** Shadow old generated views; preserve policy,
  exact subject, review/evidence/approval instructions, coverage and aliases.
  Diagnose through existing commands before introducing new surface.
- **Risks, acceptance, verification.** Run paired context and recovery
  fixtures, verify intended allowed/refused next steps and check artifacts
  for private fields. Compare test discovery, coverage and command output
  against the previous implementation.
- **Benefit.** Fewer wrong commands and shorter startup context, with clearer
  recovery guidance.

## Migration and rollback sequence

1. Record a clean input checkpoint and exact proof witnesses. Disable
   mixed mutation in the qualification environment; old binaries remain
   isolated from actual repositories.
2. Roll out Authority read-only comparison. Existing journals remain
   canonical; no backfill changes raw records. Switch a reader only after
   complete proof parity. Discard or rebuild derived artifacts on rollback.
3. Add the admission and intent phases to Publication before enabling cleanup
   under the new protocol. Crash at every boundary, recover twice, and hold
   existing receipts while comparing exact historical replay.
4. For rollback before a native effect, observe registration and path,
   preserve or reconcile the intent, then revert the reader or disable the
   mutator. After a native effect, keep the new recovery reader and receipt,
   settle or perform separately authorized restore. Downgrade can lose access
   to newly supported proof and does not reverse removal.
5. Qualify the integrated candidate through 0361. Defer optional backend,
   architecture and DX migrations until measured triggers are met.
