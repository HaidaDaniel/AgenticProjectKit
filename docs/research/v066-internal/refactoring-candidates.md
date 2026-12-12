# Prioritized refactoring candidates

These are candidates for Research D, not implementation tasks. Each preserves
existing formats, authority and fail-closed behavior. Prefer incremental seams
over a rewrite.

## R1 — Command-local lifecycle snapshot (highest benefit-to-risk)

**Simplifies:** repeated source discovery and journal parsing within one CLI
invocation.

**Common mechanism:** one immutable `LifecycleSnapshot` containing the source
inventory, parsed evidence/baselines/recoveries/reconciliations/run log, and
validation diagnostics, passed explicitly to gate/provenance/status/workspace
readers.

**Removes:** duplicate `listLifecycleSources` calls (12 sites) and repeated
evidence/baseline reads (37 sites) where the command can share a snapshot.

**Operations:** no lifecycle command count change; fewer file reads, JSON
parses and Git subprocesses.

**Maintenance:** one snapshot contract instead of per-reader discovery.

**Guarantees:** bounded reads, live mutation detection via input versions,
independent source-chain validation, no cross-command cache, fresh reads for
destructive operations.

**Migration:** introduce snapshot internally; migrate readers one at a time;
keep current reader APIs as wrappers. Add parity tests against old readers.

**Regression fixtures:** same command with 0/8/16/31 sources; mutation between
reads must fail; preserved conflict must fail; gate/provenance equality.

**Complexity/risk:** medium; high payoff. Do not add a global cache.

## R2 — Batched Git attribution queries

**Simplifies:** candidate, branch-tip, retention and ancestry checks.

**Common mechanism:** one command-local Git snapshot (`for-each-ref`,
`cat-file --batch-check`, batched ancestry where safe).

**Removes:** per-record `rev-parse`, `cat-file`, `merge-base` subprocesses
(267–449 per status observed).

**Operations:** fewer subprocesses; same outputs.

**Guarantees:** exact candidate/ancestry semantics, fail-closed on missing or
ambiguous refs.

**Migration:** profile current call sites; replace only provably equivalent
queries; keep a fallback for unusual layouts.

**Regression fixtures:** worktree counts, unmerged candidates, missing objects,
detached HEAD, ambiguous refs.

**Complexity/risk:** medium; ancestry batching is the risky part.

## R3 — Extract task contract and baseline from `tasks/index.ts`

**Simplifies:** the 9k-line facade.

**Common mechanism:** `tasks/contract.ts` (parse/render/validate),
`tasks/baseline.ts` (capture/read/lineage), `tasks/attribution.ts`
(candidate/scope), `tasks/verification-runner.ts`.

**Removes:** mixed responsibilities and barrel coupling; smaller agent context.

**Operations:** no CLI change.

**Guarantees:** exact task Markdown round-trip, baseline identity, attribution
semantics.

**Migration:** extract pure functions first; keep re-exports from
`tasks/index.ts`; move tests by domain.

**Regression fixtures:** parser golden files, baseline lineage, candidate replay.

**Complexity/risk:** high; do it in small commits with parity tests.

## R4 — Break the combined import cycle (11-file value cycle)

**Simplifies:** dependency direction and change impact.

**Common mechanism:** explicit module imports; a thin `tasks/public.ts` facade;
move shared types/constants to leaf modules; remove config→task implementation
imports.

**Removes:** barrel-driven cycles and ambiguous ownership of types.

**Operations:** none.

**Guarantees:** public exports remain stable; type-only imports are separated.

**Migration:** add leaf type modules; update imports incrementally; keep facade
re-exports until consumers migrate.

**Regression fixtures:** typecheck/build, public API import tests, CLI smoke.

**Complexity/risk:** medium; broad mechanical change, low behavioral risk.

## R5 — Split workspace responsibilities

**Simplifies:** `workspaces/index.ts` (2.8k lines, 63 exports).

**Common mechanism:** canonical context/resolver, safety classifier,
create/prepare, adoption, cleanup/removal, preservation.

**Removes:** one module mixing Git parsing, safety, mutation and preservation.

**Operations:** no change.

**Guarantees:** one canonical resolver, same safety verdicts, same lock order.

**Migration:** extract pure helpers first; keep the facade; add list/cleanup
parity tests at each step.

**Regression fixtures:** dirty/ignored/nested/symlink/unpublished workspaces,
preservation conflict, untracked runtime cleanup.

**Complexity/risk:** medium-high; destructive path, needs strong fixtures.

## R6 — Recovery state table/coordinator

**Simplifies:** five recovery entrypoints with overlapping checks.

**Common mechanism:** explicit recovery kind + precondition/result table, with
each kind retaining its own authorization (claim, lock, verification, done,
workspace intent).

**Removes:** duplicated owner/state/reservation checks where semantics match;
inconsistent diagnostics.

**Operations:** no automatic recovery; operator/agent chooses the supported
kind.

**Guarantees:** no implicit takeover, explicit actor/reason, append-only
recovery journal, fail-closed uncertainty.

**Migration:** document current kinds; add a read-only `recovery explain` view
first; refactor internals later.

**Regression fixtures:** stale claim, orphan reservation, interrupted verify,
duplicate completion, malformed lock, partial workspace creation.

**Complexity/risk:** high; trust models differ. Do not merge authorization.

## R7 — Test fixture library and domain split

**Simplifies:** 19.8k-line `task.test.ts`, 6k-line CLI test, duplicated fixtures.

**Common mechanism:** reusable fixture builders and crash/pause harness.

**Removes:** repeated repository/task/agent/worktree setup; improves failure
isolation.

**Operations:** none.

**Guarantees:** same coverage and real-process tests.

**Migration:** extract one fixture family at a time; keep test names/behavior.

**Regression fixtures:** the existing suite is the regression fixture.

**Complexity/risk:** low-medium; high maintainability payoff.

## R8 — Agent context packs and diagnostics

**Simplifies:** startup context and recovery decisions.

**Common mechanism:** task-type context packs, ADR index, diagnostic code +
safe detail + next action, generated next-command guidance.

**Removes:** repeated full-policy reads and ambiguous recovery choices.

**Operations:** fewer exploratory commands; no reduction in required approvals.

**Guarantees:** no bypass of ownership, evidence, review or approvals.

**Migration:** start with a generated start pack and stable diagnostic codes;
keep full docs canonical.

**Regression fixtures:** prompt size/content, blocker-to-next-action mapping,
no secret/path leakage.

**Complexity/risk:** medium; requires stable diagnostic taxonomy.

## R9 — Storage/index direction (Research C only)

Do not choose here. The option space is copied from the Research C brief
(improve JSONL+receipts, indexed source-preserving journals, consolidated
immutable segments, hybrid, SQLite as one investigated option); this report does
not shortlist them. R1 is compatible with all of them; F01/F07 require C's
storage decision.

## Suggested sequence (for Research D)

1. R1 + R2 as a performance/architecture spike with parity fixtures.
2. R7 test extraction in parallel (low risk).
3. R4 cycle break, then R3/R5 seams.
4. R6 only after a recovery taxonomy is agreed.
5. R8 agent experience as a separate incremental stream.
6. R9 after Research C.
