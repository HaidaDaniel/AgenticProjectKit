# Owner acceptance of Research B (0372)

**Reviewed source:** Dots research branch `research/v066-external-harness-0372`
at `049c7200eddc450f0e26500022b9cbad3948e514`, based on
`11ea3b70a5702a0fc8dfd729919a10b5363d5af1`.
**Integration basis:** 0372 is claimed in the working tree at `049c720`; the
claim itself is uncommitted lifecycle bookkeeping, not a Git commit.
**Scope:** 14 Dots documents under `docs/research/v066-harness/` plus this owner
acceptance note. No production code or other task contract was changed.

## Verdict

**Owner acceptance: ACCEPTED with bounded source-verification limitations and
small corrections.** The research is substantive, source-linked, appropriately
skeptical about transferring external results to APK, and consistent with
Research A. The independent review required by the task is recorded separately
through the APK review workflow; this note is not a substitute for it.

Corrections made during acceptance:

- removed an OpenCode release-note claim not present in the cited v2.5.1 body;
- narrowed the Temporal Stripe example to an official featured/community
  example;
- clarified that the repository docs-consistency checker does not scan
  `docs/research/**`; all 43 local links were checked directly;
- labelled this document as owner acceptance, not independent review;
- narrowed event-sourcing coverage and added D03 to the Research A handoff.

## Source checks performed

Confirmed on the release pages at the research date:

- OpenAI Codex `rust-v0.177.3`, commit `58a34cd`, released 2026-12-11.
- OpenCode `v2.5.1`, commit `d98c6c1`, released 2026-12-09.
- Temporal `v1.32.3`, commit `c8674d7`, released 2026-12-07.
- SQLite 3.55.0, released 2026-12-07.
- restic `v0.20.0`, commit `9c88ff7`, released 2026-11-19.
- TUF specification `v1.0.37`, commit `d4cb705`, released 2026-10-08.

The source register correctly distinguishes source/spec (`S`), author
measurement (`P`), official operational documentation (`O`) and unknown/
unproven (`U`), and does not convert them into a single score. Licenses are
described for the linked source/spec, not for hosted services.

The 43 relative Markdown links in the harness directory were checked directly;
`scripts/check-docs-consistency.mjs` only covers its configured documentation
files, not research directories.

## Completeness against 0372

The 14 documents cover every required research direction:

- agent harness architecture;
- durable execution and publish/settle boundaries;
- multi-agent coordination and checkout-scoped admission;
- task lifecycle and historical storage;
- Git worktree coordination;
- transactional journals and provenance (event sourcing is covered indirectly
  through Temporal event history and Restate invocation journals; schema
  evolution, projection rebuild, log compaction and idempotent consumers are
  not independently analysed and are handed to Research C);
- evidence, independent verification and review;
- crash recovery;
- resource coordination;
- context engineering and agent memory;
- testing/evaluation;
- developer experience;
- applicability matrix, rejected approaches and Research D handoff.

The strongest evidence is the combination of specification/source mechanics
with APK's own F01/F05/F07 measurements. The weakest transfer is author-reported
external benchmark effects, which the report labels as such.

## Agreement with Research A

Both reports agree on:

- F01, F02, F03 and F06 are the mandatory architecture agenda before release,
  with an explicit residual-risk decision if not fixed.
- F07 is a measured command-local discovery/parsing problem; command-local
  reuse and batching are higher benefit-to-risk than a storage rewrite.
- F01/F04/F07 are coupled; raising the source cap is not a solution.
- F02 is checkout-wide, not merely a claims lock; no global lock across user
  work.
- F03 requires source-local validation plus global conflict/authority checks.
- F05 is a portability/operational-boundary decision, not a reason to weaken
  repository binding.
- Preservation bytes and provenance must not be replaced by an index or cache.
- APK should remain a local-first CLI and policy/evidence layer, not a new agent
  runtime or hosted service.
- Independent review is a counterexample search, not a vote count; required
  verification must never become PASS when not executed.

## Useful alternatives B adds

- Separate **active checkout** and **archived source** budgets, with one
  addressable completeness generation.
- Checkout-scoped admission with a token/generation compared at publication.
- A staged publish/settle state machine that distinguishes process kill from
  power-loss claims.
- An explicit mixed-era reader/writer boundary and residual-risk acceptance.
- A rebuildable index/catalog separate from immutable proof bytes.
- A references-first context experiment and role-specific handoff cards, with
  measured thresholds and no policy compression.

## Tensions / open decisions (not contradictions)

- B suggests an addressable archive/index candidate before v0.6.6; A says the
  storage direction belongs to Research C. These are compatible: B identifies
  the proof obligation, C selects the mechanism.
- B suggests an optional OpenCode adapter later; A's agent-experience work
  focuses first on context/CLI cost. Both defer adapter integration until a
  measured handoff benefit exists.
- B treats F05 as a possible release-scope boundary; A treats it as a
  portability limitation. Research D must decide whether v0.6.6 documents or
  fixes it.
- B's source register includes rolling docs and author benchmarks; A's
  performance numbers are local. Neither is a production benchmark.

## Handoff questions for 0373

1. What immutable identity and completeness proof span live checkouts and
   preserved receipts without requiring a full payload read?
2. What is the checkout-scoped admission primitive, its lock order, and its
   behavior for non-task and post-terminal writers?
3. Where is the publication linearization point relative to native removal, and
   what is recoverable before/after that point?
4. What survives process kill at each file/process/metadata cut, and which
   claims are deliberately not made for power loss/FS failure?
5. What stable repository identity supports move/restore/export without
   accepting foreign or forked histories?
6. What can technically refuse old mutators, and what must remain an explicit
   operator boundary?
7. Which command-local read reuse reduces F07 without stale authority?
8. What matched fixture (0/8/31/32/33/100+) and metrics (p50/p95, RSS, Git,
   parse, bytes, storage, backup) decide between JSONL/index/segments/hybrid/
   SQLite?

## Handoff questions for 0374

1. Classify F01–F07 as fix-before-release, one architecture task, separate
   corrective, defer, or invalid after C.
2. Decide whether F05 and the mixed-era boundary are v0.6.6 scope or documented
   residual risk.
3. Select the storage/provenance direction only from C's matched comparison.
4. Define the supported writer set and external-writer boundary.
5. Turn confirmed release blockers into formal prerequisites of 0361 through
   the supported amendment workflow.
6. Keep Research A's D01, D02, D03, D04 and D11–D19 as refactoring candidates,
   not automatic release blockers.

## Residual limitations

- External benchmarks and downstream performance were not re-run; the report's
  transfer claims remain hypotheses for APK.
- Some source links are rolling `main`/docs pages; their content may change
  after the 2026-12-12 cut.
- The report does not prove F02/F03 loss in production; it proves mechanism
  gaps by source inspection.
- The report does not authorize implementation, migration, cleanup or release.
- No hosted CI or downstream repository was used for this acceptance.
