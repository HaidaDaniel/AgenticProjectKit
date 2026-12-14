# Technical debt register

Classifications are deliberately narrow:

- **Defect** — observed incorrect or unsafe behavior.
- **Performance defect** — measured avoidable cost.
- **Architecture debt** — structural coupling/duplication with demonstrated
  change or runtime cost.
- **Design tradeoff** — intentional cost that protects a guarantee.
- **Operational limitation** — documented boundary.
- **Hypothesis** — plausible but not yet reproduced.
- **Cosmetic** — preference only; not release-relevant.

Line counts are not used as severity evidence. Where a finding spans categories, the summary lists the controlling primary category and the entry names the secondary dimension; testing debt and agent-experience debt are subdimensions of architecture debt, not separate primary categories.

## Summary

| ID | Classification | Severity | Short title | Release relevance |
| --- | --- | --- | --- | --- |
| D01 | Architecture debt | High | 34-file combined cyclic lifecycle/config/agent/workspace cluster (26-file value-only runtime cycle) | Research D |
| D02 | Architecture debt | High | `tasks/index.ts` is a facade + parser + baseline + Git + verification god module | Research D |
| D03 | Performance defect | High | Repeated lifecycle discovery and parsing within one command | Research C/D |
| D04 | Performance defect | High | 267–449 Git subprocesses per status/attention | Research C/D |
| D05 | Defect | High | F01 source budget exhaustion | Pre-release decision |
| D06 | Defect | High | F02 incomplete writer fence | Pre-release decision |
| D07 | Defect | High | F03 scoped vs global conflict validation | Pre-release decision |
| D08 | Architecture debt | Medium-high | F04 receipt accumulation without retention | Research C |
| D09 | Operational limitation | Medium | F05 path-bound repository identity | Research C |
| D10 | Operational limitation | High | F06 mixed-version mutation not enforced | Pre-release decision |
| D11 | Architecture debt (testing) | High | `task.test.ts` 19.8k lines, 487 temp fixtures, Node 24 coverage OOM | Research D |
| D12 | Architecture debt (agent experience) | Medium-high | CLI surface/help and command naming friction | Research D |
| D13 | Architecture debt (agent experience) | Medium-high | Context packs can reach ~138k estimated tokens | Research D |
| D14 | Architecture debt | Medium | Recovery mechanisms are distributed and partially overlapping | Research D |
| D15 | Architecture debt | Medium | Local vs merged baseline readers create dual semantics | Research D |
| D16 | Architecture debt | Medium | Workspace module mixes six lifecycle responsibilities | Research D |
| D17 | Design tradeoff | Medium | Ownership/candidate/state revalidation is duplicated across trust boundaries | Research D |
| D18 | Hypothesis | Medium | Diagnostic/error surfaces are inconsistent and not uniformly actionable | Research D |
| D19 | Architecture debt | Medium | No single transition/event model for lifecycle writers | Research D |
| D20 | Performance defect | Medium-high | F07 full receipt/journal parsing on every read | Research C |

## D01 — Cyclic lifecycle/config/agent/workspace cluster

- **Source:** static import graph in `measurements/source-inventory.json`;
  `src/core/tasks/index.ts`, `src/core/config/compatibility.ts`,
  `src/core/agents/index.ts`, `src/core/workspaces/index.ts`,
  `src/core/work/session.ts`.
- **Root cause:** `tasks/index.ts` is both a facade/barrel and an implementation
  module; config compatibility imports it; agents/workspaces import lifecycle
  readers and the facade.
- **Evidence:** 397 unique pairs (361 value incl. 14 dynamic + 40 type-only, 4 overlapping); a 34-file combined SCC (26-file value-only runtime SCC) plus a 2-file
  preservation/source SCC. Fan-in: `tasks/index.ts` 37 static (28 value), `config/index.ts` 33,
  `config/paths.ts` 29.
- **Impact:** changes ripple across domains; hard to reason about dependency
  direction; encourages more imports through the barrel; type-only and runtime
  coupling are mixed.
- **Invariants at risk:** deterministic lifecycle behavior, bounded change
  surface, testability.
- **Direction:** explicit module imports and a thin public facade; split config
  compatibility from task implementation. Incremental, not a rewrite.
- **Alternatives:** leave as-is (low short-term cost, continued coupling); one
  big split (high risk); facade-only extraction (recommended first).
- **Complexity/risk:** medium/high; dependency graph and public exports must be
  preserved.
- **Dependencies:** D02, D14, D15.
- **Release relevance:** architecture research; not a standalone v0.6.6 fix.

## D02 — `tasks/index.ts` god module

- **Source:** `src/core/tasks/index.ts` (9,001 lines, 125 exports, 141 local
  functions): parser, task I/O, baseline capture, Git attribution, verification
  runner, provenance/next/status helpers.
- **Evidence:** `measurements/source-inventory.json`; 37 static importers (28 value).
- **Root cause:** the task domain grew by appending cohesive subdomains to one
  facade instead of extracting modules.
- **Impact:** high review/merge cost; difficult focused testing; barrel cycles;
  agent context and navigation cost.
- **Invariants at risk:** contract parsing, candidate attribution, baseline
  semantics, verification ordering.
- **Direction:** extract contract parser/renderer, baseline store, attribution,
  verification runner and projections behind the existing facade.
- **Alternatives:** split by line count (rejected); split only parser (safe
  first step); full domain split (high risk).
- **Complexity/risk:** high; many exports and tests.
- **Dependencies:** D01, D03, D15.
- **Release relevance:** research/refactoring, not a quick fix.

## D03 — Repeated lifecycle discovery and parsing

- **Source:** 12 `listLifecycleSources` call sites plus repeated evidence/baseline
  reader calls in non-test source; `lifecycle-sources.ts:232-334,408-563`;
  `tasks/evidence.ts:721+`; `agents/index.ts:308,411,438`;
  `work/session.ts:77,367`; `reconciliation.ts:353`.
- **Evidence:** command-local source discovery is repeated across status,
  attention, gate, provenance and workspace paths; F07 measured 0→31 receipts
  rising from 8 ms to 2,372 ms for one discovery + evidence read.
- **Root cause:** readers accept optional discovery, but callers rarely share a
  command-level snapshot; each subdomain owns its own reader entrypoint.
- **Impact:** duplicated Git calls, repeated JSON parses, high RSS, slow
  status/attention/gate.
- **Invariants at risk:** bounded reads, live mutation detection, complete
  authority.
- **Direction:** a command-local immutable lifecycle snapshot (sources + parsed
  stores + validation state) passed explicitly to readers; no global cache.
- **Alternatives:** per-reader caches (stale-risk); global cache (rejected);
  index/segments (Research C).
- **Complexity/risk:** medium; must preserve mutation assertions and independent
  source-chain validation.
- **Dependencies:** D04, D20, F07.
- **Release relevance:** high benefit-to-risk candidate after F01/F02/F03 design.

## D04 — Git subprocess explosion

- **Source:** `src/core/tasks/index.ts` candidate/DAG/scope paths
  (`resolveTaskCandidateCommit:5297`, `verifyTaskFileScopeSinceBaseline:7097`),
  `workspaces/index.ts`, `lifecycle-sources.ts` discovery.
- **Evidence:** `measurements/command-bench.json`: self status/attention 267 Git
  subprocesses; Nuts Garden 449; Translator Agent 258; Release Watcher 130;
  Media Core 38. A synthetic 211-task repo with 0/8/16/31 detached worktrees
  scaled from ~1.0 s to ~11.6 s.
- **Root cause:** per-record Git queries and per-source discovery, no batched
  branch/tree/ancestry operations; repeated worktree registration reads.
- **Impact:** dominant status/attention latency; host load and CI cost.
- **Invariants at risk:** attribution correctness, bounded subprocesses,
  deterministic output.
- **Direction:** batch `for-each-ref`/`cat-file`/ancestry where semantics allow;
  reuse a command-local Git snapshot; profile per call site before changing.
- **Alternatives:** global Git cache (rejected); unverified inventory mode
  (only where removal advice is not needed).
- **Complexity/risk:** medium; ancestry/branch semantics are subtle.
- **Dependencies:** D03, D20.
- **Release relevance:** high benefit-to-risk performance candidate.

## D05 — F01 lifecycle source exhaustion

- **Source:** `lifecycle-sources.ts:11,243-255,318-334`;
  `lifecycle-preservation.ts:160,316-337`.
- **Evidence:** `docs/audits/2026-12-12-v066-corrective-findings/measurements/f01-source-exhaustion.json`:
  31 receipts complete, 32 incomplete, 33 discards preserved sources.
- **Impact:** historical Gate/status fail closed after enough removed
  workspaces; live worktrees consume the same budget.
- **Direction:** Research C; index/scoped selection/consolidation. Do not just
  raise the constant.
- **Release relevance:** potential blocker; Research D decision.

## D06 — F02 incomplete writer fence

- **Source:** `tasks/index.ts:8301-8312,8627-8642,8885-8900`;
  `review.ts:622,651,902,922`; `agents/index.ts:374`;
  `work/index.ts:838,992,1022`; `tasks/dogfood.ts:335,397,431`;
  `reconciliation.ts`; `workspaces/index.ts:1478,1532,1773,2692`;
  `workspaces/adoption.ts:234`.
- **Evidence:** source-confirmed writer inventory. The common task lock is used
  by verification admission/terminal, completion, claim/epoch/recovery,
  workspace handoff/prepare/adopt/cleanup and parts of `done`. It is not used by
  post-terminal verify run-log appends, external `--record`, review evidence and
  run log, human decisions, agent registration, worker-result evidence/run log,
  dogfood evidence/run log, or reconciliation (which uses its own lock).
- **Impact:** a supported writer can append into a checkout being removed. The
  report's earlier "only ... use the common lock" wording was incomplete.
- **Direction:** Research C writer inventory and checkout-scoped admission
  model; document external writers as out of scope.
- **Release relevance:** potential blocker.

## D07 — F03 cross-source preservation conflicts

- **Source:** `workspaces/index.ts:2586-2607`;
  `lifecycle-sources.ts:497-563`; `lifecycle-preservation.ts:349-412`.
- **Evidence:** scoped preservation reads primary+selected workspace; global
  reader later merges other worktrees and receipts.
- **Impact:** preservation can succeed, removal can occur, and later Gate can
  fail on a cross-source conflict.
- **Direction:** Research C separation of source-local integrity and global
  authority/conflict validation.
- **Release relevance:** potential blocker.

## D08 — F04 receipt accumulation

- **Source:** `lifecycle-preservation.ts:349-412,306-337`;
  `workspaces/index.ts:2670+`.
- **Evidence:** identical bytes reuse one digest; changed workspace/registration
  head creates another; no retention/supersession/consolidation.
- **Impact:** storage growth, discovery cost, earlier F01 ceiling.
- **Direction:** Research C retention/index/consolidation without deleting
  provenance.
- **Release relevance:** related to F01.

## D09 — F05 path-bound repository identity

- **Source:** `lifecycle-preservation.ts:204-208,257-259`;
  `workspaces/index.ts:1114`.
- **Evidence:** relocation probe in the corrective audit: valid receipt refused
  after rename.
- **Impact:** backup/restore/mount move loses historical proof; no export/import.
- **Direction:** stable repository identity or explicit verified relocation.
- **Release relevance:** portability decision.

## D10 — F06 mixed-version mutation

- **Source:** compatibility matrix; absence of storage-version handshake in
  `common-lock.ts`/preservation paths.
- **Evidence:** old binaries cannot take the new fence; docs are the only
  boundary.
- **Impact:** downgrade cleanup can remove evidence without preservation.
- **Direction:** Research C technical enforcement plus operator boundary.
- **Release relevance:** potential blocker.

## D11 — Test monolith and coverage memory

- **Source:** `src/core/tasks/task.test.ts` 19,841 lines / 542 tests / 487
  `withTempDirectory` mentions; `src/cli/cli.test.ts` 6,069 lines / 173 tests;
  15 setup helpers.
- **Evidence:** `measurements/test-toolchain.json`: 25 files, 1,275 tests,
  38,958 test lines; Node 24 c8 OOM at 4/6 GB; Node 22 passes at ~507 s.
- **Impact:** slow feedback, fixture duplication, hard failure isolation,
  toolchain-specific CI fragility.
- **Direction:** split by domain and extract reusable fixtures/process harness;
  do not lower coverage or delete regressions.
- **Release relevance:** maintainability/CI reliability.

## D12 — CLI surface and naming friction

- **Source:** `src/cli/commands/task.ts` 1,591 lines; root help 9,135 bytes;
  task help 2,770 bytes; `apk tasks` vs `apk task ...`; `apk task verify`
  owner optional but gate eligibility depends on owner.
- **Evidence:** command inventory/help sizes; docs repeatedly explain aliases
  and optional/required distinctions.
- **Impact:** agents choose wrong command or omit owner; more retries.
- **Direction:** shared option/help primitives, explicit aliases/deprecations,
  structured next-action diagnostics.
- **Release relevance:** agent experience.

## D13 — Context size and task-contract overhead

- **Source:** `AGENTS.md` 85 lines / 6.8 KB; `docs/task-system.md` 931 lines / 158 KB;
  `docs/decisions.md` 2,915 lines / 294 KB; 215 active task contracts (+159 archived) averaging 114 lines and
  ~9.8 context files; 0371 context = 16 files, 552,438 bytes (~138k estimated
  tokens).
- **Evidence:** `measurements/agent-context.json`.
- **Impact:** context limits, omitted invariants, expensive startup.
- **Direction:** split decisions into indexed ADR sections, task-type context
  packs, smaller contracts with explicit references, prompt budgeting.
- **Release relevance:** agent experience; do not drop required guarantees.

## D14 — Distributed recovery mechanisms

- **Source:** `claim-recovery.ts`, `lock.ts`, `verification-runs.ts`,
  `workflow.ts` done resume, `workspaces` intent reconciliation.
- **Evidence:** five recovery entrypoints with overlapping owner/state/
  reservation checks and separate journals.
- **Impact:** hard to reason about which recovery applies; diagnostics differ;
  duplicate tests.
- **Direction:** a visible recovery-state table/coordinator while preserving
  each failure domain's authorization checks.
- **Release relevance:** architecture/refactoring.

## D15 — Local vs merged baseline semantics

- **Source:** `tasks/index.ts:4249-4273` (local history),
  `readMergedTaskBaselineHistory`, gate historical path, scope path.
- **Evidence:** scope/lineage uses checkout-local baselines; historical Gate uses
  merged/preserved baselines. This is intentional for independent chains but
  creates two reader semantics and subtle "run from claiming checkout"
  diagnostics.
- **Impact:** agent confusion, duplicated tests, risk of using the wrong reader.
- **Direction:** one API with explicit `scope`/`authority` modes and a visible
  reason; do not flatten chains.
- **Release relevance:** architecture.

## D16 — Workspace module breadth

- **Source:** `workspaces/index.ts` 2,820 lines / 63 exports; functions from
  `assessWorkspaceSafety:1973` through `removeWorkspace:2685`.
- **Evidence:** six responsibilities (context, safety, creation, adoption,
  cleanup, preservation) plus Git parsing/renderers.
- **Impact:** high change cost; safety and preservation interactions are hard to
  review.
- **Direction:** split by responsibility behind a stable facade; keep one
  canonical context resolver.
- **Release relevance:** architecture.

## D17 — Ownership/candidate/state revalidation duplication

- **Source:** `workflow.ts`, `claim-recovery.ts`, `gate.ts`, `tasks/index.ts`
  verify/scope, `workspaces/reservations.ts`.
- **Evidence:** owner/state/reservation and candidate/baseline checks recur at
  transitions, verification, gate, recovery and workspace cleanup.
- **Classification:** design tradeoff, not automatically debt. Different trust
  boundaries need independent checks.
- **Direction:** shared pure guard functions/result types where semantics are
  identical; keep explicit checks where authority differs.
- **Release relevance:** do not "deduplicate" blindly.

## D18 — Diagnostic/error consistency (hypothesis)

- **Source:** compare sanitized preservation errors
  (`workspaces/index.ts` `sanitizedPreservationFailure`) with raw
  Git/parse errors in task/workspace paths.
- **Evidence:** some diagnostics include bounded line numbers and sanitized
  reasons; others surface raw messages/paths. Not yet measured across commands.
- **Impact:** agents may not get a correct recovery action; possible path leakage.
- **Direction:** a diagnostic schema with stable code, safe detail, and
  suggested next action; validate with adversarial inputs.
- **Release relevance:** agent experience/security; hypothesis requiring tests.

## D19 — No single transition/event model

- **Source:** run-log appends in `workflow.ts:293,624,808`,
  `review.ts:651,922`, `index.ts:8642,8899`, `agents/index.ts:374`.
- **Evidence:** each transition writes its own event/evidence combination; no
  shared event emitter or transition result.
- **Impact:** F02 fence gaps, inconsistent diagnostics, duplicate ordering logic.
- **Direction:** a small transition-event abstraction that still preserves
  append-only journals and independent evidence semantics.
- **Release relevance:** architecture; related to F02.

## D20 — F07 full receipt parsing on every read

- **Source:** `lifecycle-preservation.ts:210-300`;
  `lifecycle-sources.ts:408-563`.
- **Evidence:** `measurements/f07-lifecycle-scaling.json` in the corrective
  audit: 0→31 receipts = 8→2,372 ms, RSS 95→749 MB.
- **Impact:** slow status/gate; memory pressure; CI OOM risk.
- **Direction:** Research C index/scoped reader/segment; command-local reuse.
- **Release relevance:** potential blocker for large histories.

## High benefit-to-risk items

1. Command-local lifecycle snapshot to remove repeated discovery/parsing (D03,
   D20) without changing storage.
2. Batched Git attribution queries (D04) with focused fixtures.
3. Extract parser/baseline/attribution from `tasks/index.ts` behind the facade
   (D02) in small steps.
4. Test fixture library and domain split (D11).
5. Diagnostic schema/next-action improvements (D12/D18) without changing
   lifecycle semantics.

## Do not treat as mandatory pre-release debt

D01, D02, D03, D04, D11–D19 are not automatically release blockers. F01, F02,
F03, F06 remain potential blockers; F04/F05/F07 need Research C/D classification.
