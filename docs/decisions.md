# Decisions

This file records architecture and product decisions that affect the implementation.

ADR status describes decision lifecycle, not implementation progress. Use task contracts and release records to establish delivery state.

## ADR index

One row corresponds to each retained ADR heading below. Status mirrors the explicit record status; only explicit supersession links populate the final column.

| ADR | Status | Topic | Superseded by |
| --- | --- | --- | --- |
| [ADR-0001](#adr-0001---repository-first-source-of-truth) | accepted | Repository-first source of truth | — |
| [ADR-0002](#adr-0002---neutral-policy-with-exporters) | accepted | Neutral policy with exporters | — |
| [ADR-0003](#adr-0003---task-driven-execution) | accepted | Task-driven execution | — |
| [ADR-0004](#adr-0004---cli-first-no-ui-in-v01) | accepted | CLI first, no UI in v0.1 | — |
| [ADR-0005](#adr-0005---handlebars-templates) | accepted | Handlebars templates | — |
| [ADR-0006](#adr-0006---caveman-as-default-style) | superseded | Caveman as default style | ADR-0062 |
| [ADR-0007](#adr-0007---minimal-cli-scaffold-dependencies) | accepted | Minimal CLI scaffold dependencies | — |
| [ADR-0008](#adr-0008---conservative-adopt-writes) | accepted | Conservative adopt writes | — |
| [ADR-0009](#adr-0009---structured-verification-with-legacy-projection) | accepted | Structured verification with legacy projection | — |
| [ADR-0010](#adr-0010---dedicated-append-only-task-evidence-store) | accepted | Dedicated append-only task evidence store | — |
| [ADR-0011](#adr-0011---profile-aware-verification-is-fail-safe) | accepted | Profile-aware verification is fail-safe | — |
| [ADR-0012](#adr-0012---claim-baseline-for-conservative-scope-attribution) | accepted | Claim baseline for conservative scope attribution | — |
| [ADR-0013](#adr-0013---deterministic-effective-task-policy) | accepted | Deterministic effective task policy | — |
| [ADR-0014](#adr-0014---independent-review-uses-separate-revision-bound-evidence) | accepted | Independent review uses separate revision-bound evidence | — |
| [ADR-0016](#adr-0016---optional-correctness-contract-stays-descriptive-and-sparse) | accepted | Optional correctness contract stays descriptive and sparse | — |
| [ADR-0017](#adr-0017---typed-templates-are-declarative-task-contracts) | accepted | Typed templates are declarative task contracts | — |
| [ADR-0018](#adr-0018---repository-contract-lint-is-a-read-only-aggregate) | accepted | Repository contract lint is a read-only aggregate | — |
| [ADR-0019](#adr-0019---budgeted-context-uses-deterministic-approximate-units) | accepted | Budgeted context uses deterministic approximate units | — |
| [ADR-0020](#adr-0020---context-suggestions-use-bounded-local-dependency-heuristics) | accepted | Context suggestions use bounded local dependency heuristics | — |
| [ADR-0021](#adr-0021---dogfooding-uses-bounded-vendor-neutral-evidence) | accepted | Dogfooding uses bounded vendor-neutral evidence | — |
| [ADR-0022](#adr-0022---provenance-is-a-bounded-read-only-join-over-existing-task-records) | accepted | Provenance is a bounded read-only join over existing task records | — |
| [ADR-0023](#adr-0023---status-is-a-concise-projection-of-gate-and-provenance-state) | accepted | Status is a concise projection of gate and provenance state | — |
| [ADR-0024](#adr-0024---worker-handoffs-use-a-vendor-neutral-package-and-result-contract) | accepted | Worker handoffs use a vendor-neutral package and result contract | — |
| [ADR-0025](#adr-0025---gate-evidence-is-bound-trusted-and-fail-closed) | accepted | Gate evidence is bound, trusted, and fail-closed | — |
| [ADR-0026](#adr-0026---issued-worker-packages-are-immutable-and-review-bound) | accepted | Issued worker packages are immutable and review-bound | — |
| [ADR-0027](#adr-0027---runtime-evidence-and-same-worktree-policy) | accepted | Runtime evidence and same-worktree policy | — |
| [ADR-0028](#adr-0028---canonical-worker-progression-and-immutable-session-publication) | accepted | Canonical worker progression and immutable session publication | — |
| [ADR-0029](#adr-0029---explicit-compatibility-migration-for-gated-workflow-adoption) | accepted | Explicit compatibility migration for gated workflow adoption | — |
| [ADR-0030](#adr-0030---repository-quality-policy-names-capabilities-not-tools) | accepted | Repository quality policy names capabilities, not tools | — |
| [ADR-0031](#adr-0031---local-mutation-locks-use-identity-not-age-for-recovery) | accepted | Local mutation locks use identity, not age, for recovery | — |
| [ADR-0032](#adr-0032---primary-agents-may-orchestrate-required-independent-review) | accepted | Primary agents may orchestrate required independent review | — |
| [ADR-0033](#adr-0033---worker-review-completion-is-one-serialized-lifecycle) | accepted | Worker review completion is one serialized lifecycle | — |
| [ADR-0034](#adr-0034---execution-profile-is-independent-and-assurance-is-resource-aware) | accepted | Execution profile is independent and assurance is resource-aware | — |
| [ADR-0035](#adr-0035---apk-local-guardrails-stay-separate-from-adopted-repository-policy) | accepted | APK-local guardrails stay separate from adopted-repository policy | — |
| [ADR-0036](#adr-0036---clean-checkout-ci-proves-repository-reproducibility-only) | accepted | Clean-checkout CI proves repository reproducibility only | — |
| [ADR-0037](#adr-0037---release-reports-are-post-gate-evidence-artifacts) | accepted | Release reports are post-gate evidence artifacts | — |
| [ADR-0038](#adr-0038---operator-recorded-manual-and-live-evidence-is-explicit-and-candidate-bound) | accepted | Operator-recorded manual and live evidence is explicit and candidate-bound | — |
| [ADR-0039](#adr-0039---apk-is-a-repository-local-semantic-control-plane-not-an-external-runtime) | accepted | APK is a repository-local semantic control plane, not an external runtime | — |
| [ADR-0040](#adr-0040---canonical-agentsmd-export-with-thin-harness-adapters) | accepted | Canonical AGENTS.md export with thin harness adapters | — |
| [ADR-0041](#adr-0041---task-list-sections-accept-bullet-and-numbered-items) | accepted | Task list sections accept bullet and numbered items | — |
| [ADR-0042](#adr-0042---resource-detection-is-read-only-and-calibration-is-validated-before-explicit-apply) | accepted | Resource detection is read-only and calibration is validated before explicit apply | — |
| [ADR-0043](#adr-0043---worker-attention-is-a-semantic-projection-not-process-monitoring) | accepted | Worker attention is a semantic projection, not process monitoring | — |
| [ADR-0044](#adr-0044---isolated-parallel-workspaces-are-safe-git-worktree-lifecycle-only) | accepted | Isolated parallel workspaces are safe Git worktree lifecycle only | — |
| [ADR-0045](#adr-0045---current-calibration-participates-in-routing-task-policy-stays-authoritative) | accepted | Current calibration participates in routing; task policy stays authoritative | — |
| [ADR-0046](#adr-0046---workspace-provenance-proves-canonical-runresource-binding-and-calibration-sentinels-execute) | accepted | Workspace provenance proves canonical run/resource binding and calibration sentinels execute | — |
| [ADR-0047](#adr-0047---workspace-create-captures-canonical-resource-identity-and-sentinels-pause-deterministic-lanes) | accepted | Workspace create captures canonical resource identity and sentinels pause deterministic lanes | — |
| [ADR-0048](#adr-0048---legacy-review-fields-project-from-canonical-assurance) | accepted | Legacy review fields project from canonical assurance | — |
| [ADR-0049](#adr-0049---git-tags-ship-a-runnable-dist-and-install-time-build-hooks-are-removed) | accepted | Git tags ship a runnable dist and install-time build hooks are removed | — |
| [ADR-0050](#adr-0050---successful-tasks-require-safe-commit-hygiene-not-apk-auto-commit) | accepted | Successful tasks require safe commit hygiene, not APK auto-commit | — |
| [ADR-0051](#adr-0051---one-authoritative-scope-baseline-per-unfinished-task-lifecycle) | accepted | One authoritative scope baseline per unfinished task lifecycle | — |
| [ADR-0052](#adr-0052---hosted-ci-evidence-is-distinct-from-local-verification) | accepted | Hosted CI evidence is distinct from local verification | — |
| [ADR-0053](#adr-0053---canonical-apk-operational-ignore-contract-is-generated-by-init-and-adopt) | accepted | Canonical APK operational ignore contract is generated by init and adopt | — |
| [ADR-0054](#adr-0054---context-discovery-delegates-ignore-semantics-to-git-and-keeps-required-context) | accepted | Context discovery delegates ignore semantics to Git and keeps required context | — |
| [ADR-0055](#adr-0055---clean-checkout-lint-does-not-fail-unverifiable-task-owners) | accepted | Clean-checkout lint does not fail unverifiable task owners | — |
| [ADR-0056](#adr-0056---bounded-lifecycle-reason-storage-is-separate-from-presentation-width) | accepted | Bounded lifecycle reason storage is separate from presentation width | — |
| [ADR-0057](#adr-0057---non-node-repositories-keep-repository-local-apk-pinning-tooling-semantics-stay-distinct) | accepted | Non-Node repositories keep repository-local APK pinning; tooling semantics stay distinct | — |
| [ADR-0058](#adr-0058---apk-upgrades-are-agent-driven-compositions-of-deterministic-primitives) | accepted | APK upgrades are agent-driven compositions of deterministic primitives | — |
| [ADR-0059](#adr-0059---human-decisions-are-first-class-operator-asserted-candidate-bound-records-for-review-budget-exhaustion) | accepted | Human decisions are first-class, operator-asserted, candidate-bound records for review-budget exhaustion | — |
| [ADR-0060](#adr-0060---candidate-and-completion-bookkeeping-commits-are-two-normal-commits-amend-is-forbidden-after-evidence-binding) | accepted | Candidate and completion bookkeeping commits are two normal commits; amend is forbidden after evidence binding | — |
| [ADR-0061](#adr-0061---test-readiness-findings-follow-detected-test-capability-not-test-directory-layout) | accepted | Test readiness findings follow detected test capability, not test-directory layout | — |
| [ADR-0062](#adr-0062---concise-normal-prose-is-the-default-communication-style-caveman-is-explicit-opt-in-supersedes-adr-0006) | accepted | Concise normal prose is the default communication style; caveman is explicit opt-in (supersedes ADR-0006) | — |
| [ADR-0063](#adr-0063---the-task-grill-instruction-is-an-optional-manually-invoked-packaged-asset-outside-common-policy) | accepted | The task-grill instruction is an optional, manually invoked packaged asset outside common policy | — |
| [ADR-0064](#adr-0064---the-milestone-semantic-audit-is-an-optional-manually-invoked-packaged-asset-that-never-rewrites-history) | accepted | The milestone semantic audit is an optional, manually invoked packaged asset that never rewrites history | — |
| [ADR-0065](#adr-0065---go-test-discovery-uses-canonical-git-inventory-and-never-falls-back-to-an-ignore-unaware-walk-in-git-repositories) | accepted | Go test discovery uses canonical Git inventory and never falls back to an ignore-unaware walk in Git repositories | — |
| [ADR-0066](#adr-0066---bugfix-task-contracts-use-repro-first-guidance-with-honest-best-effort-limits) | accepted | Bugfix task contracts use repro-first guidance with honest best-effort limits | — |
| [ADR-0067](#adr-0067---task-split-decomposition-is-an-optional-packaged-asset-that-previews-vertical-slices-before-approved-canonical-creation) | accepted | Task-split decomposition is an optional packaged asset that previews vertical slices before approved canonical creation | — |
| [ADR-0068](#adr-0068---one-prepared-review-presents-spec-correctness-and-engineering-quality-axes-with-a-conservative-overall-outcome) | accepted | One prepared review presents Spec correctness and Engineering quality axes with a conservative Overall outcome | — |
| [ADR-0069](#adr-0069---apk-lint-exposes-advisory-context-hygiene-estimates-and-never-gates-on-instruction-size) | accepted | APK lint exposes advisory context-hygiene estimates and never gates on instruction size | — |
| [ADR-0070](#adr-0070---the-prototype-instruction-is-an-optional-bounded-throwaway-experiment-asset) | accepted | The prototype instruction is an optional bounded throwaway experiment asset | — |
| [ADR-0071](#adr-0071---the-project-grill-is-an-optional-manually-invoked-packaged-asset-for-projectmilestonesubsystem-direction) | accepted | The project grill is an optional, manually invoked packaged asset for project/milestone/subsystem direction | — |
| [ADR-0072](#adr-0072---release-evidence-is-ordered-pre-tag-evidence-must-precede-the-immutable-tag-and-post-tag-evidence-is-recorded-separately) | accepted | Release evidence is ordered: pre-tag evidence must precede the immutable tag and post-tag evidence is recorded separately | — |
| [ADR-0073](#adr-0073---human-communication-language-is-developer-local-not-repository-truth) | accepted | Human communication language is developer-local, not repository truth | — |
| [ADR-0074](#adr-0074---task-list-continuations-are-bounded-and-section-aware) | accepted | Task list continuations are bounded and section-aware | — |
| [ADR-0075](#adr-0075---benchmark-evidence-requires-an-explicit-structured-check-declaration) | accepted | Benchmark evidence requires an explicit structured check declaration | — |
| [ADR-0076](#adr-0076---artifact-is-a-separately-gated-reference-distinct-from-observer-evidence) | accepted | Artifact is a separately gated reference distinct from observer evidence | — |
| [ADR-0077](#adr-0077---attribute-other-task-commits-only-from-bounded-completion-provenance) | accepted | Attribute other-task commits only from bounded completion provenance | — |
| [ADR-0078](#adr-0078---packaged-source-tasks-require-current-committed-dist) | accepted | Packaged-source tasks require current committed dist | — |
| [ADR-0079](#adr-0079---ci-environment-requires-external-proof-regardless-of-profile-or-type) | accepted | CI environment requires external proof regardless of profile or type | — |
| [ADR-0080](#adr-0080---current-operator-decisions-take-precedence-over-stale-history) | accepted | Current operator decisions take precedence over stale history | — |
| [ADR-0081](#adr-0081---verification-epochs-refresh-stale-baselines-without-scope-laundering) | accepted | Verification epochs refresh stale baselines without scope laundering | — |
| [ADR-0082](#adr-0082---bounded-git-dag-lineage-preserves-clean-merge-attribution-and-fails-closed-on-ambiguity) | accepted | Bounded Git DAG lineage preserves clean merge attribution and fails closed on ambiguity | — |
| [ADR-0083](#adr-0083---application-runtime-and-repository-tooling-are-separate-scanner-semantics) | accepted | Application runtime and repository tooling are separate scanner semantics | — |
| [ADR-0084](#adr-0084---keep-tracked-markdown-task-lifecycle-state-despite-bookkeeping-noise) | accepted | Keep tracked Markdown task lifecycle state despite bookkeeping noise | — |
| [ADR-0085](#adr-0085---verification-is-proportional-and-full-suites-run-once-per-boundary) | accepted | Verification is proportional and full suites run once per boundary | — |
| [ADR-0086](#adr-0086---interrupted-tasks-use-explicit-commit-scoped-attribution-approval) | accepted | Interrupted tasks use explicit commit-scoped attribution approval | — |
| [ADR-0087](#adr-0087---apk-performance-observability-is-opt-in-local-and-interval-based) | accepted | APK performance observability is opt-in, local, and interval-based | — |
| [ADR-0088](#adr-0088---v2-performance-traces-include-a-startup-aware-rewrite-boundary) | accepted | v2 performance traces include a startup-aware rewrite boundary | — |
| [ADR-0089](#adr-0089---portable-task-handoff-starts-as-untrusted-context) | proposed | Portable task handoff starts as untrusted context | — |
| [ADR-0090](#adr-0090---diagnostics-share-a-guarded-invocation) | accepted | Diagnostics share a guarded invocation | — |
| [ADR-0091](#adr-0091---repository-local-agent-scratch-is-ignored-and-disposable) | accepted | Repository-local agent scratch is ignored and disposable | — |
| [ADR-0092](#adr-0092---ci-planning-follows-project-stage-and-explicit-requirements) | accepted | CI planning follows project stage and explicit requirements | — |
| [ADR-0093](#adr-0093---backlog-items-are-lightweight-tracked-future-work-not-tasks) | accepted | Backlog items are lightweight tracked future work, not tasks | — |
| [ADR-0094](#adr-0094---backlog-promotion-is-explicit-serialized-and-operator-asserted) | accepted | Backlog promotion is explicit, serialized, and operator-asserted | — |
| [ADR-0095](#adr-0095---planning-agents-use-the-backlog-only-for-durable-future-ideas) | accepted | Planning agents use the backlog only for durable future ideas | — |
| [ADR-0096](#adr-0096---downstream-upgrade-acceptance-reuses-existing-compatibility-diagnostics) | accepted | Downstream upgrade acceptance reuses existing compatibility diagnostics | — |
| [ADR-0097](#adr-0097---configured-repository-directories-are-lexical-repository-relative-paths) | accepted | Configured repository directories are lexical repository-relative paths | — |
| [ADR-0098](#adr-0098---sensitive-task-and-docs-mutations-use-shared-filesystem-containment) | accepted | Sensitive task and docs mutations use shared filesystem containment | — |
| [ADR-0099](#adr-0099---apk-runtime-state-mutations-use-the-same-repository-containment-boundary) | accepted | APK runtime state mutations use the same repository containment boundary | — |
| [ADR-0100](#adr-0100---document-proposals-are-bounded-non-authoritative-markdown) | accepted | Document proposals are bounded non-authoritative Markdown | — |
| [ADR-0101](#adr-0101---proposal-only-commits-use-an-isolated-index-and-explicit-handoff) | accepted | Proposal-only commits use an isolated index and explicit handoff | — |
| [ADR-0102](#adr-0102---proposal-lifecycle-transitions-are-serialized-and-decision-text-is-escaped) | accepted | Proposal lifecycle transitions are serialized and decision text is escaped | — |
| [ADR-0103](#adr-0103---proposal-commits-check-stable-identity-in-the-prospective-tree) | accepted | Proposal commits check stable identity in the prospective tree | — |
| [ADR-0104](#adr-0104---new-proposals-are-published-by-exclusive-hard-link) | accepted | New proposals are published by exclusive hard link | — |
| [ADR-0105](#adr-0105---linked-worktree-lifecycle-visibility-is-read-only-and-checkout-authoritative) | accepted | Linked-worktree lifecycle visibility is read-only and checkout-authoritative | — |

### ADR index cross-check

- [x] Each of the 94 index rows matches one retained ADR heading and its title.
- [x] Each status matches that record's explicit `Status` field.
- [x] The only supersession link is ADR-0006 -> ADR-0062, recorded by ADR-0006's status and ADR-0062's heading and decision text.

## ADR-0001 - Repository-first source of truth

Status: accepted

Decision:

Project context, rules, and task definitions live in the repository rather than in chat history.

Reason:

Repository-stored context can be reviewed, versioned, and exported to multiple tools.

## ADR-0002 - Neutral policy with exporters

Status: accepted

Decision:

The core behavior is defined once and exported to tool-specific instruction files.

Reason:

This reduces duplication and prevents tool-specific instruction drift.

Implementation:

Task 0006 adds a neutral agent policy input and renders AGENTS, Codex, OpenCode, and Cursor instruction files from shared exporter templates.

## ADR-0003 - Task-driven execution

Status: accepted

Decision:

Work should be organized as small, atomic tasks with explicit context, allowed files, and verification commands.

Reason:

Smaller tasks are easier for agents to complete safely and easier for humans to review.

## ADR-0004 - CLI first, no UI in v0.1

Status: accepted

Decision:

The first implementation is a TypeScript CLI, not a web application.

Reason:

The highest-value early behavior is repository automation, not a UI layer.

## ADR-0005 - Handlebars templates

Status: accepted

Decision:

Use Handlebars for template rendering in the implementation.

Reason:

The templating problem is simple and predictable, and Handlebars is a lightweight fit for text generation.

Implementation:

Task 0004 adds Handlebars as the renderer dependency for reusable text templates.

## ADR-0006 - Caveman as default style

Status: superseded by ADR-0062

Decision:

Use the `caveman` skill as the default output style for this repository when the active agent supports it.

Reason:

This keeps instructions compact, reduces filler, and matches the repo goal of explicit, task-driven agent work.

## ADR-0007 - Minimal CLI scaffold dependencies

Status: accepted

Decision:

Use `typescript`, `tsx`, and `@types/node` for the initial CLI scaffold.

Reason:

This combination gives a small TypeScript development loop with direct execution in local development and proper Node globals in type checking.

## ADR-0008 - Conservative adopt writes

Status: accepted

Decision:

`apk adopt` scans existing repositories and writes only missing kit, documentation, task, and exporter files.

Reason:

Adoption must preserve application code and avoid overwriting existing project instructions or docs.

## ADR-0009 - Structured verification with legacy projection

Status: accepted

Decision:

Store verification as compact typed checks in task Markdown, while retaining `verificationCommands` as a derived compatibility projection.

Reason:

Completion and verification workflows need explicit automated/manual type, requiredness, environment/profile, and evidence expectations without forcing existing v0.3.1 task files through a migration.

Implementation:

Canonical checks live as JSON bullets under `## Verification`. Legacy `## Verification commands` entries normalize to required automated checks with local/deterministic defaults. Structured checks are rendered in prompts; execution and evidence persistence remain later task capabilities.

## ADR-0010 - Dedicated append-only task evidence store

Status: accepted

Decision:

Persist task evidence in `.agentic/evidence.jsonl`, separate from agent/run analytics, with explicit task/candidate subject identity and freshness comparison.

Reason:

Verification, manual/live checks, reports, and review outcomes need preserved history, typed result states, and revision binding without placing large output or proof blobs in task Markdown.

Implementation:

Records require task, run, agent, evidence type, result, timestamp, baseline, candidate, worktree, and repository identity; Git subjects also require HEAD SHA. Missing or ambiguous identity returns `unknown` freshness, while mismatched candidate identity returns `stale`.

## ADR-0011 - Profile-aware verification is fail-safe

Status: accepted

Decision:

Verification executes only eligible automated checks for the requested profile and records every check outcome, including unavailable and not-run states.

Reason:

Manual/live requirements and skipped profiles must remain visible and must not become implicit passes. Candidate mutation during execution must invalidate pass evidence.

Implementation:

`apk task verify` keeps the legacy command projection, supports `--profile`, appends per-check evidence, and returns failure when any required check is not `pass`. Optional failures remain observable without blocking the run.

## ADR-0012 - Claim baseline for conservative scope attribution

Status: accepted

Decision:

Capture a task claim baseline in append-only `.agentic/task-baselines.jsonl` and compare later paths plus content fingerprints against it.

Reason:

A whole-worktree diff cannot distinguish pre-existing user edits from task changes. Safe verification must report attribution limits and avoid blaming unchanged dirty files or APK bookkeeping.

Implementation:

Git baselines record HEAD and dirty-file fingerprints; later verification includes post-claim commits and working-tree changes, handles new/deleted/renamed paths, and excludes unchanged baseline files plus explicit bookkeeping paths. No-git and detached/unborn HEAD states return diagnostics and fail closed on attribution certainty.

## ADR-0013 - Deterministic effective task policy

Status: accepted

Decision:

Resolve task completion requirements from the risk level and additive classification tags in a pure policy module. Keep policy output explicit and read-only until the completion gate composes it.

Reason:

Risk must produce predictable ceremony: automated verification for low risk, scope and review for medium risk, and evidence declarations for high risk. Classification-specific needs such as live release checks or independent security review should be extensible without an LLM or a large hardcoded classifier.

Implementation:

`resolveTaskPolicy` applies conservative defaults, merges the small built-in tag-rule registry with optional rules, deduplicates evidence categories, and reports conflicts or missing requirements as blockers. Only required checks declare gate evidence categories. A category declared exclusively by optional checks creates no requirement and never cancels an independent risk, type, or tag requirement, preserving `required: false` without weakening the tag registry; required categories remain fail-closed until declared by a required check. Legacy command-only tasks normalize to local deterministic checks; high-risk legacy tasks remain readable but fail policy resolution until evidence is declared. `apk task policy` is a read-only diagnostic surface; completion enforcement is deferred to the dependent gate task.

## ADR-0014 - Independent review uses separate revision-bound evidence

Status: accepted

Decision:

Keep the lifecycle transition to `review` separate from independent review certification. Record reviewer outcomes in the existing append-only evidence store with a distinct review run, reviewer identity, findings, and the evaluated candidate subject.

Reason:

An implementation owner must not certify a mandatory independent review. Review evidence must survive fix iterations, make stale PASS results visible after dirty changes, and give a later completion gate a stable current/stale/unknown assessment without requiring a vendor model runtime.

Implementation:

`recordTaskReview` validates a registered reviewer different from the task owner, emits `pass`, `changes_requested`, or `fail`, links an optional implementation run, and reuses verification subject/freshness semantics. `renderTaskReviewPrompt` names the baseline-to-current diff and requires acceptance, scope, hidden-assumption, failure-path, and counterexample review. The CLI supports `--prompt` and evidence recording; it does not change task state or enforce done.

## ADR-0016 - Optional correctness contract stays descriptive and sparse

Status: accepted

Decision:

Add optional task fields for correctness assumptions, invariants, required evidence references, review questions, and counterexample searches. Store them as compact Markdown list sections and propagate populated values to implementation and independent-review prompts.

Reason:

Reviewers need explicit claims and adversarial targets for high-risk, distributed, security, migration, benchmark, and architecture work, while ordinary tasks should not pay prompt or format noise for unused fields.

Implementation:

The task parser, renderer, creator, and CLI preserve these fields and omit empty sections. The fields guide inspection but do not independently alter verification or completion policy; required proof remains represented by structured verification and append-only evidence records.

## ADR-0017 - Typed templates are declarative task contracts

Status: accepted

Decision:

Extend the existing task-create template surface with canonical typed templates for feature, bugfix, refactor, migration, async-worker, provider-integration, deployment, benchmark, security, and release work, while retaining docs, audit, and test templates. Persist the canonical type in task metadata and map domain types to existing deterministic policy tags.

Reason:

Reusable domain guardrails reduce omissions in high-risk task contracts without introducing a second authoring system or requiring an LLM. Generated Markdown must remain compact, parseable, and editable.

Implementation:

Template defaults live in `src/core/templates/task-templates.ts`. They use existing structured verification and optional correctness fields; `--type` is canonical, `--template` remains an alias, and explicit flags override defaults. Provider/integration and async aliases normalize to canonical types. Policy consumes persisted type mappings in addition to explicit tags, so classification remains deterministic even when tags are overridden.

## ADR-0018 - Repository contract lint is a read-only aggregate

Status: accepted

Decision:

Expose `apk lint` as one deterministic, read-only result composed from task parsing, dependency validation, path/policy checks, state/owner checks, and check-only generated-instruction sync. Preserve malformed task diagnostics by loading raw active and archived Markdown instead of delegating only to the fail-fast task listing API.

Reason:

CI and agents need one stable surface for repository/task-contract drift without triggering audit report generation or mutating exports. Exact planned output paths must remain valid, and free-form task steps must not be interpreted with NLP guesses.

Implementation:

Human output is concise and findings are sorted deterministically; `--json` exposes the structured result. Structural and generated-file drift findings are errors with a non-zero exit code. Legacy policy evidence gaps remain warnings until the task declares the required evidence category. The implementation reuses existing validators and leaves room for a stricter release profile without adding a plugin engine.

## ADR-0019 - Budgeted context uses deterministic approximate units

Status: accepted

Decision:

Keep existing level-based context selection as the compatibility path. Add opt-in budgeted packs with required, relevant, and optional tiers; account for text as `ceil(UTF-8 bytes / 4)` units and preserve every required entry when the budget is too small.

Reason:

Agents need bounded prompts without network, embeddings, or model-specific tokenizers. A documented approximate unit is stable enough for local planning, while an explicit overflow diagnostic prevents silent loss of task contracts.

Implementation:

Core selection accepts deterministic available-file sizes plus changed, dependency, recent, allowed-path, and lexical signals. Repository-backed context/prompt commands load local files only. Budgeted selection exposes entries, units, reasons, and diagnostics; legacy calls without `--budget` retain their prior files and rendering. A later task may deepen dependency/change-aware ranking without changing this no-network contract.

## ADR-0020 - Context suggestions use bounded local dependency heuristics

Status: accepted

Decision:

Extend `suggest-context` with read-only Git change detection, a small relative-import scan for JavaScript/TypeScript, importer/dependent and related-test signals, task scope filtering, and explicit reasons. Keep lexical/path scoring as the fallback for unsupported languages and repository shapes.

Reason:

Affected implementation and tests should outrank unrelated documentation, but a compiler-grade multi-language graph would violate the repository-first lightweight scope. Scope filtering must distinguish context relevance from edit permission so forbidden paths cannot become implementation targets.

Implementation:

Candidates and signals are local, bounded, and sorted by score then path. Suggestions expose `role`, `score`, and `reason`; task-forbidden or disallowed paths may remain context-only. Git and import failures degrade to deterministic lexical/path ranking without network, model, embedding, or dependency changes.

## ADR-0021 - Dogfooding uses bounded vendor-neutral evidence

Status: accepted

Decision:

Represent controlled agent usability sessions as a distinct `dogfood` evidence type. Start creates a protocol-versioned prompt and session metadata, reuses registered agents and run shards, and result appends one immutable pass/fail record with bounded observations and optional metrics.

Reason:

Agent usability evidence must be comparable across tools without pretending to be automated test or benchmark proof. Append-only result identity preserves failures and prevents later commands from silently promoting a failed session to pass.

Implementation:

`apk task dogfood start` claims todo tasks when needed and writes `.agentic/sessions/dogfood/<task-id>/<session-id>/`. `apk task dogfood result` validates the session owner, timestamps, bounded lists, outcome, and optional action/tool/context/duration/latency metrics before appending `.agentic/evidence.jsonl`; it records the current task subject and a linked run event. APK performs no model or external-service execution, and dogfood remains available for future policy requirements without changing current completion gates.

## ADR-0022 - Provenance is a bounded read-only join over existing task records

Status: accepted

Decision:

Expose per-task provenance by joining task files, claim baselines, run shards, registered agents, append-only evidence, completion gate records, and local Git metadata. Keep the output bounded and provide human and JSON renderings; do not create a parallel telemetry or completion-policy store.

Reason:

An implementation history must explain ownership, harness identity, baseline, commits/diff, verification, review, stale/superseded revisions, and the exact completion decision without replaying raw logs. Missing Git or historical links must be explicit so non-code tasks remain queryable.

Implementation and invariant:

`src/core/tasks/provenance.ts` reconstructs the chain by task ID, synthesizes bounded run nodes when old evidence predates run linkage, and retains every evidence record with current freshness, decision-time freshness, and superseding IDs. Completion exposes its exact evidence set and candidate subject. Lifecycle-only task-file writes are excluded from the implementation candidate hash; only attributed implementation paths can supersede evidence. This invariant is covered by the multi-run provenance regression.

## ADR-0023 - Status is a concise projection of gate and provenance state

Status: accepted

Decision:

Extend the existing read-only `apk status` output with bounded active-task summaries and an opt-in `--detail` projection. Derive completion blockers from the shared gate evaluator and derive evidence/run/candidate counts from the provenance reader; do not duplicate policy rules or emit raw logs.

Reason:

Agents need one quick workflow view that explains what is ready, blocked, or actionable while preserving the detailed gate/provenance commands for investigation. The default must remain scannable even in repositories with many tasks.

Implementation:

Active tasks are capped at 32 and blockers/diagnostics at 8 per task. Todo tasks use an empty implementation path set when evaluating the gate so unrelated worktree changes do not appear as their scope violations. Default output is one compact line per active task; `--detail` adds bounded policy, dependency, verification, scope, review, evidence, gate, provenance and next-action fields. Status remains read-only and keeps existing doctor/audit responsibilities separate.

## ADR-0024 - Worker handoffs use a vendor-neutral package and result contract

Status: accepted

Decision:

Define `apk-worker-v1` in the core work module. Packages carry task/context/constraint/output expectations and one role (`implement`, `review`, `fix`, or `verify`); results carry task and run identity, status, optional commit/diff identities, evidence, review findings, reason, and provenance. Keep vendor and harness names in the surrounding workflow/exporter layer rather than the contract.

Reason:

Different coding harnesses must be able to implement, review, fix, or verify the same task without coupling the task model to an SDK or losing revision and run provenance. A bounded JSON-compatible contract is sufficient for local handoff and preserves existing prompt/export/sync behavior.

Implementation and invariant:

`src/core/work/contract.ts` validates and round-trips the shared package/result shape; `src/core/work/index.ts` creates a package for every work run; Codex and OpenCode templates publish the same guidance. Failed and `changes_requested` results require a reason, and no core module imports a vendor SDK. Role/result round-trip and generated-export drift tests cover the boundary.

## ADR-0025 - Gate evidence is bound, trusted, and fail-closed

Status: accepted

Decision:

Prepared review sessions persist an immutable candidate identity. Verification recaptures the complete baseline-aware path set after checks. Gate-eligible evidence must carry explicit trust status and a non-anonymous actor/run identity; Git comparison failures remain unknown rather than becoming empty diffs.

Reason:

A PASS is only useful if it proves the exact candidate that was reviewed or verified. Shared repositories, concurrent workers, and failed Git lookups otherwise allow mixed revisions or anonymous evidence to satisfy completion.

Implementation and invariant:

Review sessions live under `.agentic/reviews/`; stale result submission is rejected without rebasing. Evidence append uses a dedicated lock. Provenance labels broad commit history as repository activity and reports task-attributed paths separately. Glob lint proves overlap under the runtime path semantics before emitting a blocking contradiction.

## ADR-0026 - Issued worker packages are immutable and review-bound

Status: accepted

Decision:

Persist every issued worker package and metadata under `.agentic/sessions/work/<task>/<run>/`; accept results only when protocol, task, run, owner, role, and optional provenance match the issued record. Review worker runs reuse `prepareTaskReview` and `recordTaskReview` with the worker run as `reviewRunId`.

Reason:

Run-log events alone cannot prove what an external harness received. Rebinding a review PASS to a newer candidate or accepting a role-swapped result breaks the worker/candidate invariant.

Implementation:

`apk work --json` exposes the persisted package. Review packages carry the prepared review subject. Worker implement/fix/verify evidence is `gateEligible=false`; canonical check evidence and canonical prepared review evidence are the only worker-related completion proof. Result responses contain next role/action only; the next actor issues the next real package.

## ADR-0027 - Runtime evidence and same-worktree policy

Status: accepted

Decision:

`.agentic/evidence.jsonl`, `.agentic/task-baselines.jsonl`, `.agentic/evidence.append.lock`, `.agentic/reviews/`, and `.agentic/sessions/` are local runtime state and are ignored. Existing tracked JSONL state is untracked with `git rm --cached` without deleting local files. `Parallel: true` permits semantic parallelism, not concurrent mutable tasks in one working tree; separate Git worktrees/branches are required for safe attribution.

Reason:

Continuously mutating operational JSONL creates merge/concurrency hazards and can make two same-worktree tasks attribute each other's changes. Release evidence should be an intentional immutable artifact, not a live store commit.

Implementation:

Candidate/context bookkeeping excludes the evidence append lock and review/session paths. Issued worker metadata records a hashed worktree location and warns on detected unsettled runs in the same location. Unknown non-Git comparison remains diagnostic-only unless explicit candidate paths are supplied. Gate trust requires both explicit eligibility and a registered agent.

## ADR-0028 - Canonical worker progression and immutable session publication

Status: accepted

Decision:

Resolve omitted worker roles from the current canonical gate projection, not the latest orchestration record. A current failed review selects `fix`; missing, stale, or failed canonical verification selects `verify`; a missing current independent PASS selects `review`; otherwise no worker role is issued. Issuing an independent review package transitions `doing` to `review` only after all issuance preconditions and immutable package publication succeed.

Worker package provenance remains the issued/input candidate. Implement/fix/verify result submission recaptures the baseline-aware output candidate and stores it in non-gating lifecycle evidence; review results must match the issued prepared subject and canonical freshness check. Prepared reviews persist `origin=standalone` or `origin=worker`; only the latter requires an active worker session with exact task/run/package/reviewer binding. Issued sessions are built in a temporary directory and atomically renamed; review issuance confirms the candidate again after the `doing -> review` transition, then writes an activation marker last. Collision, incomplete, unactivated, or mixed-revision sessions cannot satisfy a result. Worker run IDs use one safe path-segment grammar across package/result/review parsing.

Reason:

The prior implementation selected roles from stale worker results, left `changes_requested` in `doing` while requiring `review` for `fix`, conflated mutable input/output candidates, and removed an existing run directory when a duplicate issuance hit `EEXIST`. These are one invariant family: workflow state, canonical gate state, and provenance must describe the same lifecycle.

Regression invariant:

Worker-origin `changes_requested -> fix` is executable without a hidden transition; current canonical evidence has priority over worker history; mutable runs preserve input A and output B; review B rejects mutation to C; an existing issued run remains byte-identical after collision; incomplete/unactivated sessions never accept results through either worker or standalone review APIs; provenance exposes each issued subject joined to activation/output status or a bounded orphan diagnostic; only activated unsettled mutable runs trigger same-worktree warnings; review issuance never advertises gate/done before a result.

Known P2 gaps from passing 0073 review remain release-blocking under Task 0080: duplicate result check is outside evidence-append critical section, failed worker review preparation can leave inert orphan, and standalone `changes_requested` while `doing` yields non-actionable fixer auto-role error.

## ADR-0029 - Explicit compatibility migration for gated workflow adoption

Status: accepted

Decision:

Treat configs without an explicit schema marker, or with schema version 1, as legacy v0.3.1-style inputs. New `init` and applied adoption write schema version 2. `apk adopt --preview`/`--dry-run` builds a read-only exact change plan; `apk adopt --apply` explicitly applies only the config marker update and missing kit-file creates. Existing instructions, task Markdown, and unknown config keys are preserved. Legacy flat verification remains readable and is normalized in memory rather than mass-rewritten.

Reason:

The gated workflow adds policy, evidence, and structured verification requirements that should not surprise an existing repository or overwrite customized instructions. A visible plan plus explicit apply gives operators a reversible inspection point, while repeated apply must be safe.

Implementation and invariant:

`src/core/config/compatibility.ts` detects config and task-contract compatibility. Adoption reports legacy/gated/mixed counts and proposed changes. Future or invalid schema versions fail closed for migration. Preview performs no writes; apply is idempotent; old tasks remain parseable and existing files are never overwritten.

## ADR-0030 - Repository quality policy names capabilities, not tools

Status: accepted

Decision:

Define stable quality capability IDs for static analysis/typecheck, source lint, automated tests, build/package validation, coverage, local hooks and CI/clean-checkout validation. Detect bounded local evidence read-only; evaluate required versus recommended capability from optional repository policy. Keep tool/vendor names only in discovered evidence and executable command metadata.

AgenticProjectKit may choose concrete lint, coverage, hook and GitHub Actions tooling for its own repository. Adoption/init/templates never install or require those choices. One shared detection result supplies deterministic human/JSON output and projections for doctor/audit; later task verification may consume capability IDs without vendor matching.

Reason:

Repositories use different languages, package managers, linters, test runners, hook managers and CI providers. Global ESLint/Husky/GitHub assumptions would make adoption destructive and confuse capability with implementation. APK owns workflow/quality contracts and evidence, not target toolchain provisioning.

Proof boundaries:

- local hook: fast developer feedback; bypassable, non-authoritative;
- APK verify/gate: current task/candidate proof and policy enforcement;
- CI: clean-checkout reproducibility for checked-out SHA;
- release validation: frozen candidate proof combining required current evidence.

No layer substitutes for missing/stale evidence from another. Hosted CI status may remain separate exact-SHA release evidence; no GitHub API coupling or CI-platform abstraction required.

## ADR-0035 - APK-local guardrails stay separate from adopted-repository policy

Status: accepted

Decision:

Use ESLint with `typescript-eslint` for real TypeScript source lint, c8 for deterministic V8 coverage, and Husky with lint-staged for local hooks in AgenticProjectKit. Rename the repository's compiler-only `lint` behavior to `typecheck`; keep `lint` source-focused. `quality` composes typecheck, lint, and tests; `release:check` additionally runs coverage, build, and APK-specific sync/audit through the built CLI.
Declare Node.js `>=22.22.1` for this repository so the local ESLint/c8/Husky/lint-staged toolchain has an explicit supported runtime.

The repository pre-push hook is intentionally a fast, bypassable developer-feedback layer: it runs typecheck, source lint, diff validation, committed-`dist` drift checks, and clean-tree drift checks. Full quality, coverage, build, sync, audit, and task-contract validation remain in CI and release workflows; a successful local push is not release proof.

Measured baseline and thresholds:

- Baseline before guardrails: 267 deterministic tests; 91.72% lines/statements, 96.50% functions, 80.00% branches.
- Thresholds: 90% lines, 90% statements, 95% functions, 78% branches. Small headroom protects against regression without an arbitrary 100% target.
- Coverage output: ignored `coverage/coverage-summary.json` plus human-readable text.

Reason:

APK needs maintained local source-quality feedback while adopted repositories remain toolchain-neutral. Dev dependencies, hooks, and scripts are not installed, generated, or mandated by `init`, `adopt`, templates, or quality detection. Hook success is non-authoritative developer feedback; task verification, review, gate, CI, and release evidence remain separate.

## ADR-0036 - Clean-checkout CI proves repository reproducibility only

Status: accepted

Decision:

Use one GitHub Actions workflow for AgenticProjectKit pull requests and `main` pushes. Pin Node.js `22.22.1` and pnpm `10.28.1`, install with `pnpm install --frozen-lockfile`, bind the job to `GITHUB_SHA`, and run the 0078 quality/release scripts plus read-only `apk lint --json`/`apk sync` and report-writing `apk audit`. Run audit on the disposable CI checkout and fail on tracked or unexpected untracked drift.

After package build, self-repository CLI checks use `node dist/cli/index.js`; a clean root package must not depend on a self-linked or global `apk` binary.

Proof boundary:

- local hooks: developer feedback;
- APK verify/review/gate: candidate-bound task proof;
- CI: clean-checkout exact-SHA reproducibility;
- Task 0075: frozen release-candidate validation.

CI remains repository tooling, with no GitHub API coupling, credentials, publish, deployment, matrix, or adopted-repository workflow generation. Task 0075 may record hosted URL/status/SHA as separate evidence; CI success cannot satisfy another boundary.

Reason:

AgenticProjectKit needs one visible hosted reproducibility signal after local guardrails, while APK remains platform-neutral and target repositories remain unmodified by adoption.

## ADR-0031 - Local mutation locks use identity, not age, for recovery

Status: accepted

Decision:

Use one exclusive-file primitive for task lifecycle/create/archive and evidence append locks. Schema v1 binds a random owner id to PID, hostname, process-start identity, creation time, command, and optional task id. Publish complete metadata through a staged same-filesystem file plus atomic exclusive link. Recover automatically only when a same-host PID is confirmed absent; a responding PID must also match observed process-start identity, and TTL affects diagnostics only. Foreign-host, PID-reuse, unavailable-liveness, and malformed states fail closed behind explicit `apk task lock` inspection/recovery. Release and recovery use the same recovery guard and recheck owner identity before removal.

Operational lock reads retry transient Windows `EPERM`/`EBUSY` access contention within a fixed four-attempt bound. Exhausted or unknown read failures propagate; unreadable ownership never becomes absence.

Reason:

Age-only stale detection can steal a live long-running command, while unconditional cleanup can delete a successor lock. Identity-bound cleanup plus serialized dead-owner recovery preserves local mutual exclusion and removes routine manual `.apk.lock` deletion after crashes.

Non-goal:

This is a single-host filesystem contract, not distributed consensus or a network lock service.

## ADR-0032 - Primary agents may orchestrate required independent review

Status: accepted

Decision:

When task policy requires review, the primary agent may launch a separate read-only reviewer automatically, consume its revision-bound result, and continue `fix -> verify -> review -> done` without routine user confirmation. The reviewer must use a different registered agent identity and isolated review context from the implementation owner. Task 0081 depends on completed lock reliability work in 0076 because orchestration and review evidence share the local mutation/evidence paths.

Boundary:

APK prepares and validates review packages/evidence but does not own model runtime. Automatic delegation is an agent-orchestrator behavior and does not permit self-certification under another label.

## ADR-0033 - Worker review completion is one serialized lifecycle

Status: accepted

Decision:

Decide duplicate terminal worker/review results under the evidence append lock and append at most one result per run. Serialize worker review preparation cleanup and activation with a per-run lifecycle lock. Pre-activation failure removes only the exact worker-origin preparation; mismatched standalone/successor state and matching activated review sessions are preserved. Standalone findings do not mutate task state implicitly and instead emit the exact owner transition required before fixer work.

Reason:

Check-then-append admitted conflicting concurrent outcomes, while independently published review preparation could outlive failed issuance or be deleted after replacement. One append transaction plus identity-bound cleanup keeps evidence order, prepared subjects, activation and visible task history consistent.

## ADR-0034 - Execution profile is independent and assurance is resource-aware

Status: accepted

Decision:

Keep project mode, task risk/assurance, and execution/resource profile as independent axes. Add vendor-neutral model, harness, and executable worker/resource definitions with capability, cost class, availability, and parallel capacity. Route each role to the lowest-cost eligible resource while preserving the minimum assurance required by risk, classification, change triggers, and the single completion gate.

Provide built-in `local`, `constrained`, `balanced`, and `abundant` profiles. Treat `constrained` as the primary reference: deterministic-first checks, local-first semantic work, trigger-based frontier escalation, and a baseline maximum of one frontier review pass. Normalize assurance as `none`, `self-check`, `fresh-context`, `independent`, and `diverse`; inability to satisfy a mandatory level is explicit and cannot silently become completion.

Configuration and lifecycle:

Extend the existing optional config schema for portable profile, secret-free declarations, budgets, calibrated recommendation, and separately preserved user overrides. Detection is deterministic and read-only by default. Semantic calibration is a bounded package through the existing worker/harness contract, executed externally, then deterministically validated before explicit apply. Existing evidence, review freshness, reviewer separation, task provenance, status, and gate records remain authoritative.

Reason:

A universal implement -> frontier review -> fix -> frontier review loop wastes scarce inference and makes one-subscription-plus-local-model deployments impractical. Capability must remain available without becoming mandatory execution. Resource-aware routing lets APK use local and deterministic lanes productively while reserving frontier quality for roles where it changes outcomes.

Boundaries:

APK does not own model runtime, provider SDKs, credentials, remote execution, billing, a cloud control plane, an always-on master LLM, or an autonomous/generic scheduler. Future attention and optional Git-worktree support are bounded projections/lifecycle helpers over the current task, run, worker, evidence, and provenance contracts.

Task 0083 implements the first bounded slice: optional `resources` config with distinct model, harness, and worker records; deterministic validation and introspection; secret-shaped field rejection; and optional `resourceId` binding in `apk-worker-v1` package/session provenance. It does not probe providers, persist credentials, select a route, or launch a runtime.

Task 0084 adds the deterministic routing slice without changing those boundaries. `executionProfile` is optional and independent from `defaultMode`; absent values resolve compatibly to `constrained`. Routing consumes existing task-policy requirements, filters validated resources by role/capability/availability/capacity, orders eligible candidates by profile and stable cost/ID rules, and reports deterministic `wait` or `needs-human` outcomes. Overrides are explicit explainable inputs and cannot bypass capacity or upstream policy.

Task 0085 adds ordered assurance levels and stable trigger IDs to the existing policy projection, including explicit `critical` risk and bounded review budgets. Medium remains compatible with the existing lightweight review field while its canonical minimum is `self-check`; high is `fresh-context`; critical is `independent` with diverse preference. The completion gate remains the only gate and reports exhausted loops instead of retrying indefinitely.

## ADR-0037 - Release reports are post-gate evidence artifacts

Status: accepted

Decision:

Freeze Task 0075 on a clean tracked HEAD. Treat ignored build/coverage/runtime records as non-candidate outputs. Append exact results to the two declared report files only after current verification, review, gate, and completion have selected the frozen subject. The following evidence-only commit is not the validated release candidate and must name the earlier SHA/tree/candidate IDs.

Reason:

A tracked report cannot contain its own commit SHA. Separating the validated candidate from its later evidence report avoids a self-referential commit and preserves honest freshness: any tracked mutation before gate still invalidates proof.

## ADR-0038 - Operator-recorded manual and live evidence is explicit and candidate-bound

Status: accepted

Decision:

`apk task verify --record` lets a registered owner append a typed gate-eligible result for a check declared `manual` or with `environment: live`, given an explicit bounded evidence reference. It captures the current baseline/candidate subject through the same path as executed verification, rejects automated checks, and requires a registered agent. Manual/live checks remain `unavailable` under normal `verify` execution.

Reason:

Required manual/live checks could not be satisfied by any supported surface while the design correctly refused implicit passes, so a release contract with a required hosted-observation check was unsatisfiable. Explicit operator recording preserves the no-implicit-pass and no-automated-laundering boundaries while allowing truthful externally-observed evidence to satisfy the existing freshness and completion gate.

Implementation and invariant:

`recordManualVerification` validates owner registration and task-owner match, `doing`/`review` state, the declared check, manual-or-live eligibility, a non-empty bounded reference, and pass/fail, then appends through the evidence append lock with the captured candidate subject. A check declares exactly the evidence category its verifier emits (`report` > `live` > `manual`), so a required `manual`+`live` check declares `live` and a single recorded observation satisfies both the required per-check pass and the `live` category. Automated checks, unregistered or non-owner agents, and missing references fail closed; the record flows through unchanged provenance and gate evaluation.

## ADR-0039 - APK is a repository-local semantic control plane, not an external runtime

Status: accepted

Decision:

APK remains a repository-local semantic workflow and control plane. An external terminal/process/session runtime (for example Herdr) is a separate product that owns the live operator environment. APK state is repository-local; there is no global APK project database, and one APK executable/package may serve many repositories. APK integrates with an external runtime only through the repository, file paths, and the existing vendor-neutral worker/package contract — never by embedding the runtime.

APK owns: tasks, dependencies, claim/ownership, scope, risk, execution profile, resources, routing, assurance, verification, review, evidence, provenance, gate, semantic attention, and safe Git worktree ownership/lifecycle.

An external runtime owns: PTY, terminal panes, persistent shells, detach/reattach, live process lifetime, remote-machine connectivity, SSH/session UI, and operator navigation.

APK must not implement: a terminal emulator, a tmux clone, a Herdr clone, an SSH manager, a global process supervisor, a global APK daemon, cloud coordination, or a generic swarm.

Reason:

Conflating the semantic workflow layer with the live terminal/process layer would couple APK to platform-specific PTY, session, and remote-transport concerns, duplicate mature external tooling, and create a global daemon/state that contradicts the repository-local, provenance-first design. Keeping the boundary explicit lets APK stay lightweight and deterministic while an external runtime provides persistence and remote operator ergonomics.

Implementation and invariant:

The boundary is documented in `docs/architecture.md` and `docs/execution-profiles.md`. Tasks 0087 and 0088 are constrained to semantic attention/status and safe Git worktree lifecycle respectively; neither may claim live process facts or implement PTY/SSH/multiplexer/process-supervisor/remote-scheduler behavior. Adoption by an external runtime is deferred to a documented future dogfood plan; no integration implementation task or dependency is added by this decision.

Supported operating model:

```text
Windows/macOS operator machine
        |
        v
Remote SSH / external runtime
        |
        v
persistent Ubuntu dev host
        |
        +--> repo A -> APK state A (repository-local)
        +--> repo B -> APK state B (repository-local)
        +--> repo C -> APK state C (repository-local)
```

APK state stays in each repository; the external runtime may open a repository or an APK-managed Git worktree path as a pane/workspace cwd.

## ADR-0040 - Canonical AGENTS.md export with thin harness adapters

Status: accepted

Decision:

`AGENTS.md` is the only full common-policy generated export. Codex, OpenCode, and Cursor read `AGENTS.md` directly (root and nested), so APK stops generating `.codex/instructions.md`, `.opencode/AGENTS.md`, and `.cursor/rules/*.mdc`. Claude Code does not read `AGENTS.md`; its `CLAUDE.md` is a thin `@AGENTS.md` import. Gemini CLI reads `GEMINI.md` and supports `@file.md` imports; its `GEMINI.md` is a thin `@./AGENTS.md` import. No filesystem symlinks are used.

`NeutralAgentPolicy` plus repository docs remain the internal source of truth; `AGENTS.md` is a generated rendering, not a handwritten policy source. Only `agents`, `claude`, and `gemini` are active exporters; `codex`, `opencode`, and `cursor` remain accepted export/sync targets that resolve to `AGENTS.md` for backward compatibility.

Legacy cleanup is conservative. `apk export --report-legacy` classifies obsolete files read-only; `apk export --cleanup-legacy` removes only files whose normalized content exactly matches the known legacy rendering. Any differing existing file is treated as customized and preserved. A filename alone is never proof.

Reason:

Generating a full second copy of common policy per harness multiplied drift and review surface. Current harnesses either consume `AGENTS.md` natively or offer a documented native import, so thin adapters preserve one source of truth without symlinks or duplication. Exact-content classification prevents accidental deletion of user-authored files.

Implementation and invariant:

`src/core/exporters/index.ts` holds the reduced registry, thin-adapter targets, compatibility aliases, and legacy classification/cleanup. `src/core/templates/exporters/agents.md.hbs` carries the full policy (including the worker contract); `claude.md.hbs` and `gemini.md.hbs` are thin imports. Init/adopt/export/sync/scanner/audit/lint derive from the same registry, so the canonical set cannot drift between surfaces.

## ADR-0041 - Task list sections accept bullet and numbered items

Status: accepted

Decision:

The shared task list parser accepts both `- ` bullet items and `N. ` numbered items for the same sections. Parsing normalizes either marker to a plain item; rendering emits bullet items. Only the `Steps` section keeps ordered-step semantics.

Reason:

Task contracts are authored in Markdown and sometimes use numbered acceptance criteria. The parser previously recognized only bullet markers, so numbered items were silently dropped when a claimed task was re-rendered, corrupting the execution contract.

Implementation and invariant:

`parseList` in `src/core/tasks/index.ts` filters and strips both markers. A round-trip regression parses numbered acceptance criteria, re-renders, and re-parses without losing item text. Steps remain parsed by the separate ordered parser.

## ADR-0042 - Resource detection is read-only and calibration is validated before explicit apply

Status: accepted

Decision:

Deterministic resource detection is read-only, bounded, secret-free, and vendor-neutral: `apk resources detect` merges declared resources, local harness markers, and the shared quality-capability detector, and reports a stable inventory fingerprint. Calibration emits a bounded `apk-calibration-v1` planner package for an external harness; the returned recommendation is advisory until `apk execution calibrate --recommendation` deterministically validates it, and it is written only on explicit `--apply`, updating only the generated `executionCalibration` field. User `resources`, `executionProfile`, `executionOverrides`, and `quality` remain distinct and are never rewritten. Saved calibration is stale when its inventory fingerprint changes.

Reason:

Detection must not read secrets, log in to providers, or mutate state, and an LLM planner must not silently reconfigure routing. Separating read-only detection, a recommendation, deterministic validation, and explicit apply preserves the human override boundary and the single completion gate.

Implementation and invariant:

`src/core/resources/detect.ts` performs local marker/quality detection only and reports occupancy, location, and sanitized endpoint references, omitting credential-shaped query/bearer/userinfo values. `src/core/execution/calibrate.ts` builds the package (including a deterministic strongest-planning-worker selection), validates protocol/profile/role/worker identity/free-capacity/role-capability/local-profile/assurance-level/budget and rejects secret-shaped values. Calibration assurance is advisory: the canonical task policy/gate clamps effective assurance, so calibration never imposes a global floor or lowers a low/medium policy. Apply reads the raw config once (failing closed on non-missing read/JSON errors) and merges only the `executionCalibration` key so user keys are preserved; identical effective calibration is idempotent and preserves `generatedAt`, while a real change records a new `generatedAt`. The config schema accepts an optional `executionCalibration` object. `apk execution explain` surfaces calibration provenance and staleness. No provider SDK, model runtime, secret manager, or remote executor is introduced.

## ADR-0043 - Worker attention is a semantic projection, not process monitoring

Status: accepted

Decision:

`apk attention` and `apk workers` are bounded projections over existing task, gate, review, policy, provenance, resource, and issued work-session records. `apk workers` resolves `ready`/`busy`/`unknown`/`unavailable` from declared availability/capacity/occupancy together with canonical `apk-worker-v1` sessions: an activated run for an open task is `busy` and binds the proven `taskId`/`runId`, an unactivated or orphaned run is `unknown` plus a bounded diagnostic, a malformed session identity is `unknown`, a completed/canceled task does not hold a slot, and a resource with no conflicting canonical run is `ready`. `apk attention` emits a deterministic priority-ordered queue with task, state, owner, reason, blockers, assurance, review budget, and next action. Neither polls processes nor claims live PID/token/terminal/SSH state; machine-readable output stays runtime-neutral.

Reason:

Attention must remain meaningful without an external runtime and must not fabricate live-process knowledge APK cannot prove. Reusing canonical status/gate/policy keeps one source of truth and avoids a second state store, daemon, or scheduler.

Implementation and invariant:

`src/core/status/attention.ts` builds both views from `summarizeStatus`, `resolveTaskPolicy`, and `listWorkerSessions`; `src/core/work/session.ts` enumerates issued sessions without requiring a full package round-trip so malformed/incomplete sessions become diagnostics rather than free capacity. `src/cli/commands/attention.ts` and `workers.ts` expose human/JSON output with bounded `capabilities`, effective/declared occupancy, `remainingSlots`, and a proven current task/run only when exactly one active session exists. An external runtime owns PTY, persistent shells, detach/reattach, process lifetime, remote connectivity, and operator navigation (ADR-0039).

## ADR-0044 - Isolated parallel workspaces are safe Git worktree lifecycle only

Status: accepted

Decision:

`apk workspaces` provides an optional, repository-local APK-owned Git worktree lifecycle for parallel top-level workers. A workspace record binds `taskId`, optional `runId`, optional `resourceId`, branch, normalized absolute worktree path, a hashed `worktreeId`/`repositoryId`, baseline and candidate revisions, and a random ownership `marker`; runtime records live under `.agentic/workspaces/` and worktrees default under the gitignored `.apk-workspaces/` area. The default single-worktree workflow is unchanged when no workspace is selected.

Reason:

Concurrent mutable tasks in one working tree break baseline attribution. Native Git worktrees isolate changes without a custom VCS, but destructive cleanup of a worktree is dangerous, so creation and removal must prove ownership before mutation. A global workspace database would contradict the repository-local, provenance-first design.

Implementation and invariant:

`src/core/workspaces/index.ts` resolves the real repository root and real (or nearest-existing) absolute target path, rejects repository-root targets, path escape, symlink/`..` tricks, non-segment names, existing paths, registered worktrees, and APK marker/record collisions before running `git worktree add -b`. It writes the ownership marker into the worktree's Git administrative directory (never the main repository) and the record into `.agentic/workspaces/`. `assessWorkspaceSafety` requires agreement between the record, marker (including `runId`/`resourceId`), Git worktree registration, registered branch (detached refused), contained real path, worktree identity/hash, repository identity, task/run binding, and a clean Git status; mismatch yields `foreign`/`unsafe`/`unknown`/`ambiguous` and refuses cleanup. `assessWorkspaceRun` reuses `listWorkerSessions` plus task state: an activated run is `active` only while its task is open, a done/canceled task makes it `terminal`, and an unreadable or malformed session fails closed to `unknown`. `removeWorkspace` is dry-run by default and requires `--apply`; it never deletes a repository root, user/foreign worktree, dirty or unmerged worktree, open active-run workspace, unknown lifecycle, path outside the allowed area, or malformed metadata, and removes stale metadata only when Git has no registration. `apk status` surfaces bounded non-safe workspace diagnostics and `apk task provenance` lists bounded workspace bindings without absolute paths. APK does not start a PTY, SSH, terminal multiplexer, process supervisor, scheduler, automatic merge, or remote executor; an external runtime may open an APK-managed worktree path as a cwd (ADR-0039).

## ADR-0045 - Current calibration participates in routing; task policy stays authoritative

Status: accepted

Decision:

`apk execution explain` merges configuration deterministically: built-in default profile -> authored `executionProfile` -> current validated calibration -> authored `executionOverrides` -> explicit CLI override -> canonical safety/policy validation. A calibration recommendation participates only when its saved `inventoryFingerprint` equals the freshly recomputed inventory fingerprint (`current`); a `stale` calibration is reported in explain output but never influences the effective profile or route. Calibration profile overrides the authored profile but not the CLI `--profile`; a calibration route target is used only when the named worker passes the same capability/availability/capacity/profile validation as any other candidate, otherwise the deterministic resolver is used and the rejection is reported. Calibration `assuranceMinimum` is a raise-only preference: effective assurance is `max(canonical task requirement, calibration preference)` using the existing ranking, so calibration can raise but never lower canonical policy. Calibration budgets remain informational; the canonical review budget and completion gate are never weakened.

Reason:

Prior to this decision, calibration was only saved and displayed, so the documented precedence was inaccurate and `--apply` had no effect on routing. Routing must reflect saved recommendations without letting an external planner weaken task policy, assurance, or the completion gate.

Implementation and invariant:

`src/core/execution/index.ts` exposes `resolveExecutionRoute` with `profileSource`, `routeSource`, and a bounded `ExecutionCalibrationInfluence`; `resolveAssurancePlan` clamps `assuranceFloor` upward against the canonical requirement and reports `canonicalRequired`/`calibrationPreference`. `src/cli/commands/execution.ts` computes calibration status from `detectResourceInventory`, ignores stale calibration, applies the precedence above, and emits effective sources plus the exact saved recommendation (`savedCalibration`). No provider SDK, model runtime, scheduler, daemon, remote executor, or AI-Herdr integration is introduced.

## ADR-0046 - Workspace provenance proves canonical run/resource binding and calibration sentinels execute

Status: accepted

Decision:

Workspace provenance is proven, not caller-asserted. `apk workspaces create --run` resolves the canonical `apk-worker-v1` session through a single shared `resolveCanonicalRunBinding` helper and refuses before any mutation when the session is missing, malformed, unreadable, belongs to another task, or (when `--resource` is supplied) names a different resource. `--resource` requires `--run` because a declared planned resource without a run cannot be re-validated later. Cleanup re-resolves the same binding and fails closed to `unknown` when the record's `resourceId` no longer equals the canonical session resource.

Calibration sentinels execute with explicit, bounded semantics. A current `wait` yields a calibration-sourced `wait`/`wait` route and a current `needs-human` yields `needs-human`/`manual`; both set `routeSource=calibration` and `routeApplied=true` and are outranked by an explicit CLI or authored override. A current `deterministic` sentinel applies only where canonical semantics already select the deterministic lane (mechanical `verification`, or `review` not required by policy); on any role that requires semantic work it is refused with `routeApplied=false` and the canonical resolver/policy decides, so calibration can never bypass required review or assurance. Stale calibration contributes nothing.

Reason:

Workspaces previously trusted a syntactically valid `runId` and an existing configured `resourceId` without proving the canonical session relationship, so a caller could bind a workspace to a run or resource it did not own, and cleanup could not detect later divergence. Calibration sentinels were accepted by the schema but silently downgraded to advisory, so the documented semantics did not match effective routing.

Implementation and invariant:

`src/core/work/session.ts` exposes `resolveCanonicalRunBinding` over the existing `listWorkerSessions` primitive with no second state store. `src/core/workspaces/index.ts` calls it before `git worktree add` and from `assessWorkspaceRun` during cleanup. `src/core/execution/index.ts` applies sentinel outcomes in `resolveExecutionRoute` after override precedence and never lowers canonical assurance; `renderExecutionRoute` reports the recommendation, status, and applied flag. No provider SDK, model runtime, scheduler, daemon, PTY, SSH, remote executor, or Herdr integration is introduced.

## ADR-0047 - Workspace create captures canonical resource identity and sentinels pause deterministic lanes

Status: accepted

Decision:

When a workspace is created with `--run`, the matched canonical session's own `resourceId` is persisted onto the workspace record and ownership marker even when `--resource` is omitted; an explicit `--resource` still requires an exact canonical match and a legacy resource-less session yields no resource binding (nothing is invented). Cleanup keeps re-validating the persisted resource against the canonical session and fails closed on divergence.

Calibration `wait` and `needs-human` are conservative and apply to any otherwise-executable current-calibration lane, including canonically deterministic lanes such as mechanical verification, because they only prevent automatic execution. Canonical safety/policy (unavailable or budget-exhausted assurance) still returns first and is authoritative. The `deterministic` sentinel remains restricted to canonically deterministic lanes and is refused elsewhere. Route selection distinguishes hard and soft overrides: an explicit `resourceId` selection outranks calibration, while `preferLocation`/`preferCostClass` only affect resolver ordering and do not defeat `wait`/`needs-human`.

Reason:

Run-only workspace creation lost the proven canonical `resourceId`, leaving resource-level provenance unrecorded even though the session carried it. Separately, `deterministicRoute()` returned before sentinel handling, so a documented `wait`/`needs-human` recommendation on verification silently produced a deterministic route; the code and contract were inconsistent. Broad "authored executionOverrides outrank calibration" wording also overstated soft preferences.

Implementation and invariant:

`src/core/workspaces/index.ts` derives `effectiveResourceId = options.resourceId ?? binding.resourceId` and writes it to both the record and marker. `src/core/execution/index.ts` computes `deterministic` and canonical assurance first, then applies current-calibration `wait`/`needs-human` when no hard `resourceId` override is present, and only then returns the deterministic lane or selects a worker. `src/cli/commands/workspaces.ts` documents that `--resource` requires `--run` and `--run` captures canonical resource identity. No Herdr, PTY, SSH, provider SDK, scheduler, daemon, remote executor, or new resource architecture is introduced.

## ADR-0048 - Legacy review fields project from canonical assurance

Status: accepted

Decision:

`resolveTaskPolicy` derives the compatibility `independentReview`/`reviewLevel` fields from the final canonical assurance level instead of from risk directly. `none` and `self-check` require no independent semantic review; `fresh-context` requires a separate isolated reviewer projected as `lightweight`; `independent` and `diverse` require independent review. Assurance escalation triggers evaluate the effective policy tags (including type-derived tags), so `type: async-worker` earns the same `concurrency-async` escalation as an explicit `async` tag. Built-in tag rules contribute evidence categories only; a custom tag rule that sets `independentReview` or `reviewLevel` acts as a raise-only assurance floor and can never lower the canonical requirement. Calibration remains a raise-only preference and cannot create a semantic review lane for a task whose canonical assurance is `none`/`self-check`.

Reason:

Medium risk previously produced `independentReview: true` with `reviewLevel: lightweight` while canonical assurance said `self-check`. That competing projection made ordinary medium tasks enter a separate semantic-review lifecycle, blocked `apk done` on a review record, and could spend constrained scarce-frontier review capacity, contradicting the resource-aware design.

Implementation and invariant:

`src/core/tasks/policy.ts` exposes `reviewProjection` and `assuranceFloorForRule`; `assuranceTriggers` reads `policyTags(task)`. Gate, `apk done`, `apk work`, `apk status`, and `apk attention` keep consuming `requirements.independentReview` as the single review requirement, so they now agree with canonical assurance. No provider SDK, model runtime, scheduler, daemon, PTY, SSH, remote executor, or Herdr integration is introduced.

## ADR-0049 - Git tags ship a runnable dist and install-time build hooks are removed

Status: accepted

Decision:

Agentic Project Kit distributes through Git tags, so each tag must contain a runnable package. The built `dist/` is committed, `dist/` is removed from `.gitignore`, and the `prepare` script is removed. No `prepare`, `postinstall`, or `install` build hook remains; Husky is developer tooling installed with `pnpm setup:dev`. CI builds the source and fails when the committed `dist/` is stale or missing.

Reason:

v0.4.1 was installable only after configuring `onlyBuiltDependencies`/`allowBuilds`: pnpm 10 refuses to run a git dependency's `prepare` build script, so `pnpm add -D git+ssh://...#v0.4.1` failed in a clean repository. Coupling install correctness to package-manager lifecycle differences and consumer allowlists is fragile. A Git tag that already contains the executable is simpler and portable, and mirrors the `files`/`bin` packaging already used for npm packs.

Implementation and invariant:

`.gitignore` no longer ignores `dist/`; `package.json` exposes `build` and `setup:dev` but no install lifecycle build hook; `.github/workflows/quality.yml` runs `pnpm build` and rejects any working-tree or untracked drift under `dist/`. The fresh-store install acceptance test proves a brand-new pnpm store installs `#v0.4.2` with no allowlist and starts the built CLI. No provider SDK, model runtime, scheduler, daemon, PTY, SSH, remote executor, or Herdr integration is introduced.

## ADR-0050 - Successful tasks require safe commit hygiene, not APK auto-commit

Status: accepted

Decision:

A successfully completed task must not be handed back with task-owned implementation/fix changes left uncommitted. The rule lives in the canonical neutral policy (`DEFAULT_AGENT_POLICY.taskRules` in `src/core/exporters/index.ts`) and is rendered into `AGENTS.md`; APK itself never runs `git commit`, `git add`, `git push`, or `git rm`. Agents must stage only task-attributed files, must never use `git add -A`/`git add .` to absorb unrelated or pre-existing dirty state, must not create an empty commit, must report the resulting commit SHA(s), and must surface commit failure instead of claiming a clean handoff. Blocked, released-unfinished, canceled, or failed tasks do not require a completion commit.

Reason:

The canonical generated workflow required claim/verify/review/gate/done but never a Git commit, while the worker contract only mentioned `commitIds` "when available". Agents therefore legitimately completed tasks with dirty repositories, so approved work could be lost and task provenance could not point at an immutable candidate. Leaving commit policy to individual agents produced inconsistent, sometimes unsafe staging.

Implementation and invariant:

`DEFAULT_AGENT_POLICY.taskRules` carries the hygiene rules and `apk sync` regenerates `AGENTS.md`; renderer and sync regression tests assert the rule is present and drift-free. Candidate and worktree identity use the normalized task contract and material scoped file contents; the exact HEAD remains in evidence for audit but does not by itself stale identical candidate content. Task state/owner/notes, APK bookkeeping, and `docs/progress.md` are excluded lifecycle inputs, while task-contract, implementation, test, and plan changes remain identity-bearing. Terminal `apk done` bookkeeping remains excluded workflow state. No Git transaction manager, auto-push, daemon, branch-protection change, squash/amend policy, or provider integration is introduced.

Candidate discovery includes staged index paths even when the worktree matches the claim baseline. Capture compares staged task-contract semantics with the worktree contract, rejects staged material content or mode drift and checks Git entry type and executable mode independently of `core.filemode`. Lifecycle-only task edits may differ in the index only when their normalized contract still matches; ambiguous, unmerged, or mode-divergent material entries fail closed. Exact HEAD remains attached to the evidence as provenance, not as a freshness input.

## ADR-0051 - One authoritative scope baseline per unfinished task lifecycle

Status: accepted

Decision:

The authoritative scope baseline for an unfinished task is the earliest `claim` record in `.agentic/task-baselines.jsonl`, not the newest. `release` and `block` append handoff snapshots (HEAD and dirty fingerprints); a reclaim appends a new `claim` marker so the transition is visible, but `readTaskBaseline` always returns the earliest claim. When it detects a reclaim, it resolves lineage: a commit range that advanced past the authoritative HEAD without a matching handoff, or working-tree changes that appeared since the handoff, marks the baseline `intervening`, and scope comparison fails closed with an explicit diagnostic. Legacy files with multiple unphased claim records select the earliest claim deterministically.

Reason:

v0.4.2 captured a fresh baseline on every claim and `readTaskBaseline` selected the latest, so `claim -> out-of-scope change -> verify FAIL -> release -> reclaim -> verify PASS` laundered the out-of-scope change into `preExistingFiles`, and a committed violation disappeared behind the advanced HEAD. The ResLedger dogfood exercised exactly this sequence. Selecting the latest baseline was the root cause; always using the earliest would instead blindly attribute unrelated repository advancement to the task, so neither naive rule is safe.

Implementation and invariant:

`src/core/tasks/index.ts` adds `phase`, `ensureTaskBaseline`, `recordTaskHandoff`, and lineage resolution in `readTaskBaseline`; `src/core/tasks/workflow.ts` records `claim` and `release`/`block` phases. `captureTaskScope` sets `comparisonKnown=false` (blocking verify/gate/review/dogfood) when a Git baseline is `intervening` or `unresolved`. Legitimate pre-claim dirty files stay `preExistingFiles`, ownership transfer preserves the authoritative `baselineId`, and candidate/evidence freshness is unchanged. No provenance subsystem, migration framework, force bypass, or new dependency is introduced.

## ADR-0052 - Hosted CI evidence is distinct from local verification

Status: accepted

Decision:

`environment: ci` denotes an external CI environment. A local `apk task verify` may execute such a check as a local diagnostic, but its record is typed `automated-test`, is never gate-eligible, and never carries the `ci` evidence type. The authoritative hosted outcome is recorded explicitly with `apk task verify --record --check <id> --result pass|fail --evidence <bounded reference>`, which appends a candidate-bound, gate-eligible `ci` record under a registered owner. A required `environment: ci` check declares the `ci` evidence category (`report` > `live` > `manual` > `ci` precedence). A later local diagnostic cannot shadow a current hosted `ci` PASS, and a candidate change makes the hosted record stale normally. No GitHub/GitLab/vendor API or CI-service dependency is introduced.

Reason:

`verificationEvidenceType` typed a local run of an `environment: ci` check as `ci` and marked it gate-eligible, so `apk task verify` could manufacture hosted-CI proof without any external run. That conflated local command success with an externally observed CI result and let the completion gate accept evidence it should not.

Implementation and invariant:

`src/core/tasks/index.ts` makes `verificationEvidenceType(check, externallyObserved)` map local `ci` runs to `automated-test` and uses `isHostedCiCheck` to force `gateEligible === false` for local hosted-ci diagnostics while leaving report/live/manual checks unchanged; `recordManualVerification` accepts `environment: ci` and records type `ci`. `src/core/tasks/policy.ts` declares the `ci` category for required `environment: ci` checks. Candidate-bound freshness, append-only evidence, and the per-check gate remain unchanged.

## ADR-0053 - Canonical APK operational ignore contract is generated by init and adopt

Status: accepted

Decision:

`apk init` and `apk adopt` additively append the canonical APK-owned operational/generated ignore entries to `.gitignore` and surface tracked runtime state as a read-only warning. The canonical workspace base is `.apk-workspaces/`; `.apk-worktrees/` is never generated. Generated rules are limited to APK runtime state and generated reports, never the host repository's own build, environment, or package-manager ignores. APK never runs `git rm --cached`, deletes files, or mutates the index.

Reason:

Downstream repos had to reconstruct APK's ignore rules manually, which was error-prone: ResLedger tracked `.agentic/agents/*.json` and `.agentic/runs/*.jsonl` and omitted `.apk-workspaces/`, while translator-agent exposed a stale `.apk-worktrees/` name. Requiring integration agents to hand-author ignore rules also risked clobbering user `.gitignore` content.

Implementation and invariant:

`src/core/init/index.ts` owns `APK_OPERATIONAL_IGNORE_ENTRIES`, `renderApkGitignoreUpdate`, `planApkGitignore`, `ensureApkGitignore`, and `detectTrackedApkOperationalPaths`; `src/core/docs/adopt.ts` includes the ignore change in plans/results and `src/cli/commands/{init,adopt}.ts` print the bounded warning. Existing `.gitignore` bytes are preserved and missing entries appended with the detected EOL; repeated runs are unchanged. No general-purpose `.gitignore` parser, formatter, index mutation, or unrelated development ignore is introduced.

## ADR-0054 - Context discovery delegates ignore semantics to Git and keeps required context

Status: accepted

Decision:

Budgeted context and prompt discovery prefer Git's canonical repository view (`git ls-files --cached --others --exclude-standard`) instead of a custom `.gitignore` parser, falling back to the existing bounded filesystem walk when Git is unavailable. `.agentic/config.json` gains an optional `contextExcludes` array (also accepted per call as `excludePaths`) as an additive exclusion layer. Git and configured exclusions only remove discovery candidates; required and explicitly named task context is always retained.

Reason:

Ignored runtime state could become a context candidate and large ignored directories were walked. A partial hand-written `.gitignore` parser would be incorrect for nested rules, negation, and CRLF, while a full glob engine or indexing subsystem is out of scope. Git already implements the authoritative semantics locally, with no new dependency or network coupling.

Implementation and invariant:

`src/core/docs/context.ts` adds `listRepositoryFiles` (Git-native with filesystem fallback), `matchesConfiguredExcludes`, and configured-exclusion resolution through `readAgenticConfigFile`; `src/core/config/types.ts`/`schema.ts` add and validate `contextExcludes`. Selection order, unit accounting, repository immutability, and the rule that required/explicit context wins are preserved. No custom `.gitignore` parser, glob engine, indexing subsystem, persistent context database, cache architecture, or network service is introduced.

## ADR-0055 - Clean-checkout lint does not fail unverifiable task owners

Status: accepted

Decision:

`apk lint` only treats an unregistered `doing`/`review` task owner as a hard error when a local agent registry is present. Agent registry state lives in untracked `.agentic/agents/`; a clean checkout (for example the CI runner) legitimately has no local registry, so an active task's owner cannot be verified there. In that case the linter emits a bounded `owner-unverified` warning instead of `owner-unregistered`. When any local agents are registered, an unknown owner remains an error and `state-owner-mismatch` is unchanged.

Reason:

The exact-SHA hosted CI failed at `node dist/cli/index.js lint --json` for the v0.4.3 release candidate: the committed `chore(release)` task was `doing` with a registered owner, but the clean checkout had no untracked `.agentic/agents` records, producing a false `owner-unregistered` error. Committing runtime agent state would violate the canonical operational-ignore contract.

Implementation and invariant:

`src/core/audit/lint.ts` passes `registeredAgents.size > 0` into `lintTaskStateOwner` and downgrades only the missing-registry case. Repositories with a real local registry still fail closed on a genuinely unregistered owner.

## ADR-0056 - Bounded lifecycle reason storage is separate from presentation width

Status: accepted

Decision:

Authoritative lifecycle transition reasons are stored with an explicit 2048-character bound, while compact displays stay at 160 characters and append `…` when truncated. Both task Notes and the run-log `reason` field keep the bounded full reason; normalization stays a single whitespace-collapsed line, and truncation never splits a UTF-16 surrogate pair. Storage is bounded, not unlimited, and presentation truncation never replaces the stored value.

Reason:

The previous code truncated transition reasons to 160 characters at storage time in both `src/core/tasks/workflow.ts` and `src/core/agents/index.ts`, so an actionable blocker such as a review-budget exhaustion message was permanently lost from task Markdown and the runtime run log. That is data loss, not a display choice.

Implementation and invariant:

`src/core/agents/index.ts` exports `REASON_STORAGE_LIMIT` (2048), `REASON_DISPLAY_LIMIT` (160), `normalizeReasonText`, and `summarizeReasonText`; `appendRunLog` and `appendReason` store the bounded full reason, and `src/core/status/index.ts` bounds only the rendered summary. No new storage subsystem, byte slicing, external persistence, or multiline blocker document is introduced.

## ADR-0057 - Non-Node repositories keep repository-local APK pinning; tooling semantics stay distinct

Status: accepted

Decision:

Keep the current repository-local root `package.json` + pnpm model as the supported/default APK installation path for non-Node application repositories. APK-owned Node tooling must never, by itself, imply that the application stack is Node.js. Scanner/project-map/audit semantics should distinguish application/runtime evidence from development/control-plane tooling evidence while preserving legitimate mixed repositories.

Do not introduce an isolated tooling layout, global APK binary, custom launcher/cache/updater, standalone binary matrix, container default, or per-language wrapper ecosystem without new measured evidence that the current installation mechanism itself is materially harmful.

Reason:

`translator-agent` is a Python application whose root Node manifest explicitly exists for APK tooling and pins v0.4.2; ResLedger is a Go application whose root manifest pins APK v0.4.3 and composes repository-development commands. Tasks 0112 and 0122 show that the observed failures are semantic/readiness inference defects, while Tasks 0056, 0110 and 0118 establish useful project-local versioning and self-contained Git-tag installation guarantees. Alternative distribution models add launcher, version-drift, platform-artifact, signing, cache, migration, or multi-ecosystem maintenance cost without solving a demonstrated install failure.

Reference:

Task 0125 and `docs/research/non-node-apk-installation-and-distribution.md`.

## ADR-0058 - APK upgrades are agent-driven compositions of deterministic primitives

Status: accepted

Decision:

Repository-specific APK upgrades are performed by an external agent/operator using existing deterministic APK primitives plus the host repository's package manager. Do not add a monolithic imperative `apk upgrade` command. The preferred first follow-up is a reusable manually invoked upgrade instruction/skill that performs inspect -> bounded plan -> reproducible pin/lock migration -> applicable adopt/compatibility -> canonical sync/ownership handling -> doctor/lint/audit -> host quality -> final diff/provenance review.

A new APK CLI surface is justified only by a concrete repeated dogfood information gap. The strongest permissible candidate is a read-only declared/locked/installed/release/config compatibility report; it must not mutate dependencies, rewrite customized policy, reset task baselines, rebind evidence, auto-commit, or own provider/runtime execution.

Reason:

ResLedger Task 0032 proves that a bounded v0.4.2 -> v0.4.3 tooling migration can use repository pin/lock changes plus existing APK and host-project checks while preserving product code and task history. It also demonstrates that a tooling commit can affect active-task attribution, which a universal upgrade command cannot safely erase. Existing adopt, sync/export ownership, doctor/lint/audit, evidence/provenance and release primitives already cover the deterministic facts APK should own; repository-specific customization, package mutation, active work and host validation remain reasoning boundaries for the agent/operator.

Reference:

Task 0126 and `docs/engineering/apk-upgrade-workflow.md`.

## ADR-0059 - Human decisions are first-class, operator-asserted, candidate-bound records for review-budget exhaustion

Status: accepted

Exhausting the bounded semantic-review budget blocked downstream tasks with no canonical way to record an operator outcome. Add a first-class append-only `human-decision` evidence type with a bounded decision vocabulary (`accept-current`, `grant-review-passes`, `changes-required`; routed `cancel`), an explicit `actor` distinct from the recording agent, and an honest `operator-asserted` trust model.

Decisions are candidate-bound through the existing evidence subject/freshness primitive; a decision for one candidate is stale for another. Gate correctness consumes structured review/budget/decision state (not blocker text) and `accept-current` removes only the `review-budget-exhausted` condition; deterministic verification, scope, dependency, evidence, diverse-assurance, and owner-as-reviewer blockers remain typed hard blockers. Review-budget extension is additive (1-2 passes per grant, +2 per candidate cap) without resetting history; `accept-current` supersedes an earlier grant. Scope expansion: `src/core/exporters/index.ts` was added to the task's allowed files so the generated canonical agent policy explicitly forbids agent self-authorization of human decisions.

Non-goals: no generic force completion, no user-account/authentication system, no cryptographic human verification claims, no coupling to platform approvals, no automatic fallback decisions.

Reference:

Task 0119.

## ADR-0060 - Candidate and completion bookkeeping commits are two normal commits; amend is forbidden after evidence binding

Status: accepted

`apk done` writes tracked task Markdown, so a completed task legitimately leaves a lifecycle-only dirty tracked file after the reviewed candidate commit. Document the canonical lifecycle as implementation/fix work -> candidate commit -> verify -> review -> gate -> `apk done` -> completion/bookkeeping commit when tracked content changed. The bookkeeping commit is lifecycle-only, never another implementation commit, and the candidate commit must never be amended, rebased, or squashed after candidate-bound evidence or provenance references its SHA. APK promises neither one-task-one-commit nor auto-commit; both SHAs are reportable, unrelated dirty state stays excluded, and an immutable tracked-task-contract plus runtime lifecycle state remains a documented future design possibility only (ADR-0057/0060, Task 0121).

Reference:

Task 0121.

## ADR-0061 - Test readiness findings follow detected test capability, not test-directory layout

Status: accepted

The audit reported `tests: detected` and `Top-level test directory not detected.` simultaneously, because readiness used `package.json exists + tests/ absent` while detection used scripts/config markers. Reconcile at the audit layer (the generic invariant, no Go-only suppression): audit runs quality detection first, and the top-level-directory readiness info is emitted only when no test capability is detected. Go modules gain bounded native test evidence: tracked `*_test.go` files via `git ls-files` with a bounded (two-level, 512-directory, vendor/`.git`/generated-skipping) filesystem fallback. `package.json` alone stays non-proving for Node application semantics (ADR-0057): tooling-only repositories without any credible test evidence still report the readiness info. The Project Map keeps truthful `Test directories: none` inventory; inventory alone never counts as missing readiness.

Reference:

Task 0122.

## ADR-0062 - Concise normal prose is the default communication style; caveman is explicit opt-in (supersedes ADR-0006)

Status: accepted

APK no longer defaults to the caveman style. `DEFAULT_CONFIG.agentStyle` and `DEFAULT_AGENT_POLICY.defaultStyle` are `normal`: concise, readable sentences that preserve material reasons, limitations, and uncertainty. Caveman remains available in two documented ways: an explicitly named human request for a session (transient; APK never persists it from a conversational request) and a deliberate persisted `agentStyle: caveman` rendered config-aware by export/sync. Availability/installation of an external caveman skill is separate and user-controlled; APK installs nothing. Generic brevity or token-efficiency requests, task complexity, or an installed skill never constitute caveman authorization, and caveman wording makes no universal token-saving or hidden-reasoning claims. Legacy repositories with an autogenerated `agentStyle: caveman` keep the stored value (it is schema-valid and honored) because an old default cannot prove human consent; reset is an explicit user switch to `normal` plus the existing export/sync flow. This repository's own config now uses `normal`. ADR-0006 remains preserved with its original rationale and is superseded by this decision.

Reference:

Task 0124 (original task contract, canceled); Task 0136 (validated supersession).

## ADR-0063 - The task-grill instruction is an optional, manually invoked packaged asset outside common policy

Status: accepted

APK ships `apk-task-grill` as a plain Markdown instruction asset at
`src/core/templates/skills/apk-task-grill/SKILL.md.hbs`. The existing recursive `.hbs` asset copier
(`scripts/copy-template-assets.mjs`) preserves the nested path into
`dist/core/templates/skills/apk-task-grill/SKILL.md.hbs`, and the package `files: [dist, README.md]`
rule ships it. The asset is copied as-is for explicit loading, not rendered through the neutral
policy pipeline. It clarifies one existing task contract before implementation using existing
context/task interfaces (`apk context`, task Context files, `apk task deps`, optional
`apk suggest-context`) and stops before implementation.

It is invoked only by an explicit human request naming a task; it never auto-activates, adds no CLI
command, exporter, native installer, provider/model runtime, worker role, lifecycle state, evidence
schema, or completion gate, and is never embedded into the always-active common policy. Task or
documentation writes require an explicit, bounded, human-approved proposal. This establishes the
packaged-skill convention (asset plus documented manual discovery) that later optional skills can
reuse without a skill registry.

Reference:

Task 0123.

## ADR-0064 - The milestone semantic audit is an optional, manually invoked packaged asset that never rewrites history

Status: accepted

APK ships `apk-milestone-semantic-audit` as a plain Markdown instruction asset at
`src/core/templates/skills/apk-milestone-semantic-audit/SKILL.md.hbs`, copied by the existing
recursive `.hbs` asset copier into `dist/core/templates/skills/apk-milestone-semantic-audit/SKILL.md.hbs`
and shipped by the package `files` rule. It is an optional, explicitly invoked cross-contract
analysis of a finite set of completed tasks or a completed milestone portion, distinct from task
grill (one task before implementation) and per-task review (authoritative for its own contract).

It resolves a visible completed-task selection, inspects only bounded context, and returns
bounded findings with references, concrete counterexamples, confidence, coverage, and proposed
corrective contracts. It never auto-activates and adds no CLI command, exporter, native
installer, provider/model runtime, worker role, lifecycle state, evidence schema, or mandatory
release/completion gate. It writes nothing before explicit human approval of a concrete
proposal; approved follow-ups use fresh IDs under normal graph/ownership rules. It never rewrites
or mutates historical done contracts or evidence, reopens completed work, or fixes
product/runtime code. This reuses the packaged-skill convention established by ADR-0063.

Reference:

Task 0127.

## ADR-0065 - Go test discovery uses canonical Git inventory and never falls back to an ignore-unaware walk in Git repositories

Status: accepted

Go test evidence (entry condition `go.mod`) is detected from canonical Git inventory
(`git ls-files --cached --others --exclude-standard`) filtered to `*_test.go` and excluding
`.git`, `vendor`, `node_modules`, and generated/heavy directories. This honors `.gitignore`
(root and nested rules, negation) and rediscoveries genuine non-ignored untracked tests as
repository content. A successful Git result is authoritative even when empty, so a Git
repository never falls through to the bounded filesystem walk. The bounded depth <= 2,
512-directory, skip-aware fallback is used only when Git discovery fails (a non-Git directory).
This corrects Task 0122's behavior, where an empty tracked listing triggered an ignore-unaware
fallback that could count gitignored tests as test capability. `src/core/quality/quality.test.ts`
is now part of the executed `pnpm test` suite so these regressions run in quality/CI.

Reference:

Task 0135.

## ADR-0066 - Bugfix task contracts use repro-first guidance with honest best-effort limits

Status: accepted

The `bugfix` typed template's declarative defaults now order a failing-signal attempt before implementation changes, economical minimization, competing hypotheses kept distinct from proven root cause, bounded instrumentation, the smallest safe fix, and practical regression protection. For flaky, UI-only, provider-dependent, or locally impractical defects, a captured observation with environment, attempts, and explicit limits may replace a red automated test. This is template guidance only: it adds no debugging subsystem, evidence schema, assurance or lifecycle gate, mandatory instrumentation, or forced automated red test, and it preserves explicit template overrides and historical task contracts.

Reference:

Task 0128.

## ADR-0067 - Task-split decomposition is an optional packaged asset that previews vertical slices before approved canonical creation

Status: accepted

APK ships `apk-task-split` as plain Markdown at `src/core/templates/skills/apk-task-split/SKILL.md.hbs`,
copied into the package payload by the existing recursive `.hbs` asset copier. It turns an
explicitly named large task, spec/design input, approved grill output, or planning target into a
proposal of small tracer-bullet vertical slices with observable outcomes, narrow paths, bounded
context, acceptance/verification/evidence, and a dependency DAG. It inspects existing
task/dependency/context truth first, writes nothing before explicit human approval, and only then creates
only accepted contracts through canonical task creation and graph validation with real IDs. It
never auto-decomposes, mutates a parent's lifecycle, rewrites history, or implements product
code, and it adds no CLI, orchestration runtime, state machine, or model requirement. Grill
(clarify one task) and split (decompose a target) remain separate optional tools.

Reference:

Task 0129.

## ADR-0068 - One prepared review presents Spec correctness and Engineering quality axes with a conservative Overall outcome

Status: accepted

The canonical independent-review prompt presents two explicit axes inside one prepared run: Spec
correctness and Engineering quality. Reviewers label findings with the axis they concern, disclose
coverage limits, and submit one conservative Overall outcome: if either axis requires changes or
fails, the Overall outcome cannot be pass. This is prompt/result presentation guidance only. There
is no per-axis evidence field, second review store or gate, new selector, assurance minimum, or
automatic second model call, and finding text is never parsed to decide gate semantics. Legacy
unlabelled findings and valid empty passing findings remain readable, and standalone and
worker-origin reviews share the same prepared candidate, registered-reviewer separation,
freshness, and existing assurance/budgets.

Reference:

Task 0130.

## ADR-0069 - APK lint exposes advisory context-hygiene estimates and never gates on instruction size

Status: accepted

`apk lint` (human and JSON) additionally reports bounded, read-only advisory context estimates
using the canonical unit `ceil(UTF-8 bytes / 4)`: canonical always-loaded instructions,
task-contract files, unique required context, and selected relevant/optional context. Each
normalized selected source is counted once for the initial-load total, with explicit overlap,
missing, and unavailable values. It also emits deliberately conservative deterministic hygiene
findings (exact repeated command lines, repeated normalized context references, generated legacy
full-policy copies, and decidable missing references) that are always `info`/warning-only. They
never set `hasErrors`, fail `done`, lower assurance, add evidence, mutate files, or impose a
universal size limit; structural/generated-drift errors keep their severity, and totals never
claim real model/harness token use. No LLM, fuzzy semantic similarity, config threshold, or
auto-cleanup is introduced.

Reference:

Task 0131.

## ADR-0070 - The prototype instruction is an optional bounded throwaway experiment asset

Status: accepted

APK ships `apk-prototype` as plain Markdown at `src/core/templates/skills/apk-prototype/SKILL.md.hbs`,
copied into the package payload by the existing recursive `.hbs` asset copier. It runs one small,
explicitly human-authorized, bounded throwaway experiment for a feasibility question: it inspects
repository truth first, states the question, observation, finite time/cost/context and
temporary-path bounds and stop conditions, keeps the experiment isolated, and reports observations
and supported/refuted hypotheses separately from production design and unknowns. It never promotes
prototype code, changes root dependencies/config, runs live migrations/workers, or becomes
production verification or gate evidence; cleanup touches only proven experiment-owned artifacts.
Durable architecture/docs/task changes require an explicit human-approved proposal, and future
production work follows its own ordinary task/verification. No CLI, runtime, state store, or
mandatory spike is added.

Reference:

Task 0132.

## ADR-0071 - The project grill is an optional, manually invoked packaged asset for project/milestone/subsystem direction

Status: accepted

APK ships `apk-project-grill` as plain Markdown at
`src/core/templates/skills/apk-project-grill/SKILL.md.hbs`, copied into the package payload by the
existing recursive `.hbs` asset copier. It is a repository-grounded design checkpoint for a whole
project, the current milestone, or one bounded subsystem/topic, usable both at project start and
as a repeated checkpoint/re-grill. It resolves the requested scope, reads canonical project truth
with bounded context through existing APK primitives (`apk status`, `apk tasks`, `apk task deps`,
`apk context`, `apk suggest-context`) rather than a new scanner, asks one high-impact question at
a time, and challenges stale or inconsistent assumptions while labeling every point as evidence,
inference, hypothesis, or human preference. A re-grill distinguishes intentional evolution,
validated learning, accidental drift, unresolved contradiction, stale assumption, and acceptable
tradeoff instead of treating any plan difference as an error.

It writes nothing before explicit human approval of a concrete bounded proposal; silence and
model-generated answers are not approval. Approved decisions go to discovered canonical owners
(project/scope, architecture, domain, security, decisions, roadmap/planning, task contracts),
never a parallel `PROJECT_GRILL.md`, transcript, or grill database. Approved backlog changes use
canonical task creation with fresh IDs and never rewrite, reopen, or reset completed history.
It adds no CLI command, exporter, native installer, provider/model runtime, worker role,
lifecycle state, evidence schema, mandatory release/completion gate, scanner, daemon, embeddings,
or vector database, and it never modifies production code. This reuses the packaged-skill
convention established by ADR-0063 and keeps project grill, task grill, task split, prototype,
and milestone semantic audit distinct, optional, and independently invocable.

Reference:

Task 0137.

## ADR-0072 - Release evidence is ordered: pre-tag evidence must precede the immutable tag and post-tag evidence is recorded separately

Status: accepted

Everything a release claims as PRE-TAG evidence must actually run against the exact frozen
candidate SHA/tree before tag creation: local quality/coverage/build/release checks, committed
`dist` currency, package/bin/portable-asset payload, any declared compatibility or downstream
smoke, and exact-SHA hosted CI. Only after all pre-tag criteria pass is an annotated tag created,
pointing to that exact validated SHA, with the peeled commit verified.

POST-TAG checks are a distinct class: actual immutable-tag cold install with a fresh store,
tag-peel verification, released package/bin identity, downstream install from the tag, and
post-release self-adoption. They are recorded in a post-release artifact on `main` and are never
backfilled into the release-note file committed inside the tag. A tagged release-note file
contains only facts knowable before tagging and cannot contain its own commit SHA or the later
tag/CI/install identity. A published tag is never moved or rewritten, and a changed candidate
forces a new freeze, rerun, and CI. This encodes the lesson from the v0.4.4/0133 defect, where
downstream/legacy smoke ran post-publication while the contract treated it as pre-tag and the
tagged release notes carried placeholder validation. The `release` typed template and
`docs/engineering/testing-strategy.md` carry this ordering as declarative guidance; no tag is
mutated and no release runtime is added (Task 0138).

Reference:

Task 0138.

## ADR-0073 - Human communication language is developer-local, not repository truth

Status: accepted

Decision:

Add a per-developer human communication-language preference that lives outside the repository and
controls only human-facing prose guidance. APK resolves it with deterministic precedence - explicit
current-invocation/session override, then the persisted developer-local preference, then English -
and exposes the resolved value through the instruction surfaces APK owns (`apk prompt` and the
grill assets). Repository-owned artifacts and machine-facing output remain canonical English.

Storage is a single local JSON preference file under the platform configuration directory
(`$XDG_CONFIG_HOME`/`~/.config`, macOS Application Support, or Windows APPDATA/LOCALAPPDATA), with
`APK_LOCAL_CONFIG_HOME` as an explicit override. The tracked `.agentic/config.json` gains no
language key.

Reason:

Interaction language is a property of the human operator, not of the project or its source of
truth. Putting it in tracked project config would force shared repositories to choose one language,
create config churn, and make two developers using different languages mutate each other's
checkout. APK does not own an external harness's conversation runtime, so it can only carry
guidance, not force output language; promising more would be dishonest.

Implementation and invariant:

`src/core/config/local-preferences.ts` provides deterministic path discovery, read/write/reset, tag
validation/normalization, and resolution. `apk language [show|set <tag>|reset]` is the minimal UX;
`apk prompt --language <tag>` and `APK_COMMUNICATION_LANGUAGE` are non-persisting session overrides.
`renderTaskPrompt` emits the resolved language plus an explicit instruction to keep identifiers,
paths, commands, config keys, quoted facts, and machine-readable output untranslated, and the
`apk-project-grill`/`apk-task-grill` assets tell a harness to read `apk language show`. Setting the
preference never mutates `.agentic/config.json`, never creates a tracked file, and never dirties a
clean downstream worktree; English remains the fallback and the canonical artifact language. This
is not an i18n/localization system and adds no provider integration or mandatory model pass.

Reference:

Task 0141.

## ADR-0074 - Task list continuations are bounded and section-aware

Status: accepted

Decision:

Preserve multiline Markdown list items in prose-oriented task sections with a bounded indentation grammar. Peer list markers use the shallowest marker indentation in the section. A continuation is indented at least two columns farther; nested markers and fenced/code-like lines at that indentation remain content of the current item. One blank line before a continuation represents a paragraph break; blank lines between peer markers are separators. `Steps` remains on its separate ordered parser.

Context/path lists and structured Verification records remain single-line. Their unsupported continuation forms fail during parse/render before a task mutation can write the contract. Unknown and duplicate `##` section headings, tab-separated section boundaries, and unsupported Markdown headings before the first supported section also fail closed, since the parser cannot safely preserve text under boundaries it does not understand. Legacy Verification commands may use the same indented continuation form to preserve multiline shell commands, while structured verification continues to require one JSON object per physical list line. Prose-only legacy sections without list markers are preserved as one item. This does not introduce a general Markdown parser or change task policy semantics.

Reason:

`parseList` previously discarded every non-marker physical line, so claim and other task rewrites could silently erase contract text. Supporting a small explicit subset preserves prose without guessing at arbitrary Markdown while path values and machine-readable verification data fail closed.

Implementation and invariant:

The canonical parser preserves continuation text in one semantic list item. The renderer emits deterministic two-space continuation indentation and ignores only peer-separator/trailing blank lines. More than one blank line before a continuation, unindented free text after a list begins, invalid indentation, unknown or duplicate section headings, unsupported heading forms before the first section, multiline paths, and multiline structured verification entries produce bounded task-format errors before mutation. Rendered task files remain parse-render-parse stable for the supported subset.

Reference:

Task 0145.

## ADR-0075 - Benchmark evidence requires an explicit structured check declaration

Status: accepted

Decision:

A structured verification check may declare `evidenceType: "benchmark"` only when it is an automated local/static check. This declaration overrides the check's profile-derived evidence type, makes policy declare the `benchmark` category, and allows both local execution and `apk task verify --record` to append a typed `benchmark` result. The per-check gate accepts only `benchmark` records for such a check, while the category gate continues to require a current passing record. Candidate changes during external recording leave a non-gate-eligible history record.

Reason:

The benchmark type existed in the evidence store and policy required it for benchmark tasks, but neither verification declarations nor supported result recording could produce it. Deriving the type from command text, summary prose, or `profile: report` would conflate distinct evidence. An explicit typed field keeps the category satisfiable without weakening result, scope, owner, or freshness checks.

Implementation and invariant:

The task parser validates the declaration and permits it only on automated local/static checks. Policy and the built-in benchmark template use the same field; normal verification records the declared type, and external recording requires the explicit field plus registered task ownership and a bounded reference. The gate requires the record type to match the declaration and the subject to remain current. APK guarantees declaration, execution/recording provenance, result status, and contract conformance, not scientific validity or workload quality. No second policy engine, evidence store, or benchmark-methodology validator is added.

Reference:

Task 0146.

## ADR-0076 - Artifact is a separately gated reference distinct from observer evidence

Status: accepted

Decision:

The structured check's `artifact` field remains a separately satisfiable `artifact` category and is copied as the artifact reference on both locally executed evidence and externally recorded manual/live evidence. The `--evidence` value remains a separate observer-supplied reference. Policy, evidence records, verification/gate output, and CLI documentation expose those meanings consistently; the gate requires the current passing candidate-bound record to retain the artifact reference.

Reason:

Policy already declared `artifact` as a required category and automated verification already copied the field into evidence. External manual/live recording omitted it, leaving accepted declarations unsatisfiable. Copying the canonical task declaration into the same typed record closes that gap without a second CLI value or evidence store. Treating the artifact path as free text in `--evidence` would conflate the produced artifact with the observer's report.

Implementation and invariant:

External recording copies `check.artifact` after validating the existing owner, check, result, evidence-reference, and candidate contract, then rechecks candidate stability before marking artifact-bearing results gate-eligible. Structured artifact/evidence references are non-empty single-line values capped at 240 characters, matching the evidence record. Per-check and category matching require the exact artifact reference from a required task declaration. APK stores a declared reference and does not claim the external artifact exists, is intact, or is trustworthy; artifact metadata never changes evidence type or satisfies another category. Unsupported empty, multiline, and overlong artifact declarations fail during task parsing, and automated artifact recording keeps its existing behavior.

Rejected alternatives:

Rejecting all manual checks with artifacts would preserve the current recording shape but remove an accepted general contract instead of making it satisfiable. Putting the artifact path in `--evidence` or accepting a separate `--artifact` CLI argument would blur or split canonical references and could diverge from the task declaration. A second artifact policy or evidence store is unnecessary.

Reference:

Task 0147.

## ADR-0077 - Attribute other-task commits only from bounded completion provenance

Status: accepted

Decision:

Keep the earliest claim as the unfinished task's authoritative scope baseline. Recompute commit attribution from Git history and existing APK task, baseline, evidence, and run-log records; do not persist a second ownership ledger. Parse Git path lists as NUL-delimited names without trimming or rewriting; invalid UTF-8 and literal backslash paths fail closed. Bind each successful lineage result to the HEAD it evaluated, and recheck that endpoint plus excluded-path working-tree overlap during scope and candidate capture. Exclude a commit from the active task only when it is a direct child of another task's recorded Git baseline, the other task is currently `done`, its PASS completion evidence binds that exact commit and baseline, all evidence IDs selected by the completion record are present and pass for the same candidate, the matching successful `done` run event exists, the other task's contract matches the candidate tree, and the commit's non-bookkeeping paths satisfy that task's allowed and non-forbidden scope. A single direct child may then contain only that task file's transition to `done` with unchanged contract content; it is classified as completion bookkeeping.

For each recorded release/block-to-claim interval, every commit must have the preceding bounded task-candidate proof and the handoff's non-bookkeeping dirty fingerprints must match the next claim. While the task remains claimed, only commits with that same other-task proof are excluded; all other paths remain in the active task's scope. An excluded commit that overlaps task-attributed history, pre-existing or handoff-dirty work, or current dirty work makes ownership ambiguous and blocks comparison. Git history must be a bounded two-parent DAG. A clean merge can be attributed only when its changed paths inherit from already-proven parent branches; unproven branch commits, same-file changes on both branches, conflict-resolution paths, octopus merges, malformed provenance, author/message-only clues, changed dirty state, rewrites, and over-limit histories fail closed. Verify, gate, and provenance expose the same attribution result and diagnostics. Freshness semantics were clarified by Task 0217: candidate and worktree identity are content-derived, while `headSha` remains provenance; later HEAD advances alone do not stale unchanged candidate evidence.

Reason:

The earliest baseline is required to preserve Task 0116's anti-laundering behavior, but blindly diffing it to a later HEAD also attributes legitimate unrelated work. A Git commit's author, message, time, or branch does not identify its owner. A completed APK task supplies a bounded candidate subject and a successful gate transition; matching that provenance to the exact Git parent/child edge proves the commit belongs to that task. Narrow direct-child and state-only bookkeeping rules preserve the existing Task 0121 commit lifecycle while leaving incomplete, mixed, or overlapping history ambiguous.

Implementation and invariant:

The attribution is derived on read and is not an authority to expand allowed paths. The other task's completion record must be tied to the exact child HEAD and its baseline must equal the child's direct parent. The candidate commit's changed files are separately checked against that task's contract; a terminal bookkeeping child may touch only that task's file and may change only lifecycle state/owner. A release gap containing any unproven commit, changed handoff dirty file, nonlinear history, ambiguous merge parent/path, or same-file overlap makes scope unknown and blocks verify/gate. Proven files are excluded from the active task candidate file set. The current HEAD remains in the evidence subject as provenance, but later HEAD advances alone do not stale evidence if the content candidate is unchanged; changed candidate content remains stale. Merge attribution is recorded as bounded parent/file provenance and never turns a conflict-resolution path into a parent-owned change.

Reference:

Task 0148.

## ADR-0078 - Packaged-source tasks require current committed dist

Status: accepted

Decision:

When a package manifest ships `dist`, an active task that changes compiled TypeScript under `src/`
or a copied `.hbs` asset must allow `dist/**` and carry a required `build-current` check. Task
creation adds those requirements when allowed paths include packaged inputs. Repository lint
diagnoses manually written active-task contracts that omit them, and the completion gate checks
actual changed paths so a task cannot complete by avoiding the check or excluding its output. The
manifest must provide a usable `scripts.build`; the package manager is derived from `packageManager`
or one unambiguous supported lockfile (`pnpm`, `npm`, `yarn`, or `bun`). Missing build scripts or
ambiguous/unknown manager metadata are blockers. Payload detection recognizes explicit `dist`
entries, matching package `files` globs, `main`/`bin`/`directories.bin` references, and the default
all-files payload when `dist` exists. Malformed payload metadata is treated as uncertain and blocks
active packaged-source tasks.

Reason:

The source tree alone is not the installable package. A green source test suite can still leave a
tag or `main` package running stale committed output. A deterministic path contract and one
build-plus-clean-dist check close that gap without inferring a build graph or requiring package
work from documentation-only tasks.

Implementation and invariant:

The `build-current` check clears generated `dist/`, runs the package manager's build command, and
checks tracked, untracked, and ignored status under `dist/`. Clearing first makes a successful no-op
build fail against missing committed output. `src/**/*.ts` inputs exclude `*.test.ts`; recursively
copied `src/core/templates/**/*.hbs` inputs are included. This deterministic path classification
describes APK's current packaged source surface; it does not discover arbitrary downstream JavaScript, TSX, CSS,
Rust, or other build inputs. Downstream repositories receive this guard only for changed paths
matched by those supported rules and package metadata recognized as shipping `dist`. The rule
applies even if a task removes `scripts.build`; lint and the gate then report the missing script.
Dist output is generated by the repository build, never hand-edited. Existing completed task
history is not revalidated as new work, while source-only, asset-only, rebuilt, docs-only, and
build-script-removal cases remain separately testable. No general build graph or second policy
engine is introduced.

Reference:

Task 0175.

## ADR-0079 - CI environment requires external proof regardless of profile or type

Status: accepted

Decision:

Treat `environment: ci` as an observation boundary before report-profile or manual-type classification. Local verification may run automated CI commands diagnostically, but every local CI record is non-gating and is never typed `ci`. Explicit external recording emits `ci` with the declared profile and artifact metadata. Policy declares `ci` for required CI checks; a report-profile CI check also declares `report`, and its externally recorded CI report satisfies both categories. The per-check completion gate requires a current, registered, gate-eligible `ci` record for that exact check ID and any declared artifact.

Reason:

Profile/type precedence let report CI commands satisfy completion locally and hid manual CI declarations behind manual/report categories. Category-level CI evidence alone cannot prove every required CI check ran. Prior lower-type records remain history and cannot satisfy a CI check under the corrected rules.

Boundary:

Reuse the existing policy, verifier, external recording, append-only evidence store, and gate. Report profile remains metadata on hosted CI proof; artifact and observer references keep their separate meanings. Non-CI and optional-check behavior remains compatible. External recording is an observer assertion, not provider authentication; no runtime, GitHub credential, evidence rewriting, or second policy engine is added.

Reference:

Task 0179.

## ADR-0080 - Current operator decisions take precedence over stale history

Status: accepted

Decision:

Order operator decision assessments by timestamp and evidence ID, then select the latest current record. Only when none is current, display the latest stale record as non-resolving history. Use the existing current, structured `accept-current` exhaustion predicate for both grant supersession and exhaustion resolution. Apply `changes-required` blockers only for a current decision.

Reason:

Sorting current records before stale records and selecting the last assessment made stale history override a current grant. Unconditional acceptance-based grant supersession could erase current grants; stale changes-required records could block an independently reviewed replacement candidate.

Boundary:

Keep append-only evidence, registered recorders, operator-asserted trust, timestamp/ID ordering, additive grants capped at +2, total review history, and hard blockers unchanged. No operator identity, consent, or review pass is generated. Provenance retains all decisions with their freshness. Invalid unstructured acceptance is still rejected by the existing evidence validator.

Reference:

Task 0181.

## ADR-0081 - Verification epochs refresh stale baselines without scope laundering

Status: accepted

Decision:

Allow an active task owner to append a verification epoch when the predecessor baseline is no longer practically attributable. The epoch gets a fresh Git anchor, stable identity, predecessor links, an explicit reason, and carried-forward candidate/path identity. Current verification, scope, review, gate, status, and provenance select the latest epoch suffix; prior records remain append-only history and become stale through the existing subject comparison.

Reason:

The bounded linear attribution walk can fail closed after a long-lived task accumulates more repository history than the safety limit. Requiring a duplicate successor task preserves safety but loses the logical task identity. A silent baseline replacement would instead let prior task-owned or forbidden changes become pre-existing. An explicit epoch preserves one task ID while making the recovery boundary visible and carrying the complete discoverable predecessor path set conservatively.

Boundary:

Epoch start requires active ownership, task contract/path continuity, a Git anchor, an explicit reason, and a bounded carried set. The predecessor must be a current ancestor through a bounded single-parent history; recovery unions every historically touched path with newly changed current paths so deleted/restored paths cannot disappear while unchanged pre-existing files remain pre-existing on a clean lineage. Known lineage carries attributed paths in addition to that historical union; stale lineage carries every discoverable non-bookkeeping predecessor path so omission cannot hide a violation. Carried paths remain task-attributed at the new anchor, and missing/forbidden/out-of-scope paths remain blockers. A carried path overlapping a proven other-task commit is ambiguous and is never excluded. The working-tree/HEAD snapshot is validated before the append becomes current, and epoch baselines are accepted as exact parent anchors for later completed-task attribution. Legacy records continue to use earliest-claim behavior. Epochs do not add a second gate, evidence store, or operator identity system; their recovery walk remains single-parent while later scope lineage may use the bounded DAG/merge attribution model.

Reference:

Task 0183.

## ADR-0082 - Bounded Git DAG lineage preserves clean merge attribution and fails closed on ambiguity

Status: accepted

Decision:

Walk at most 128 commits in a two-parent Git DAG from the authoritative task baseline. Preserve linear history behavior, and allow a merge node to remain outside the active task's scope only when every changed path is inherited from a parent branch whose commits already have canonical completed-task provenance. Record the merge SHA, both parents, changed paths, and inherited parent identities in the shared scope attribution consumed by verify, gate, and provenance.

Any octopus node, unproven branch commit, same-file change on both branches, unreadable merge base/path, or result that cannot be attributed to a parent is ambiguous and fails closed. Conflict-resolution paths are never silently assigned to a parent. Bounded traversal, output limits, release/reclaim interval checks, dirty overlap checks, and the existing epoch candidate/evidence binding remain authoritative.

Reason:

Rejecting every merge made unrelated independently proven task history block an active task, while accepting a merge by first-parent or result-tree heuristics could hide branch work or conflict edits. Parent-relative path fingerprints identify clean inheritance; branch proofs and common-ancestor comparison preserve conservative same-file ownership and conflict behavior.

Boundary:

This changes only Git lineage attribution. It does not create an ownership ledger, alter task allowed files, relax candidate/evidence/review freshness, support octopus merges, infer ownership from author/message, or make an unresolved merge gate-eligible. Epoch recovery remains single-parent and continues to use its own carried-path safeguards.

Reference:

Task 0184.

## ADR-0083 - Application runtime and repository tooling are separate scanner semantics

Status: accepted

Decision:

Keep the legacy flat `detectedStack` scanner projection for compatibility, and add a canonical
runtime projection that separates application runtimes, repository tooling, ambiguous runtime
evidence, and bounded runtime components. A root `package.json` or pnpm lockfile alone does not
prove a Node application. An APK dependency is tooling evidence; a Node application requires
stronger component evidence such as an entrypoint, production dependency, recognized application
framework, runtime script, or a discovered nested application manifest. The root
`.agentic/config.json` may provide one bounded `runtimeManifestRole` override with the values
`application`, `tooling`, or `mixed` when ownership remains ambiguous.

Reason:

Task 0125 established that repository-local package pinning is the accepted APK distribution model
for non-Node repositories, while translator-agent and ResLedger show that the same root Node
manifest can be APK/development tooling. Treating that manifest as application truth mislabels the
host runtime and leaks Node-specific readiness assumptions. The projection must also preserve a
real Node frontend or CLI in mixed repositories; globally suppressing Node when Python or Go is
present would hide credible application evidence.

Boundary:

Runtime discovery is read-only, deterministic, and bounded by explicit depth and directory caps; reaching a cap emits a diagnostic so consumers do not mistake bounded results for complete discovery.
The semantic projection is additive and does not change APK installation, package layout,
lockfiles, dependency resolution, quality capability policy, or downstream repositories. Audit and
adoption wording consume the semantic fields, while legacy consumers continue to receive the flat
stack. The explicit override changes ownership classification only; it cannot invent framework,
language, or capability evidence. Invalid configuration remains an audit/adoption diagnostic and
does not make scanner output fail open.

Reference:

Task 0185 and ADR-0057.

## ADR-0084 - Keep tracked Markdown task lifecycle state despite bookkeeping noise

Status: accepted

Decision:

Keep `State` and `Owner` in the tracked task Markdown as the authoritative lifecycle
projection. Require implementation/fix changes to be committed before candidate-bound
verification, independent review, and gate; allow `apk done` to produce a separate
tracked lifecycle/bookkeeping commit after the gate. Report the candidate and
bookkeeping SHAs separately.

Reason:

The candidate must remain immutable after evidence is bound to its baseline/candidate
subject. A tracked completion transition is the smallest shared fact that lets a
fresh clone, collaborator, archive reader, dependency resolver, and offline-first
workflow agree on task state. Moving the fields to another tracked file preserves the
commit, while an untracked sidecar, derived state, Git notes/refs, or a combined
candidate/completion commit either loses distributed truth or changes the evidence
binding boundary. Local downstream traces in translator-agent and ResLedger, plus
Task 0121 and APK Tasks 0185-0186, confirm that the second commit is bounded
bookkeeping rather than hidden implementation work.

Boundary:

This decision does not add a state store, change `apk done`, rewrite history, or make
one task equal one commit. Task 0183 epoch provenance, Task 0184 bounded DAG
attribution, evidence freshness, archive semantics, dependencies, and existing
Markdown tasks remain authoritative. Presentation may classify bookkeeping commits
as a separate normal category. Any future redesign must first prove fewer shared
commits, exact candidate/evidence binding, fresh-clone visibility, collaboration,
offline publication, and backward-compatible rollback in a separate implementation
task.

Reference:

Task 0187 and [task lifecycle research](research/task-lifecycle-state-and-git-noise.md).

## ADR-0085 - Verification is proportional and full suites run once per boundary

Status: accepted

Decision:

Within one final-candidate verification boundary, select a non-overlapping set of host checks.
Focused feedback during edits precedes one canonical final run, rather than redundant complete
test/quality/coverage/release invocations. Coverage that executes a suite also proves that suite
ran. Independent review consumes current registered, gate-eligible evidence and tests unresolved
counterexamples; full reruns need a reason such as missing, stale, failed, untrusted, or insufficient
evidence. Review context contains the contract, diff, relevant files and evidence, not inherited
implementation conversation. APK adds no evidence cache, skipping mode, or semantic deduplication
of arbitrary shell commands, and never relaxes required assurance or candidate freshness.

The APK source repository uses `quality:static` for static/documentation checks, `quality` for
development tests, and `quality:ci` for static checks plus one covered source suite.
`release:check` adds one clean build and APK lint/sync/audit; hosted CI invokes that aggregate once
and retains exact-SHA and committed-output/drift guards. Superseded branch/PR CI runs are canceled,
never recorded as passes. This refines the command composition in ADR-0035/0036 without changing
their proof boundaries or coverage thresholds.

CLI integration tests compile current source once into a unique ignored workspace, use source
maps with c8 filtering after remapping, and retain direct source-versus-shipped parity smoke.
Generated policy, task prompts, init/adopt guides, and optional author/split assets carry
proportional guidance. Docs templates default to read-only APK contract lint, with relevant host
documentation checks added by the author; other template shell commands remain compatibility
examples to adapt through `--verification-json`. APK never installs its internal test tooling or
CI workflow into host repositories.

Required automated policy accepts supported builtin APK operations as well as shell commands.
Optional, absent and unsupported operations do not satisfy this requirement. Docs-only contracts
retain candidate-bound verification and completion gates without adding unrelated application tests.

Migration, async-worker, provider-integration and security templates combine the formerly
identical test/report commands into one required automated report check. Host authors provide a
command that executes relevant tests and produces the declared artifact. Required report proof
and behavioral acceptance criteria remain; already-authored contracts are not rewritten.

Reason:

Observed Task 0189 spent 30.7 minutes in four canonical verification runs and 43.9 minutes in four
reviews. One CLI suite took 173 seconds of a 189-second source run; loading TypeScript separately
for each CLI process and repeated aggregates dominated feedback. Earlier CI executed the source
suite four times. Removing duplication and loader work preserves proof while reducing latency.

Reference:

Task 0193 and [verification research](research/fast-proportional-verification.md).

## ADR-0086 - Interrupted tasks use explicit commit-scoped attribution approval

Status: accepted

Decision:

Long-lived tasks may remain open while urgent work from other tasks is committed. When
completed-task attribution cannot prove that intervening history belongs to another task,
APK provides a separate `accept-attribution` decision. A distinct operator names the full
commit SHAs that are external to the active task. APK verifies that those commits are
single-parent descendants of the task baseline and that their paths cover every disputed
out-of-scope or forbidden path. The approval is bound to the exact current candidate and
becomes stale after any candidate mutation.

Deterministic verification, independent review, dependencies, current working-tree edits,
unlisted paths, and candidate freshness remain hard requirements. The existing
`accept-current` decision continues to resolve review-budget exhaustion only.

Reason:

Priority interrupts are a normal repository workflow. Treating every later commit as an
unattributable blocker can strand a finished task, while a generic force bypass would hide
ownership errors. A commit-scoped operator assertion records the exceptional ownership
decision with enough Git identity and path evidence for later audit and keeps the normal
candidate and assurance checks intact.

Boundary:

The operator assertion is not automatic approval, does not rewrite baselines or history,
does not classify arbitrary dirty files as pre-existing, and cannot approve partial or
merge commits. Repeated use that indicates a workflow problem belongs in task scheduling
and handoff practice rather than in a broader bypass.

Reference:

Task 0197 and [task-system human decisions](task-system.md#human-decisions-for-review-budget-exhaustion-and-interrupted-attribution).

## ADR-0087 - APK performance observability is opt-in, local, and interval-based

Status: accepted

Date: 2026-10-07

### Context

The project needs evidence about APK orchestration overhead versus Git and
external project checks before considering a Node-to-Go rewrite. APK cannot
observe LLM generation, user idle time, or direct shell commands outside its
process. Adding a daemon, telemetry service, database, or mandatory workflow
step would change the product boundary and create privacy and provenance
risks.

### Decision

The performance profiler is opt-in and local. It stores bounded versioned
JSONL records under the ignored `.agentic/perf/` runtime area, uses monotonic
intervals, records only safe structured metadata, and is excluded from task
evidence, provenance, candidate hashing, generated files, and package payload.
APK invocations are observed automatically during an active session; arbitrary
repository commands are included only through `apk perf exec -- ...`.

Reports calculate parallel child wall-clock by interval union and distinguish
that value from child duration sum. APK internal/self is the invocation
residual after external child union. LLM generation, idle/unobserved gaps, and
unwrapped commands are explicitly excluded rather than estimated.

### Consequences

The feature can provide an honest Amdahl bound and reproducible local
benchmarks without claiming whole-agent coverage. Trace corruption must never
block normal APK workflows. A future Go decision remains a downstream
measurement question; runtime/distribution benefits and agent wall-clock
benefits must be evaluated independently.

The detailed schema, privacy boundary, category vocabulary, and benchmark
methodology are maintained in [the performance measurement contract](research/apk-performance-measurement-contract.md).

## ADR-0088 - v2 performance traces include a startup-aware rewrite boundary

Status: accepted

Date: 2026-10-07

### Context

The v0.4.9 profiler began timing after CLI modules had loaded. That is useful
for orchestration attribution but systematically omits part of the runtime
cost that a Node-to-Go rewrite could change. Its coarse external-check bucket
also cannot support a verification-heavy rewrite analysis.

### Decision

The corrective profiler generation uses `schemaVersion: 2`. New records retain
the instrumented invocation interval and add a reconstructed monotonic
full-process interval. Reports expose startup residual, instrumented APK
internal time, a disjoint rewrite-sensitive numerator, and command-kind
attribution. Valid v1 records remain readable but never receive fabricated
startup or rewrite-sensitive values; their missing metrics are explicitly
unavailable. Parent-spawn measurements belong to the benchmark harness and
are compared with, rather than conflated with, the Node-observed boundary.

### Consequences

The v2 report is more useful for runtime economics while preserving the honest
limits of in-process observation. A full Go decision still requires the paired
OFF/ON benchmark and released downstream evidence. Existing v0.4.9 tags and
release notes remain immutable historical artifacts.

Reference: [v2 measurement contract](research/apk-performance-measurement-contract-v2.md).


## ADR-0089 - Portable task handoff starts as untrusted context

Status: proposed

Date: 2026-10-23

### Context

Task 0237 reproduced ordinary clones retaining doing/review Markdown while local registrations, runs, evidence, baselines, prepared reviews and worker sessions disappear. The clone gate lacked verification evidence, and owner transitions lacked local registration. A clean legacy-compatible comparison did not independently reject the missing historical baseline. Read-only counterexamples also show that content freshness is not identity authentication: equivalent clone content can match, and a changed agent label does not change the freshness comparator's result.

### Recommendation

Keep ADR-0084's tracked Markdown authority. Limit a proposed first handoff feature to explicitly selected, bounded untrusted context export and read-only inspection. Do not import canonical operational stores, restore owner/session authority, promote evidence, reset baselines, or grant review/operator decisions. A context digest proves neither the sender nor historical attribution. Automatic trusted continuation is outside this recommendation until its authentication, complete baseline/epoch/path/mode proof and concurrency obligations are solved separately.

### Delivery and consequences

This is a research recommendation, not a shipped feature or an operator approval. Task 0237 adds only a synthetic offline reproducer, observations, and the [design with a bounded follow-up contract](handoff/portable-task-context.md). The proposed context feature can explain unfinished work without weakening existing gates, but cannot by itself resume or complete the old task. No runtime importer, new state database, network transfer or trust-promotion mechanism is implemented.


## ADR-0090 - Diagnostics share a guarded invocation

Status: accepted

Date: 2026-10-25

### Context

Task 0228 removed full diagnostics from standalone workers. Status and attention still repeated task parsing, journals, registry reads, baseline lineage and candidate capture. Sharing results without a consistency boundary could combine an earlier candidate with later evidence.

### Decision

Status and attention explicitly pass one read-only `TaskDiagnosticSnapshot` through their readers. Lazy loaders retain immutable results and failures only inside that invocation. Keys include the normalized repository/task directory and task or command inputs; captured subjects retain and validate baseline, candidate, worktree and HEAD identities. Gate and provenance share the same captured candidate and existing canonical validators. Different repositories, incompatible subjects and reuse after the invocation are rejected. Standalone workers does not create a snapshot.

The invocation records bounded input-version metadata and Git identity before projection, then checks them before returning. Inputs include task files, canonical journals, agent/run stores, worker sessions, configuration, Git HEAD/actual index/refs, effective configuration origins/includes and platform defaults, ignore/attribute inputs, package/lockfile/dist metadata, already-dirty paths and additional candidate files actually read. Parent metadata and complete symlink resolution chains also detect creation/removal of initially absent canonical and lazily discovered inputs. Configuration is guarded before its first content read. Recursive stores register each linked child and its external ancestry. All ancestor links are followed; ordinary remote ancestors retain namespace identity and directory/parent change-time correlation, while direct parents and symlinks receive full version checks. Discovery is deduplicated within the invocation without skipping final validation. Git implementations that cannot expose configuration input locations fail closed. Metadata uses inode, mode, size and nanosecond modification/change timestamps; symlink targets are included. The metadata walk has a 50,000-entry bound. Observed changes or an unverifiable boundary produce an unavailable error; no partial refresh or successful mixed projection is returned. Snapshot Git reads disable optional index refreshes so diagnostic reads do not invalidate their own witness.

This is optimistic validation of a read-only view, not a filesystem transaction or durable completion proof. A writer can change the repository after validation; the next invocation reads again, and mutation commands continue to run their existing uncached validation. No global, on-disk or cross-process cache, baseline rewrite, evidence promotion or trust-policy change is introduced.

### Consequences

Content reads and repeated Git comparisons decrease, while metadata checks increase. The testing strategy records both costs and verifies unchanged healthy output, new-invocation freshness, concurrent mutation refusal and worktree isolation. An unavailable diagnostic must be retried with a new invocation rather than refreshing individual components.

## ADR-0091 - Repository-local agent scratch is ignored and disposable

Status: accepted

Date: 2026-11-05

### Context

Agents need a predictable place for intermediate research, reproducers, temporary scripts, and working notes. Ad hoc files under tracked paths create scope noise, accidental evidence, and merge conflicts. Using the operating-system temp directory hides work from the repository and can confuse multi-worktree sessions.

### Decision

`<worktree>/tmp/apk/` is the canonical repository-local scratch area. `apk init` creates it when absent and `apk adopt --preview`/`--apply` report and apply the additive directory change. The only generated ignore entry is the root-anchored `/tmp/apk/`; the rest of `tmp/` and the operating-system temp directory remain unaffected. Repeated init/adopt is idempotent, existing scratch content is preserved, and symlinked or non-directory `tmp`/`tmp/apk` paths are refused rather than followed outside the worktree.

Ignored scratch is not task candidate scope, evidence, or a durable handoff location. Required reports, evidence, and final artifacts stay in tracked repository paths. No file sandbox, automatic cleanup, extra CLI call, or LLM inference is introduced.

### Consequences

Agents can write intermediate files without polluting task scope or Git status. Users remain responsible for keeping durable evidence outside ignored scratch and for using operating-system temp when a tool genuinely requires it. Existing `.agentic/` and `.apk-workspaces/` ignore and worktree guarantees are unchanged.

## ADR-0092 - CI planning follows project stage and explicit requirements

Status: accepted

Date: 2026-11-05

### Context

Planning agents often add mandatory CI to early projects before a working user scenario exists. That consumes time and creates gates that do not match the experiment, while a repository may already require CI through `quality.required` or an approved task contract.

### Decision

CI planning is proportional to the project stage. Discovery and MVP use relevant local checks and optional fast hooks; product recommends minimal clean-checkout CI only after MVP acceptance is recorded or explicitly confirmed and only when useful; production uses checks sufficient for real users, integration, publication, and security. A pre-MVP CI exception needs a verifiable reason such as deployment, multiple developers, release/security policy, or a reproducible clean-checkout problem.

`quality.required` and explicitly approved task contracts remain authoritative, and `quality.recommended` never becomes required. A premature CI need may be recorded as a deferred backlog candidate. No CI engine, mandatory lifecycle gate, or global maturity schema is introduced, and Task 0223's opt-in local CI parity remains a separate feature.

### Consequences

Planning skills and documentation surface the stage-based choice instead of treating CI as a slogan. Project mode and task mode stay independent, and an accepted MVP is never inferred from dates, task completion, or agent output.

## ADR-0093 - Backlog items are lightweight tracked future work, not tasks

Status: accepted

Date: 2026-11-05

### Context

Planners need a durable place for ideas that are not ready to execute. Reusing `ProjectTask` would allocate numeric IDs, require owner/review/verification ceremony, and make future ideas appear in actionable task inventories.

### Decision

Backlog cards live at `<taskDirectory>/backlog/<slug>.md` as Git-tracked Markdown. Each card has an immutable opaque `Backlog-Id`, a human-readable slug filename, a status of `idea`, `deferred`, `promoted`, or `discarded`, and promotion criteria with stable local IDs. Backlog cards are outside `ProjectTask`, `TASK_STATES`, task inventories, dependency resolution, next-task selection, status, attention, workers, lint, audit, doctor, adopt, archive, and completion gates. They allocate no numeric task ID.

The CLI surface is limited to bounded `apk backlog add`, `list`, `show`, and `validate` operations with optional JSON. Cards remain manually editable through Git. No second task database, service, daemon, cron job, API, or model inference is introduced. Promotion is a separate explicit operation that reuses the canonical task creator and mutation lock.

### Consequences

Planners can record deferred work without polluting executable task state or evidence requirements. Backlog identity survives filename renames, and malformed or duplicate cards fail closed. The backlog is not a second lifecycle store and cannot satisfy task verification, review, or completion requirements.

## ADR-0094 - Backlog promotion is explicit, serialized, and operator-asserted

Status: accepted

Date: 2026-11-05

### Context

Promotion creates executable work from a lightweight card. A split check-then-create window could create two tasks under concurrent promotion, and a crash between task creation and card update could lose traceability. A command-line flag also cannot prove that a human, rather than an agent, supplied a criterion decision.

### Decision

`apk backlog promote <slug> --preview` is read-only. `--apply` runs the whole re-read, criteria check, task validation, canonical task creation, and card update under one task mutation lock or an equivalent serialized protocol. It reuses `createTask` through a lock-scoped internal path rather than recursively acquiring `.tasks/.apk.lock`. Idempotency is keyed by immutable `Backlog-Id`, not filename: a renamed card remains the same promotion.

The card records `Status: promoted` and `Promoted-Task: NNNN`; the task notes record `Source backlog: ... (Backlog-Id: ...)`. If a crash leaves a task without the card marker, a rerun finds the backlink and repairs the card without creating another task. Human-only criteria require explicit `--confirm <criterion-id>` values and an operator-supplied reason. The CLI records an operator assertion, not authentication, and `--apply` alone is not confirmation. Promotion performs no claim, implementation, review, verification, evidence, or completion transition.

### Consequences

Promotion is auditable and duplicate-resistant without a second task database. Concurrent promoters serialize; interrupted writes are recoverable; malformed or duplicate identities fail closed. The card stores only the numeric promoted-task id, not a literal task path, so later task archive remains safe and re-promotion resolves active or archived tasks by Backlog-Id. The trust boundary is honest: an agent must relay only operator-communicated confirmations, and APK does not claim cryptographic human identity.

## ADR-0095 - Planning agents use the backlog only for durable future ideas

Status: accepted

Date: 2026-11-05

### Context

Planning agents need a way to preserve an idea without turning it into executable work. Creating a task for every suggestion adds numeric IDs and lifecycle ceremony to ideas that may never be implemented, while a separate ungoverned note system would be easy to lose.

### Decision

Planning skills use backlog cards only when the human asks to remember or defer work. Before authoring a task they inspect relevant backlog cards for motivation and prior decisions, but do not duplicate an existing contract. Deferred post-MVP work becomes a card with a why-not-now and promotion criteria; reaching criteria produces a proposal, never automatic promotion. A blocked executable task is not a backlog item. Ordinary implementation, verification, review, and status work does not scan the backlog, and no persistent model memory, RAG, vector store, polling, or background agent is introduced.

### Consequences

Planners can preserve durable ideas without inflating the executable task graph. Benefits are bounded to planning context, while the canonical task workflow remains authoritative for work that is ready now. The backlog remains a Git-tracked repository artifact rather than a second database or hidden model state.

## ADR-0096 - Downstream upgrade acceptance reuses existing compatibility diagnostics

Status: accepted

Date: 2026-11-05

### Context

Downstream repositories span pinned tags, legacy config/task formats, and unpinned external installations. A single imperative upgrade command would need package-manager mutation, repository-specific merge decisions, history migration, and rollback authority that APK cannot prove safely.

### Decision

Pinned-tag upgrades, legacy config/task-contract migrations, and unpinned external installations are separate procedures. Acceptance and guidance reuse the existing read-only `doctor`, `adopt --preview`, compatibility, lint, dependency, and generated-instruction surfaces. Fixture-based tests prove classification and the documented sequence. The acceptance record labels observed, inferred, and unverified facts; unavailable private repositories are not claimed validated.

A migration engine, automatic task-history rewrite, downstream repair, or claim of end-to-end validation from fixtures is out of scope. Legacy `agentStyle: caveman` remains a read-only observation and is never changed automatically.

### Consequences

Upgrade guidance remains repository-specific and evidence-bounded without adding a second lifecycle or migration authority. Operators retain the decision to change package pins, task contracts, and host verification, and must revalidate candidate-bound evidence after any contract change.

## ADR-0097 - Configured repository directories are lexical repository-relative paths

Status: accepted

Date: 2026-11-05

### Context

`taskDirectory` and `docsDirectory` are used to form filesystem paths. Accepting absolute, parent-traversing, dot-segment, or ambiguous Windows/backslash forms can escape the repository or produce platform-dependent meanings.

### Decision

Configuration parsing accepts only repository-relative forward-slash directory paths. It rejects absolute POSIX, Windows drive, UNC, `~`, backslash, empty, empty-segment, `.` and `..` forms. An optional trailing slash is normalized in the parsed value without rewriting the user's config file. Valid nested paths such as `work/tasks` remain supported and `schemaVersion` is unchanged.

This is lexical validation. Filesystem writers still require their own symlink/containment checks where an existing path can be replaced or followed; configuration validation alone does not prove that a path is safe against a concurrent filesystem writer. Compatibility inspection treats invalid or unsupported config as untrusted: it does not use the raw configured task directory, and adoption refuses mutation before writing any file.

### Consequences

Unsafe configured directories fail during parsing, and diagnostic/adoption consumers fail closed rather than deriving filesystem paths from an invalid config. Valid existing nested configurations remain readable, and no automatic config rewrite is performed.

## ADR-0098 - Sensitive task and docs mutations use shared filesystem containment

Status: accepted

Date: 2026-11-08

### Context

ADR-0097 keeps configured `taskDirectory` and `docsDirectory` values lexically repository-relative, but configuration validation cannot prove that existing filesystem components stay inside the repository. Task creation, lifecycle updates, archive moves, adoption destinations, and analytics reports previously used different or missing checks. A symlinked configured directory, ancestor, archive directory, task Markdown file, or adoption destination could redirect a write outside the worktree.

### Decision

`src/core/config/paths.ts` exposes one containment helper that keeps the lexical contract separate, resolves the real repository root, and walks every existing relative component with `lstat`. Existing symbolic links are refused; existing intermediate components must be directories, and an existing final component must match the requested file or directory kind. Missing components are allowed because canonical create/init flows must create configured directories and files.

Task mutation locks, task creation, task updates, task archive publication, adoption destinations, and analytics summary writes call the helper immediately before mutating. Task Markdown reads and updates also refuse a symlinked final path, using `O_NOFOLLOW` where the platform provides it. Adoption uses the configured `docsDirectory` for generated documentation instead of a hardcoded `docs/` prefix. A refusal creates no partial files and does not follow or repair the link. Normal nested directories and Git linked worktrees remain supported.

### Consequences

Configured task and docs mutations fail closed when an existing component could escape the repository, and refusals preserve external target bytes. The check is best-effort rather than a lock: an external process that replaces a missing component with a symlink after the check but before the mutation remains a residual TOCTOU boundary. APK does not add sandboxing, automatic symlink repair, or a claim of crash-durable directory publication.


## ADR-0099 - APK runtime state mutations use the same repository containment boundary

Status: accepted

Date: 2026-11-08

### Context

ADR-0098 contained configured task and docs mutations, but APK also owns local operational state under `.agentic/`: evidence and baseline journals, agent and run records, local locks, configuration, worker and dogfood sessions, workspace records, and optional performance traces. Several of those writers joined `rootDirectory` with a fixed relative path and wrote directly. A repository whose `.agentic` component was a symbolic link to an external directory could therefore append evidence, register an agent, write run logs or configuration, or delete an evidence lock outside the worktree.

### Decision

`src/core/config/paths.ts` exposes one `.agentic` containment helper built on the existing `resolveContainedRepositoryPath` mechanism. It refuses paths outside `.agentic/` and rejects symlinked ancestors, a symlinked final component, and dangling links. Missing final components remain allowed so normal first-run creation works.

Every production `.agentic` mutation entry point calls the helper immediately before writing, appending, renaming, or deleting: configuration, evidence and evidence locks, task baselines, agent shards and run logs, review and dogfood sessions, worker sessions and activation markers, workspace records, performance runtime state, and init starter files. The existing local lock ownership and dead-owner recovery protocol is unchanged. A refusal does not create, delete, or follow external files or lock markers.

### Consequences

APK runtime state cannot escape the repository through a symlinked `.agentic` path, and refusals preserve external bytes. The check remains a best-effort pre-mutation inspection, not a lock or sandbox: a hostile process that replaces a missing component after the check but before the mutation remains a residual TOCTOU boundary. APK does not add automatic symlink repair, cross-process namespace isolation, or new daemon state.


## ADR-0100 - Document proposals are bounded non-authoritative Markdown

Status: accepted

Date: 2026-11-08

### Context

APK had executable task contracts, deferred backlog cards, ADRs, canonical documentation, and verification evidence, but no lightweight place for optional engineering ideas, research notes, experiment observations, adapter sketches, and future documentation plans. Turning every such note into a task forced an owner, contract, verification, review, and gate. Treating it as canonical documentation or an ADR overstated its authority.

### Decision

Document proposals are Git-tracked Markdown at `<docsDirectory>/proposals/<slug>.md`. Each proposal has an opaque `Proposal-Id` independent of the filename, a small metadata contract, a required `## Summary`, and optional differentiated sections for context, observations, hypotheses, proposed direction, evidence, open questions, related work, and decision history. Kinds and statuses are bounded enumerations. `Proposal-Schema` fails closed when unsupported.

Storage reuses the existing repository containment helper and backlog-style bounded reading. It enforces size, line, section, inventory, and reference limits; strict UTF-8; duplicate-ID detection; safe Unicode slugs; exclusive creation; symlink refusal; and change detection while reading. It introduces no database, daemon, background service, model memory, vector index, or application-runtime dependency, and the parser does not import the task engine.

A proposal is not a task, backlog item, ADR, canonical document, or verification evidence. Creation allocates no task ID and requires no task lifecycle. Status changes are explicit operator actions bound to a verified proposal revision; acceptance is an operator assertion, not cryptographic authentication or proof of implementation.

### Consequences

Engineers can preserve optional technical knowledge in Git without inflating the executable task graph. Planning agents distinguish a short thought, engineering note, experiment observation, document proposal, backlog item, executable task, accepted ADR, and canonical runbook; they create proposals only on explicit human request, never accept one automatically, and never treat an observation as canonical fact. Proposal discovery is bounded to named or filtered entries, and ordinary status, next-task, workers, attention, verification, review, and gate work does not scan the proposal inventory. Programmatic or ordinary APK commands do not scan proposals, so normal workflow cost is unchanged. Proposal commits remain ordinary provenance-visible Git commits. The first version intentionally omits automatic promotion, automatic task creation, a separate review/gate lifecycle, and push/PR automation; canonical and backlog linkage is explicit and validated.


## ADR-0101 - Proposal-only commits use an isolated index and explicit handoff

Status: accepted

Date: 2026-11-08

### Context

A developer may need to save a document proposal in Git while another worktree holds an unfinished executable task, or while unrelated staged and dirty changes exist in the current checkout. Ordinary `git add`/`git commit` could absorb unrelated source, task contracts, generated output, evidence, or `.agentic` state. Automatic push or history rewriting would bypass repository policy.

### Decision

`apk proposal commit <slug-or-id>` is an explicit local publication step. It revalidates the proposal and revision, requires the repository root and an attached branch, refuses ignored paths and proposal paths with conflicting staged content, and builds the commit from an isolated temporary `GIT_INDEX_FILE` seeded from `HEAD`. It adds exactly the selected proposal path, verifies with `diff-tree` that no other path enters the tree, creates a normal commit with `git commit-tree`, and advances the branch with a compare-and-swap `git update-ref`.

After the branch update, it synchronizes only the committed proposal path in the caller's real index with a path-scoped `git reset`, so the real index does not appear to delete the newly committed file; unrelated staged entries and working-tree changes remain intact. A staged conflict on the proposal path, a detached HEAD, a stale revision, an ignored path, an unexpected tree path, or a concurrent branch move fails closed.

The command never pushes, force-pushes, rewrites history, automatically merges, or bypasses branch protection. It prints the commit SHA and manual push or PR handoff guidance. Proposal commits are ordinary Git commits and remain visible to task provenance; they are not exempt from scope or candidate-freshness checks.

### Consequences

Proposal documentation can be committed safely without absorbing unrelated work, and parallel development should use a separate Git worktree. The command does not run commit hooks or signing, because it uses Git plumbing; repositories requiring hooks or signed commits must handle that through their own policy. Protected `main` still requires a separate branch and PR. A remote update after the local commit is not fetched or merged automatically.


## ADR-0102 - Proposal lifecycle transitions are serialized and decision text is escaped

Status: accepted

Date: 2026-11-08

### Context

Proposal accept, reject, supersede, and link each read a revision, validate it, then replace the file. Two concurrent processes could both pass the revision check and both report success while the later write silently discarded the other operator decision. Supersede also compared the raw `--by` input with the proposal ID, so a slug could pass the self-reference guard and be stored instead of the stable successor ID. Decision history used a ` | ` field separator, so a free-text reason containing that sequence could corrupt the record. The CLI also returned the transition promise without awaiting it, bypassing the normal JSON/human error handler.

### Decision

Proposal lifecycle mutations acquire the existing local mutation lock through a lazy import. The lock path is deterministic in the OS temporary directory and keyed by the real repository root, configured proposal directory, and proposal slug; the mutation re-reads the proposal by stable ID after acquiring the lock and rechecks the expected revision. The lock is not repository content and adds no tracked state.

Supersede resolves `--by` through the proposal lookup, rejects the current proposal's stable ID, and stores the successor's stable `Proposal-Id` in both `Superseded-By` and the decision entry. Decision-history free text escapes backslashes and pipe characters before rendering and reverses that escaping when parsing. Validation also reports dangling supersede references and contradictory status/decision history.

### Consequences

Two lifecycle commands cannot both report success while one decision disappears; the second sees the new status or revision and fails closed. Successor links remain stable across filename renames. Free-text reasons round-trip without corrupting decision metadata. The lock is host-local; a cross-host filesystem writer remains outside the guarantee, consistent with the existing local lock ownership model.


## ADR-0103 - Proposal commits check stable identity in the prospective tree

Status: accepted

Date: 2026-11-08

### Context

`apk proposal commit` builds an isolated tree from `HEAD` and adds the selected proposal path. A working-tree rename that is not staged leaves the old committed path in `HEAD` and adds the new path. The resulting tree can contain two files with the same stable `Proposal-Id`, even though the working-tree inventory contains only the new file. A filesystem-only duplicate check cannot prove published identity uniqueness.

### Decision

Before `commit-tree`, the command lists proposal paths in the prospective tree with a bounded `git ls-tree` call, reads each bounded proposal blob, and parses it with the canonical proposal parser to inspect every `Proposal-Id`. It fails closed if any stable ID appears more than once or if the selected path does not contain exactly the expected ID. A rename must be published through a separate controlled `git mv`/removal commit; the proposal commit workflow keeps its isolated-index, pinned-parent diff-tree allowlist, CAS `update-ref`, and no-push behavior. Staged proposal paths remain a separate fail-closed case.

### Consequences

A proposal commit cannot publish duplicate stable identity, including an unstaged rename. The automatic rename workflow remains intentionally narrow: users publish structural rename history separately and then commit content changes. Existing new-proposal and in-place update commits are unchanged. The check reads proposal identity metadata from Git objects, not the filesystem, so it remains valid in linked worktrees and after external working-tree edits. Because every committed proposal file in the configured directory must parse, a malformed unrelated proposal also fails the commit closed rather than weakening identity proof.


## ADR-0104 - New proposals are published by exclusive hard link

Status: accepted

Date: 2026-11-08

### Context

Proposal creation used `writeFile` with `wx`, which prevents replacing an existing target but can leave a partially written final Markdown file if the write fails. Canonical task creation had already replaced the same pattern with same-directory temporary preparation and hard-link publication.

### Decision

New proposals render and validate the complete Markdown first, write it to a same-directory exclusive temporary file, sync file contents when the platform supports it, close the handle, and publish by hard link. `EEXIST` becomes an actionable "proposal already exists" error; unsupported hard-link publication codes fail closed instead of falling back to an overwrite-capable rename. Temporary files are removed on write, publication, and collision failures. If removal fails after a successful publication, the command reports that the target was published and names the temporary file to remove rather than hiding the cleanup problem.

The protocol does not fsync the parent directory entry and does not claim directory-level crash durability. Existing containment, symlink refusal, custom docs directory, duplicate-identity checks, and no-task/no-Git behavior are unchanged.

### Consequences

A failed creation cannot expose partial final Markdown, and an existing proposal is never replaced. Filesystems without hard-link support require a separate workflow rather than a silent unsafe fallback. A late cleanup failure is visible and leaves the published proposal intact for manual temporary-file cleanup.

## ADR-0105 - Linked-worktree lifecycle visibility is read-only and checkout-authoritative

Status: accepted

Date: 2026-11-26

### Context

Task contracts are Git-tracked and therefore visible in every linked worktree, while `.agentic/` evidence, baselines, agents, run logs, sessions, and reviews are ignored runtime state and therefore exist only in the checkout that wrote them. A task that was claimed or completed in one worktree could consequently appear to another worktree as an active or stale task with no baseline, no completion proof, or no evidence. The global active-task lineage scan then failed closed for unrelated work, and evidence recorded for the same candidate could not be inspected from a sibling checkout. The existing architecture intentionally keeps journals checkout-local (ADR-0027), so copying or centrally relocating all journals would create new concurrency, backup, and ownership hazards.

### Decision

APK discovers the primary and linked worktrees of the same Git repository using native `git worktree list --porcelain` output and reads lifecycle journals from each available checkout. Discovery is read-only, bounded to 32 worktrees including the current checkout and 64 MiB of lifecycle text, refuses symlinked `.agentic` directories and non-regular journal files, and reports unavailable or pruned worktrees as diagnostics instead of failing an unrelated task. Malformed lifecycle records fail closed.

The current checkout remains authoritative for the task it is evaluating. Its claim/epoch baseline, candidate subject, and gate comparability stay local. Linked-worktree baselines, evidence, agents, run events, and worker sessions are merged for inspection, foreign-active-task attribution, and historical completion proofs. Identical duplicate records are collapsed; conflicting records with the same evidence or baseline identity fail closed. A task with no local baseline but a linked-worktree claim receives an explicit diagnostic rather than silently adopting the other checkout's candidate.

Writes remain local to the invoking checkout with the existing locks and append-only formats. APK does not move `.agentic/`, copy or rewrite journals, mutate another worktree, or let one checkout's evidence become current against another checkout's baseline. Repository-local `.gitignore` and containment contracts are unchanged.

### Consequences

Cross-worktree task state and its supporting metadata no longer disagree merely because the writing checkout is different. Foreign completed work can be proven and unrelated active tasks can be distinguished from unclaimed ones. Historical journals and per-checkout write authority are preserved. Read cost grows with the number of linked worktrees and is bounded. A worktree that is deleted still loses its local journals; operators must retain or back up the originating checkout, and a future shared-store or consolidation design must define its own locking, migration, and retention contract. This decision does not implement common-Git reservations or automatic stale-claim recovery; those remain separate workspace-governance work.

## ADR-0106 - Shared Git-scope reservations coordinate APK task ownership

Status: accepted

Date: 2026-11-23

### Context

Task state, baselines and worker sessions are checkout-local. Two linked worktrees sharing one Git common store could therefore claim the same logical task, and a workspace id proved path identity but not candidate, run or checkout ownership. Independent clones legitimately remain separate coordination domains.

### Decision

APK publishes an exclusive `apk-task-reservation-v1` record in the shared Git common administration before acquiring the checkout-local task lock. The reservation binds task, owner, checkout identity, common identity, and optional branch/workspace identity. An idempotent match is allowed; any different owner or checkout is refused. Ordinary `claim` acquires and releases the reservation; `release` clears it; managed creation additionally reserves the branch by exact authority. Worker-run binding now also proves canonical role and owner in addition to task/run/resource. No baseline, session, evidence or review journal is copied across checkouts, and no claim is inferred from a name, branch or equal commit.

Git-native ref collision and the pre-Git creation intent remain separate protections. The lock order is common reservation before checkout task lock; non-Git directories keep the legacy single-checkout path because they have no shared common store.

### Consequences

Concurrent claims through linked checkouts elect one owner, distinct tasks proceed independently, and independent clones do not contend. Reserved state is visible and preserved through interruption; recovery requires the same ownership proof. The reservation is a cooperative APK contract, not an OS or Git-enforced lock, and does not constrain arbitrary Git or external process writes. Generated instruction files remain unchanged because their single renderer also owns files outside this task's allowed scope; the existing policy already calls for separate worktrees for parallel mutable work.

## ADR-0107 - Historical implementation reconciliation is explicit, linear, and cannot satisfy the gate alone

Status: accepted

Date: 2026-11-26

### Context

Some tasks were implemented and integrated before APK recorded a claim, baseline, verification, and independent review. Their task file may already be `done`, or the task may be open with no local baseline. A zero-diff working tree at current HEAD is indistinguishable from no implementation, so treating it as historical proof would let a task claim work it never proved. The existing lineage resolver can attribute commits through completed-task completion evidence, but it cannot invent evidence for work that was never tracked.

### Decision

APK adds `apk task reconcile <task-id> --base <ref> --head <ref> --actor <human-id> --reason <text> [--operator-confirm] [--apply] [--json]`. Preview is read-only and apply is explicit. The operator supplies both refs; APK resolves them to commit objects, requires the base to be an ancestor of the head, and walks a single-parent linear range within bounded commit and path limits. Merge commits, rewritten/cherry-picked chains, empty ranges, out-of-scope paths, forbidden paths, and ranges that touch another task's contract file fail closed. When the range does not touch the task's own contract file, the operator must also pass `--operator-confirm`; the record is then marked `operator-asserted` rather than `task-file`.

The reconciliation is appended to `.agentic/task-reconciliations.jsonl` with the actor, reason, refs, resolved SHAs, per-commit file lists, a canonical range digest, the binding class, and the current time. The digest fingerprint was corrected before any release to cover the derived file union as well as the commit list; the protocol identity stays `apk-task-reconciliation-v1` because no published release contains an older record. Original timestamps are never backdated and no claim, baseline, verification, review, completion, or `done` state is fabricated. Re-applying the identical range is idempotent; a different range for the same task fails closed.

The completion gate remains checkout-authoritative. When a reconciliation exists it re-derives the linear range and per-commit file list from Git instead of trusting the journal's stored paths, validates that the recorded head is still an ancestor of current HEAD, that at least one implementation path exists beyond the task contract file, that the paths still satisfy the current task contract, and that no unrelated task contract is involved. The digest covers the commit list and their derived file union. It then requires verification, evidence-category, and independent-review records that are `current` for the evaluated candidate **and** newer than the reconciliation record. Without a claim baseline and without a reconciliation, a zero-diff candidate remains blocked.

Apply is serialized by a shared `apk-reconciliation-locks/<task>.lock` in the Git common directory (or a repository-local fallback) so two worktrees cannot both append the same logical range and poison later reads. A different range for an already-reconciled task is refused; there is no silent replacement or supersede command, and a rewritten history requires a new corrective task.

### Consequences

Already-integrated work can resume a truthful lifecycle without forging original history. Operators cannot turn an unrelated commit range into implementation proof: scope, cross-task overlap, linearity, and ancestry are checked, and the current candidate still needs fresh verification and review. The reconciliation journal is additive and visible across linked worktrees through the existing read-only lifecycle merge. Squashed or merge-dependent integrations remain unsupported automatically and require a separate explicit range or follow-up; that is a deliberate fail-closed boundary rather than a silent guess.


## ADR-0108 - Stale-claim recovery is an explicit operator workflow, never automatic

Status: accepted

Date: 2026-11-26

### Context

A crashed or interrupted agent can leave a task in `doing` or `review` with an owner that is no longer present, and a linked-worktree reservation that still names the old checkout. Missing local processes, heartbeats, or worker sessions are not reliable proof that an owner is gone, especially across machines. Automatically stealing such a claim would allow two agents to believe they own the same task, and a filesystem lock is a separate concern from task ownership.

### Decision

APK adds a read-only `apk task recover <task-id> [--json]` inspection and an explicit `apk task recover <task-id> --actor <human-id> --reason <text> [--from-owner <agent-id>] [--to-owner <agent-id>] --apply` recovery. Inspection reports the task state, owner, registered-agent presence, claim baseline and epoch, linked claim records, shared reservation, worker-session count, last recorded activity, and any held recovery lock. None of those facts authorize an automatic takeover.

Apply requires an explicit actor and reason. It serializes through a shared recovery lock in the Git common directory (or a repository-local fallback outside Git), so concurrent recoveries cannot both proceed; an existing lock is surfaced and never replaced automatically. Under the existing task mutation lock it re-reads the task, requires the caller's `--from-owner` (or the observed owner) to match, force-removes the exact inspected shared reservation only after verifying its owner and common store, rebinds a reservation to the explicitly named registered `--to-owner` when transferring, then records a release handoff baseline and (for transfer) a fresh claim baseline before writing the task state. Every recovery appends an immutable `apk-task-recovery-v1` record with actor, reason, previous/next owner, state transition, reservation facts, and baseline ids. Identical re-application is idempotent. Recovery never records verification, review, or `done` state, and never deletes a worktree or Git ref.

The shared reservation is also checked by ordinary release, block, review, cancel, and done transitions: an acting owner that does not hold the current reservation is refused. This closes the sibling-checkout window where a stale local task file would otherwise still allow the old owner to complete the task after recovery.

Recovery is an append-only two-record transaction. A deterministic `recovery-tx:<digest>` identity binds the actor, reason, previous owner, and target owner. Before any mutation APK appends an `intent` record; after the state, reservation, and baseline changes succeed it appends a `committed` record with the same transaction id. Inspection reports intents that have no committed record. Re-applying the same actor/reason/from-owner/to-owner completes an interrupted intent when the task state and owner already match the intended transition; if the state still matches the pre-transaction state the mutation is resumed idempotently without duplicating settled release/claim baselines; any other state, or a different pending intent, fails closed. A new transaction id is generated for a later legitimate repeat, while an interrupted transaction is resumed by its existing id. A partially applied attempt resumes without releasing a reservation already rebound to the target owner. If the task moved through the intended next state and was released/reclaimed afterwards, the stale intent is marked `abandoned` and a fresh recovery must use a new explicit reason. Release-type recovery never records a claimed baseline. This removes the previous window where the state changed but the actor/reason audit could be missing. A crash before the intent append changes nothing; a crash after the intent is detectable and completable without fabricating the original record.

### Consequences

Operators can recover an orphaned claim without guessing, and the old owner loses transition authority because task ownership and the reservation both change. Race conditions between recovery and normal claim/release/done are constrained by the shared recovery lock plus the existing common-reservation-before-task-lock order. A stale recovery lock after a crash requires explicit operator inspection, consistent with the rule that a missing process is not proof. Evidence remains append-only; recovery does not validate or invalidate historical evidence.


## ADR-0109 - Lifecycle metadata stays checkout-local and cleanup must retain or refuse to delete it

Status: accepted

Date: 2026-11-26

### Context

Baselines, evidence, runs, reviews, sessions, reconciliations, and recoveries live under `.agentic/` inside each checkout. Cross-worktree visibility (ADR-0105) makes them observable but does not make them durable: removing the originating worktree removes its journals. A repository-scoped lifecycle store would improve durability but requires new locking, migration, crash-recovery, and backward-compatibility contracts that are larger than the current corrective cycle.

### Decision

APK keeps lifecycle metadata checkout-local for this cycle. Ordinary `apk workspaces cleanup` is not allowed to silently destroy it: exact removal requires a terminal task, a retained candidate, branch-tip integration into a named target, no in-flight Git state, and a complete Git status plus an independent filesystem inventory that must contain only tracked paths. Because `.agentic/` is ignored, any worktree that still holds lifecycle metadata is reported as a hold rather than removed. Missing-worktree retirement removes only the APK record after re-verification and never touches Git administration or branches. List/status uses the same full eligibility check as cleanup preview, not the structural ownership check alone. Apply revalidates under the workspace lock. Unsettled verification, unverifiable verification state, active task reservations, and mismatched branch reservations hold removal; safe is a point-in-time assessment, not protection against arbitrary external writers.

A full repository-scoped, common-Git-backed lifecycle store with transactional migration is recorded as a separate follow-up task. It is not implemented here because the minimal safety property — routine cleanup cannot silently delete unique lifecycle metadata — is already enforced by the cleanup hold, and a premature migration would add more concurrency and migration risk than it removes.

### Consequences

Operators must archive or intentionally retire a workspace's journals before cleanup if they want to reclaim the checkout, which is surfaced by the hold diagnostic rather than hidden. Cross-worktree reads remain bounded and read-only. Deletion outside APK, or deletion by a future migration, is a separate risk that the follow-up task must address explicitly.

**Update (v0.6.6, ADR-0141):** the blanket ".agentic is a hold" rule is replaced by the bounded preservation flow. Exact APK lifecycle paths are preserved into a content-addressed receipt before native removal; only the known APK runtime paths are exempted from the generic content walk, and unknown `.agentic` content still holds. Inventory reports a workspace with lifecycle state as unverified because it does not run the preservation parser; cleanup preview/apply validate preservation and apply re-publishes under the shared task fence. This keeps list honest without an expensive per-worktree archive read.

## ADR-0110 - Lifecycle projections are bounded and must surface their bounds

Status: accepted

Date: 2026-11-26

### Context

Cross-worktree lifecycle reads merge task baselines, evidence, runs, agents, sessions, reconciliations, and recoveries. The merged evidence journal can grow large. Provenance previously computed `supersededBy` by scanning the entire remaining evidence array for every record, which is quadratic and produced multi-minute, multi-gigabyte runs on a 77 MiB aggregate journal. Compact status and some provenance/recovery paths also discarded lifecycle discovery diagnostics, so hitting the 32-worktree, 8 MiB-per-file, or 64 MiB-total bound could omit a critical baseline or ownership record without a visible warning.

### Decision

Provenance evidence is bounded to the most recent 512 records with an explicit truncation diagnostic, and supersession is computed with a bounded per-evidence-key recent window instead of a full remainder scan; the per-item cap and recent window emit their own diagnostics when they are reached. Status promotes safety-relevant lifecycle diagnostics (bound, truncation, limit, conflict, omission) from the per-task detail into the always-rendered warnings list, bounded and with its own truncation warning. Provenance includes evidence-source and baseline-source diagnostics. Recovery inspection no longer swallows unreadable evidence, run, agent, or session metadata: unreadable critical evidence fails the inspection and recovery closed, and conflicts, truncation, worktree/file/total bounds, refused symlinked or non-regular lifecycle files, and omitted linked worktrees are surfaced and make recovery fail closed. Benign "unavailable worktree registration" diagnostics (a deleted checkout) remain informational.

Bounds remain fail-closed: a hit is reported, never silently treated as complete. The projections stay read-only and do not change the underlying journals or ownership state.

### Consequences

Large journals no longer cause quadratic provenance work or unbounded output, and compact status cannot hide lifecycle truncation or conflicts. Recovery refuses to proceed when it cannot prove complete metadata. The exact configured limits (32 worktrees, 8 MiB per lifecycle file, 64 MiB total, 512 projected evidence records) remain visible in diagnostics; operators must retain or archive metadata before relying on an incomplete projection. This is a bounded projection change, not a repository-scoped storage migration.

## ADR-0111 - Lifecycle integration invariants: ignored journals, checkout fencing, orphan reservation cleanup

Status: accepted

Date: 2026-11-26

### Context

The final integration review found four cross-feature regressions: the new reconciliation and recovery journals were not ignored/bookkeeping, so applying them could appear as out-of-scope candidate changes; reservation fencing compared only the owner, so a same-owner sibling checkout could release or complete another checkout's claim; an interrupted claim that published a reservation before writing the task state left a `todo` task with an orphan reservation that no supported command could clear; reconciliation recognized only `.tasks` and exactly four-digit task ids; and non-Git fallback lock creation bypassed the contained `.agentic` boundary.

### Decision

`.agentic/task-reconciliations.jsonl` and `.agentic/task-recoveries.jsonl` are canonical APK operational ignore entries and default bookkeeping paths, so they never change a task candidate or scope decision. Shared reservation fencing now requires both owner and the invoking checkout identity; a same-owner sibling checkout is refused and must use explicit recovery. Recovery inspection recognizes a `todo` task with no owner but a live reservation as an orphan-reservation case, and explicit recovery may force-release that reservation without writing a claim, release handoff, or audit record that implies work occurred. Reconciliation derives the task directory from the configured task directory and accepts any numeric task id length; overlap and own-contract checks use that directory and its `archive/` subdirectory. Non-Git recovery and reconciliation lock directories are validated through the same contained `.agentic` path helper as journal writes before any create.

### Consequences

Applying reconciliation or recovery no longer poisons the task's own scope or an unrelated active task in the same checkout. Cross-checkout ownership requires the exact checkout, not just a reused owner name. A crash that leaves a reservation without a claim can be repaired by an audited operator recovery without inventing ownership. Custom task directories and future multi-digit ids are handled by reconciliation. Non-Git fallback state stays inside the repository containment boundary. These are integration invariants, not a relaxation of any gate.

## ADR-0112 - Reservation acquisition is create-vs-existing, and merged baselines validate per source

Status: accepted

Date: 2026-11-26

### Context

The final adversarial review found two integration holes. First, `claimTask` set its "reserved" flag even when `acquireTaskReservation` returned an idempotent existing reservation, so a failed duplicate claim released the active claim's reservation and left the task unfenced. Second, `readMergedTaskBaselineData` validated the merged cross-worktree baseline array as one per-task chain, so two legitimate independent worktree chains (for example a released claim+epoch in one checkout and another claim+epoch in another) threw `TaskBaselineFormatError` from the completion gate. The new reconciliation/recovery journals were also missing from the operational non-context list.

### Decision

Reservation acquisition exposes a detailed result distinguishing `created` from an idempotent existing reservation. `claimTask` releases a reservation on a failed transition only when this attempt created it; an active reservation survives a duplicate claim. Transitions still require the exact owner and checkout.

Merged baseline data is read source-by-source with `readLifecycleTextFiles`. Each worktree file is parsed and validated as its own chain; identical records are collapsed and only a true same-`baselineId` content conflict fails closed. The merged records are then ordered for foreign-task attribution, without validating them as a single chain.

`.agentic/task-reconciliations.jsonl` and `.agentic/task-recoveries.jsonl` are operational files in context selection and the documented exclusion list, so operator actor/reason text cannot leak into task prompts.

### Consequences

A failed duplicate claim cannot destroy the active claim's fencing. Valid independent per-worktree baseline histories no longer crash or falsely block the gate, while conflicting records still fail closed. Reconciliation/recovery journals remain inspectable by their dedicated commands but are not prompt context. Local-only baseline validation and the authoritative local claim baseline are unchanged.

## ADR-0113 - Claim, adoption, workspace-prep, and current-journal failure atomicity

Status: accepted

Date: 2026-11-26

### Context

The independent v0.6.2 release audit found failure-atomicity gaps. A claim writes the task state before the run log; a later run-log failure released the self-created reservation and could leave a doing task unfenced. Adoption rebound the shared reservation before publishing the marker/record; a publication failure left the reservation on the target checkout. Current-checkout lifecycle journals were read through symlinks. Workspace preparation acquired a branch reservation and then threw on malformed/materialized intents or intent-write failure without releasing it. Adoption preview/apply disagreed for a same-checkout reservation lacking branch/workspace, and Windows worktree administration comparisons used raw separators.

### Decision

A failed claim inspects the written task before releasing a self-created reservation: it keeps the reservation when the task is already doing for that owner, keeps it on uncertainty, and releases only when the task state was not published. Adoption captures the prior reservation, rebinds only when needed (checkout, branch, or workspace differ), and on publication failure force-releases the new binding and restores the exact prior owner/checkout/branch/workspace; an unrecoverable restore names the `apk task recover` command. Adoption accepts legacy checkout identities for the same path and rejects genuine branch/workspace conflicts with an explicit diagnostic. Workspace preparation releases a self-created branch reservation on every pre-Git failure. Current-checkout lifecycle journals and local baseline journals must be regular files; symlinks, directories, and unreadable paths fail closed with an error rather than being silently read or skipped. Windows `.git`/`gitdir` comparisons normalize separators and case.

### Consequences

A failed claim no longer permits two owners. A failed adoption cannot leave ownership on the target checkout and publishes neither marker nor record. Symlinked current journals cannot inject external evidence or baselines; affected status/gate surfaces report unavailable/blocked rather than a false pass. Aborted workspace preparation does not accumulate branch reservations. Same-checkout adoption and legacy Windows reservations have a consistent, fail-closed path. Native Windows filesystem behavior remains statically verified only.

## ADR-0114 - One shared per-task coordination lock serializes claim, transitions, and recovery

Status: accepted

Date: 2026-11-28

### Context

The independent P1 audit reproduced a two-owner race that the v0.6.2 release did not cover. Claim acquired the shared reservation and then the invoking checkout's local task lock, while operator recovery held only a recovery-specific lock in the Git common store and a local mutation lock in the invoking checkout. A claim and a recovery from a different checkout could therefore interleave: recovery force-released the orphan reservation after claim had published its doing state, and a later sibling claim could create a second owner for the same logical task.

### Decision

One shared per-task coordination lock is published under the Git common directory (`apk-task-locks/<task>.lock`, or `.agentic/task-locks/<task>.lock` outside Git). Claim, every ownership transition, `done`, `epoch`, operator recovery, and adoption acquire it. The shared lock is always acquired first; no operation acquires it while holding the reservation or a checkout-local task lock. Claim then acquires the reservation before the checkout-local lock; recovery holds the checkout-local lock while rebinding the reservation; adoption mutates the reservation under the shared lock. Every operation re-reads the task state, owner, and reservation after acquiring the complete lock set and fails closed when ownership changed. Claim waits briefly for a concurrent recovery; recovery refuses immediately when another owner is active. The reservation remains the ownership authority; the coordination lock is a serialization primitive, not a second ownership store. Dead shared locks are recovered by the normal local-lock stale/liveness path; malformed or foreign-host shared locks are not managed by `apk task lock recover` and must be inspected and removed manually at the exact path printed in the error.

### Consequences

A claim and a recovery can no longer both win: they converge to one valid owner or a safe refusal, and the interrupted-operation recovery records remain authoritative. Because task Markdown is checkout-local, recovery also resolves the reservation's checkout identity against the live `git worktree list`; a reservation bound to another registered checkout is refused with an instruction to run recovery there, while a reservation whose owning checkout is no longer present or is marked prunable may be cleared as an orphan. Independent clones keep separate common stores and remain separate coordination domains. Local ownership and checkout fencing are unchanged. Recovery locks left by older releases are transient and are not promoted to ownership evidence.

## ADR-0115 - Workspace creation hands the shared task reservation to the new checkout

Status: accepted

Date: 2026-11-28

### Context

The independent P1 audit found that a managed workspace created by the shipped release could not claim or transition its own task. Creation required the task to be `doing` for the caller in the invoking checkout and reserved only the branch; the task reservation stayed bound to the creator checkout, so the workspace's claim, epoch, review, release, and done all failed the reservation checkout fence. The documented "reserve, create from a pinned SHA, claim in the target checkout" handoff was not executable.

### Decision

After the native `git worktree add` and worktree-administration verification, workspace creation atomically rebinds an existing shared task reservation to the new checkout (`checkoutId`, branch, `workspaceId`) under the shared task coordination lock. The rebind is a temp-file write plus rename under the validated Git common directory; the reservation owner and common identity are preserved. A handoff is refused unless the invoking checkout currently owns the reservation. A failure before record publication rebinds the reservation back to the creator checkout and preserves the worktree, branch, and marker for inspection. Legacy claims without a shared reservation are unchanged; the workspace claim creates the reservation in its own checkout. The reservation remains the ownership authority and the creator checkout is fenced out after a successful handoff.

### Consequences

A created workspace can claim and transition its own task from its own checkout, including epoch, review, release, and done. The creator checkout observes the task Markdown it already had, but transitions there fail the reservation checkout fence, which is the intended handoff boundary. A failed handoff leaves the creator's binding and does not create a second owner or an orphan reservation. Branch cleanup remains the creator's responsibility; cross-checkout branch-reservation release remains part of the canonical workspace-base work (Task 0326).

## ADR-0116 - Canonical workspace and coordinator contracts are corrected before implementation

Status: accepted

Date: 2026-11-28

### Context

The independent P1 audit found Tasks 0326-0328 directionally correct but not implementation-ready. Task 0326 assumed the first `git worktree list --porcelain` entry is always the primary checkout, which is false for bare and separate-git-dir layouts; it also left the canonical record store, shared lock, repository identity, one-workspace-per-task invariant and cross-checkout branch reservation release unspecified. Task 0327 conflated committed and uncommitted primary-checkout occupancy, omitted the exact prepare pipeline and atomic rebind ordering, and had no idempotent interruption or fault-injection model. Task 0328 treated retired `.codex`/`.opencode`/`.cursor` adapters as live files, contradicted the thin-adapter design, and could satisfy its tests while the old vague worktree sentence remained.

### Decision

The contracts are corrected as follows. Task 0326 resolves one canonical primary checkout from the shared Git common store and native registrations, fails closed for bare and separate-git-dir layouts, uses one canonical workspace base, record store, repository identity and common-scope workspace lock, enforces one managed workspace per task across the common store, defines cross-checkout branch-reservation release, and preserves/reports legacy side-checkout workspaces. Task 0327 defines the full prepare pipeline (canonical workspace lock first, then shared task coordination lock, validation, reservation, pinned worktree, atomic rebind, target claim and baseline, record, intent clear), distinguishes committed from uncommitted occupancy, requires deterministic idempotent retry and a fault-injection seam, and defines recovery at every phase. Task 0328 edits the single neutral policy, replaces the vague rule, keeps `CLAUDE.md`/`GEMINI.md` thin, retires the obsolete adapters, requires negative assertions, and states that instructions are advisory without filesystem isolation.

### Consequences

The corrected sequence 0326 -> 0327 -> 0328 is implementable without repeating the audited contract defects. No production source is implemented by this decision; the existing shared lock, reservation rebind and workspace handoff from Tasks 0330/0331 remain the primitives that 0327 composes. Exchange of generated adapter files and policy enforcement remain out of scope.

## ADR-0117 - One canonical primary checkout owns the workspace base, records and lock

Status: accepted

Date: 2026-11-28

### Context

The independent audit and downstream dogfooding showed that workspace creation resolved its base and repository identity from the invoking checkout while inventory resolved them from the first native worktree entry. A workspace created from a linked checkout landed in that checkout, was invisible from the primary and could duplicate another workspace for the same task. Cleanup could leave a branch reservation when the worktree was already missing (WS-8). The corrected Task 0326 required one canonical primary checkout, a fail-closed layout policy, canonical records and locks, one workspace per task and legacy preservation.

### Decision

The canonical primary checkout is the real parent of the shared common `.git` store only when all of the following hold: the common directory basename is `.git`; the candidate's `--git-dir` equals `--git-common-dir`; its `--show-toplevel` resolves to itself; and it is a live non-bare, non-prunable native worktree registration. Bare repositories, separate-git-dir layouts and ambiguous or unreadable registrations fail closed; the first porcelain entry is never assumed to be primary. Repository identity is `repository:${sha256(normalizePathCase(realpath(primary)))}`, with accepted legacy lexical aliases for existing records. Workspace worktrees live under the primary `.apk-workspaces` base; records and intents live in the primary `.agentic/workspaces` store; create, adoption, cleanup and intent reconciliation serialize under one common-scope workspace mutation lock acquired before the shared task coordination lock. Cleanup resolves task Markdown from the managed workspace, then the canonical primary, then the invoking checkout; missing-workspace retirement and full removal release the branch reservation with an owner-fenced shared-store operation. Legacy side-checkout `.apk-workspaces`/`.agentic/workspaces` data is reported read-only as `legacy-side-checkout` and is never reclassified, migrated or deleted automatically.

### Consequences

A workspace created from any linked checkout is proved managed from primary, linked and managed checkouts, and one task cannot get two managed workspaces across the common store. Unsupported layouts fail closed instead of placing worktrees inside Git administration. Existing primary records keep their identity; legacy linked-checkout records are preserved and actionable. Independent clones remain separate. Cross-worktree task Markdown visibility remains a separate checkout-local limitation (0314/0317), not an ownership authority.

## ADR-0118 - Coordinator prepare is one shared-lock pipeline with an explicit reentrancy seam

Status: accepted

Date: 2026-11-28

### Context

Task 0327 required a one-step coordinator operation that turns an unclaimed todo task into a ready managed checkout from any checkout, while another task may be active in the primary checkout. The corrected contract distinguished committed mutable occupancy in the pinned snapshot from an uncommitted active task, required reservation-before-mutation, pinned worktree creation, atomic rebind, target claim and baseline, idempotent retry, interruption recovery, and no nested acquisition of the shared task lock.

### Decision

`apk workspaces prepare` acquires the canonical workspace mutation lock first and then the shared task coordination lock. It validates an unclaimed todo task, requires the task contract at the pinned commit, refuses a pinned snapshot that already contains another doing/review task, reserves the logical task for the invoking checkout, creates the worktree through the existing canonical creation primitive with an `allowTodoTask` seam, atomically rebinds the reservation to the new checkout, claims the task and publishes its baseline in the target, and returns the exact checkout path. The creation and claim primitives accept a `coordinationHeld` seam so prepare can compose them without reacquiring the shared lock. Prepare uses a deterministic `prepare-<task-id>` name by default, supports phase hooks for deterministic interruption tests, and resumes an existing managed record idempotently. An interruption after reservation, worktree creation, rebind, record publication or claim converges on retry; a same-owner materialized creation intent is finalized from its surviving registered worktree, while an unreadable, unregistered or foreign-owned surviving path fails closed rather than creating a duplicate. The primary checkout may hold an uncommitted doing task; a committed mutable task in the pinned snapshot blocks prepare.

### Consequences

A coordinator no longer needs to claim in the primary checkout and then hand off manually. Concurrent prepares converge on one managed workspace, interrupted record/claim states retry idempotently, and committed occupancy fails closed before mutation. The command remains a composition of the existing reservation, workspace and claim authorities; it adds no scheduler, PTY, remote executor, or second ownership store. A materialized creation intent remains an explicit inspection/resume boundary rather than an automatic destructive repair.

## ADR-0119 - One neutral agent policy states the coordinator workspace contract without claiming isolation

Status: accepted

Date: 2026-11-28

### Context

The independent audit found that generated instructions carried only the unqualified rule "Use a separate Git worktree for true parallel mutable tasks." Agents therefore created sibling clones and manual out-of-root worktrees, and the retired `.codex`/`.opencode`/`.cursor` adapters were sometimes mistaken for live policy. The corrected Task 0328 required one neutral policy that names the canonical workspace base, the coordinator-provided cwd, cwd-local scratch, durable evidence, and the operator-approval boundary for external paths, while keeping vendor adapters thin and making no filesystem-isolation claim.

### Decision

The neutral `DEFAULT_AGENT_POLICY` replaces the vague worktree rule with the canonical coordinator contract: use `apk workspaces prepare` for parallel mutable work, execute in the managed checkout cwd, let managed worktrees live under the canonical primary `.apk-workspaces/` base, keep task scratch under that checkout's `tmp/apk/`, keep durable evidence in its declared repository location, and require explicit operator approval for sibling copies, independent clones, manual external worktrees, or paths outside the assigned checkout and canonical base. Generated `AGENTS.md` carries the rule; `CLAUDE.md` and `GEMINI.md` remain thin imports. `.codex/instructions.md`, `.opencode/AGENTS.md` and `.cursor/rules/**` remain retired and are not generated. Renderer tests require the rules and reject the old sentence; `apk sync --write` regenerates the committed output with no drift. The policy states that APK and Git/worktree containment are cooperative controls, not OS-level sandboxing or filesystem isolation.

### Consequences

Agents receive one unambiguous working-directory contract and are told not to create sibling copies or independent clones by default, while operators retain explicit control over external paths. The instruction layer remains advisory; it does not prevent arbitrary filesystem writes, delete external copies, or replace OS-level sandboxing. Vendor adapters stay thin and the single policy source remains authoritative.

## ADR-0120 - Claim baselines never outlive an unpublished claim, and terminal transitions always release the reservation

Status: accepted

Date: 2026-11-28

### Context

The v0.6.3 residual reassessment confirmed WS-6 and WS-7. Claim appended its baseline before publishing the task state, so a later task write failure could leave an authoritative baseline for a claim that never existed. Done/cancel/release appended the run log before releasing the shared reservation, so a run-log failure could strand a terminal task with an unrecoverable reservation.

### Decision

Claim writes the task state first and appends the baseline from the original contract snapshot second. If the baseline append fails, the original todo task is restored and the self-created reservation is released. Done, cancel, release and block capture a run-log failure, attempt an owner- and checkout-fenced release (falling back to a force release only when the reservation is still bound to the invoking checkout), and then surface the combined run-log and/or release error. If both the run log and the reservation release fail at the OS level, the command reports both and names the reservation for manual inspection. Owner and checkout fencing are unchanged.

### Consequences

A failed claim can no longer leave a baseline that a later owner inherits. A terminal transition can no longer leave a reservation that no CLI recovery path can clear. Successful lifecycle ordering, run-log content and gate evidence remain compatible; the run-log error is still reported to the caller.

## ADR-0121 - Canonical topology is relationship-proven and the workspace base is contained before resolution

Status: accepted

Date: 2026-11-29

### Context

The integrated audit found that `git init --separate-git-dir "$admin/.git"` was accepted because the common directory basename was `.git`, and that a symlinked `.apk-workspaces` base let adoption and cleanup resolve outside the repository. The resolver derived the primary from the common directory parent without relating it to the invoking checkout, and the base was treated as a containment root without proving it was inside the repository.

### Decision

The canonical resolver now proves the relationship between the invoking top-level, invoking `--git-dir`, `--git-common-dir`, the primary candidate and the native registration set. A primary candidate must own the common store; a linked checkout must have an administration directory strictly inside the common store and a live registration; a non-primary invoking checkout whose Git directory is the shared common store fails closed. One `resolveContainedWorkspaceBase` gate rejects a lexical base outside the repository, any symlinked/junction ancestor, and a resolved base outside the repository. All workspace operations use the same gate, and adoption/cleanup revalidate under the lock and before native removal.

### Consequences

Separate-git-dir administrative directories cannot become the workspace base, and a symlinked base cannot authorize adoption or cleanup outside the repository. Normal, linked and independent-clone behavior remains unchanged. Unsupported or ambiguous topology fails closed before mutation, and outside data, refs and registrations are preserved.

## ADR-0122 - Release/block handoffs follow state publication, and terminal orphan reservations have a release-only recovery

Status: accepted

Date: 2026-11-29

### Context

The integrated audit found that release/block handoffs were appended before task state publication, so a failed task write could leave a trailing handoff while the task remained doing and make lineage falsely clean. It also found that a real SIGKILL between publishing done/canceled and unlinking the shared reservation left a terminal task with a reservation that `task recover` refused.

### Decision

Release and block publish the task state first and append the handoff second; a handoff failure restores the prior task state. A trailing release/block handoff on a doing/review task is reported as `intervening`, never `clean`. A terminal orphan reservation (done/canceled with a reservation) can be released through an explicit actor/reason recovery that requires no `--to-owner`, compares the full reservation identity, serializes under the shared and local locks, refuses a live sibling checkout, releases only the exact owner/branch/workspace, writes intent/committed recovery records, never changes task state, and is idempotent.

### Consequences

A failed or interrupted release/block no longer fabricates a clean lineage. A terminal transition killed between state and reservation unlink can be repaired without resurrecting the task, inventing a claim, or deleting a replacement reservation. Normal terminal behavior, owner/checkout fencing and lifecycle evidence remain unchanged.

## ADR-0123 - Prepare resume trusts external Git and ownership witnesses, never a JSON record alone

Status: accepted

Date: 2026-11-29

### Context

The integrated audit found that `prepareWorkspace` resumed an existing workspace record by checking only task id and owner. A record copied from an independent repository at the same commit could make prepare bind the new repository's reservation to the foreign checkout.

### Decision

Before acquiring or rebinding a reservation, prepare validates the record or intent against the canonical repository identity, base containment, exact real path, worktree identity hash, live native registration, attached branch, administrative-directory containment, ownership marker, task id and target task state. Invalid, copied, foreign or ambiguous records fail closed before mutation; valid same-repository resume remains idempotent.

### Consequences

A JSON workspace record can no longer authorize cross-repository ownership or rebinding. Equal commits or branch names do not grant trust; the external Git registration, administration and marker must agree. Valid same-repository resume and retry remain unchanged.

## ADR-0124 - Live guidance must name the coordinator workspace path, not an arbitrary separate worktree

Status: accepted

Date: 2026-11-29

### Context

The integrated audit found that the neutral policy was correct but live runtime errors, CLI registry/reference, work warnings, proposal errors and live docs still told agents to “use a separate Git worktree”. A negative test matched only the exact old sentence, so paraphrases could pass.

### Decision

Every live user/agent-facing source names the coordinator `apk workspaces prepare` path, the canonical primary `.apk-workspaces/` base, the provided cwd and the operator-approval boundary. Historical ADRs, audits, progress records and archived tasks stay as history. Renderer and docs-consistency tests reject imperative separate-worktree/sibling-clone paraphrases in the neutral policy, generated `AGENTS.md`, registry source and live docs; source changes are rebuilt into committed dist.

### Consequences

Agents no longer receive contradictory instruction to create arbitrary separate worktrees. The policy stays vendor-neutral and thin, historical documentation is preserved, and the semantic guard is broader than one exact sentence.

## ADR-0125 - Verification command execution is bounded, observable, and tree-terminating

Status: accepted

Date: 2026-12-01

### Context

A downstream APK v0.6.3 task passed its full quality gate directly but repeated `apk task verify` runs failed with `outcome=signal (compatibility exit code 1; not observed)`. The ten-minute child-process timeout was reported as an unidentified external SIGTERM, and a separate 2 MiB `exec` maxBuffer overflow failed a verbose command that had exited successfully. The old runner also terminated only the shell, leaving descendant build/test processes alive, and exposed no supported timeout override.

### Decision

Task verification executes every shell check with a bounded spawn-based runner. The default per-command timeout remains ten minutes; `--command-timeout-ms` and `taskVerification.commandTimeoutMs` may raise or lower it only within a validated 1000 ms to 24-hour bound. stdout and stderr are always drained, only a bounded sample is retained, and a successful command is never failed solely because its output exceeded the capture limit. `--max-output-bytes` bounds the in-memory sample and `--output-log` writes an explicit, contained, mode-0600 bounded copy under `.agentic/verify/`, refusing lifecycle journals and tightening an existing log to mode `0600`.

Timeout, output overflow, external signal, cancellation, spawn failure, and observed exit are distinct process outcomes that record duration and configured limits. On timeout or cancellation APK terminates the POSIX child process group with `SIGTERM` and escalates to `SIGKILL` after a short grace period. Verification failure guidance points to gate inspection and explicit blocking when the failure is environmental or repeats.

### Consequences

Genuine timeouts are no longer mislabeled as external signals, verbose successful checks pass, and long integration/e2e/build workloads do not leave orphaned descendants. Operators retain the ten-minute safe default while a repository can declare a longer bounded limit. Raw command output is still not stored in evidence by default; an explicit output log may contain secrets and is therefore opt-in.

## ADR-0126 - Verification evidence is contract-pinned, owner-bound, and explicitly resumable

Status: accepted

Date: 2026-12-01

### Context

The verification reliability audit confirmed that a task owner could materially weaken its own task contract after claim and then re-verify, because verify and gate did not compare the current contract with the authoritative claim hash. A partial `--profile` rerun also appended `not-run` records that shadowed earlier current passes, and any registered agent could emit gate-eligible automated evidence for a task it did not own. Expensive checks therefore had no safe continuation path after a transient failure.

### Decision

Verify and gate compare the current material task contract with the authoritative claim or latest epoch hash/snapshot, or its Git historical contract. A proven mismatch blocks verification and completion until an explicit operator-authorized amendment epoch records the new contract; an unprovable legacy baseline remains claimable with a diagnostic so recovery is not wedged. Automated verification evidence is gate-eligible only when emitted by the registered task owner; other agents may run diagnostic verification.

`apk task verify --resume` reuses an existing gate-eligible PASS only when run by the registered task owner and the material contract, candidate subject, check id, exact command, artifact reference, freshness, and reconciliation ordering match. Builtin `apkOperation` checks always rerun. It never appends fabricated PASS evidence; a reused check reports the source evidence id, while any changed, stale, unknown, newer-failure, or ownership-mismatched condition forces a normal rerun; the gate independently rechecks dependency completion. Partial profile and file-only runs no longer append `not-run` records for intentionally unselected checks, so they cannot shadow an existing current pass.

### Consequences

Contract weakening and non-owner evidence can no longer satisfy the completion gate. Interrupted expensive verification can continue safely when the candidate is unchanged, but evidence reuse never crosses a candidate, contract, epoch, dependency contract, owner, check, artifact, or reconciliation change. Legacy tasks remain recoverable through the existing claim and amendment epoch workflow.

## ADR-0127 - Ownerless verification is diagnostic-only, interrupted CLI runs abort their tree, and output logs are revalidated per check

Status: accepted

Date: 2026-12-02

### Context

The bounded v0.6.4 regression review reproduced three gaps in the verification reliability candidate. An ownerless task could still emit gate-eligible automated evidence when `--owner` was supplied, and a reclaim could consume the previous owner's evidence because the gate did not compare the recorded agent with the current task owner. A detached verification process group survived `SIGINT` from the CLI because no signal was forwarded to the runner's cancellation signal. The output-log containment path was validated once before the check loop, so a prior check could replace `.agentic/verify` with a symlink and let a later check truncate a lifecycle journal.

### Decision

Automated verification evidence is gate-eligible only when the task has an owner, the emitting agent is that current owner, the candidate is stable, and the check is not hosted CI. Ownerless verification remains useful for diagnosis but never satisfies the completion gate, and the gate rechecks the same owner binding when it selects current evidence. Manual, live, and externally recorded CI observations keep their existing external-observer paths.

The CLI binds `SIGINT` and `SIGTERM` to an `AbortController` for the duration of `apk task verify`. The runner then terminates the detached process group with `SIGTERM`, escalates to `SIGKILL`, and drains the pipes as it does for a configured timeout. A second signal still takes the platform default after the one-shot handler is consumed.

The output-log target is re-resolved and re-checked immediately before every check. An existing final symlink, any symlinked ancestor, or a multi-link file is refused, so a prior command cannot turn the log path into an alias for `.agentic` lifecycle journals.

### Consequences

The release note's owner-bound evidence claim is true even across release/reclaim, and a reclaimed owner must run the required checks again. Operator interruption no longer leaves build or test descendants running. The output-log containment guarantee holds across the whole check sequence rather than only at command start. Concurrent external replacement between the final recheck and the open remains the documented best-effort TOCTOU boundary, not an additional privilege boundary for the verification command, which already runs with repository write access.

## ADR-0128 - Merged verification epochs bind and replay predecessor proofs

Status: accepted

Date: 2026-12-04

### Decision

Extend ADR-0081 to a bounded two-parent predecessor graph when APK can prove the origin of every incoming commit and account for both sides of each merge. The epoch and baseline identities bind a digest of the graph, ownership evidence, approved contract and carried scope. Verification, review, completion and later epochs replay the proof against the exact predecessor and target revisions. Existing linear epoch identities remain readable.

APK can adopt an incoming commit already covered by exact operator reconciliation and a mirrored task-file amendment that produces an already approved material contract. A dependency completion can prove source carried through a bounded linear owner handoff when the final epoch is anchored on the contract-only handoff commit. APK checks the active scope under both contracts and matches the source tree entries to the carried fingerprints.

The merged epoch carries all historical source paths, including changes later reverted and paths touched by both the dependency and the integration. It can omit an exact terminal commit for a declared dependency's task file only when no other non-merge commit touched that path and there is no prior carry or live change to it. It verifies the carried source under the new candidate and requires fresh evidence and review. A missing proof, an unrecognized graph, or an ambiguous working-tree or release interval blocks recovery.

Independent review added four necessary replay conditions: completion evidence must fingerprint the committed Git tree at its recorded candidate HEAD; terminal task contracts must be read from the proof target so a later archive cannot rewrite the meaning of an earlier epoch; active claims from canonical linked-checkout journals must remain in the ownership search even when the primary checkout's task Markdown is still `todo`; and a second task's validated completion cannot claim the same source commit through a shared candidate chain. Dirty completion content, post-target archive moves, active and completed linked-checkout claims, and an empty descendant completion have regression fixtures. These safeguards are included in the accepted design; candidate verification and a fresh independent pass are required before release.

### Compatibility

Upgrade every mutating APK invocation for the checkout before writing the new epoch. Finish any running verification or task lifecycle process before switching versions. Older executables cannot evaluate an epoch carrying the new identity. Keep the lifecycle journals with the corresponding checkout and use a compatible reader for subsequent lifecycle commands.

The final review added two conditions. The epoch-anchor terminal bookkeeping shortcut treats a predecessor without a Git HEAD as an unproven interval and then requires a declared dependency; a dependency never attributes source commits. Test child processes that run from the compiled test tree must not load tsx: its self-referencing source maps corrupt the merged coverage report.

Reference: Task 0350, Task 0351 and [merged integration recovery](guides/dag-integration-recovery.md).

## ADR-0129 - The completion gate re-proves done tasks from their persisted completion record

Status: accepted

Date: 2026-12-08

### Context

`apk task gate` and the `done` evaluator re-derived the completion candidate for a task already in the `done` state from the live HEAD and worktree. Later commits from other tasks legitimately moved that baseline-to-HEAD comparison: a later commit touching a path inside the done task's allowed scope was reported as ownership-ambiguous and failed the completed task closed (lifecycle integrity reproduction A4), and a done task whose journal predates completion records could pass or fail on live state alone. Completed history was not independently re-provable, so unrelated later work could invalidate a completed task.

### Decision

For a task in the `done` state the completion gate resolves the single persisted gate-eligible `completion` evidence record for that task and validates it against the pinned candidate instead of the live tree. Exactly one `result=pass`, gate-eligible record with a complete subject bound to a committed Git candidate, including `headSha`, is required. The pinned commit must still be retained as a commit object and be an ancestor of the current HEAD. The committed tree at the pinned commit must match the recorded baseline-aware worktree fingerprints with bookkeeping paths excluded. Every evidence-set id must resolve to exactly one passing non-completion record bound to the same candidate subject. The material contract pin, scope verification, and review/decision policy are evaluated against the pinned subject. Later unrelated commits cannot invalidate a completed task, and the live `changedFiles` override is ignored for done tasks. A done task whose journal contains no completion record is labeled legacy/unknown and fails closed with an explicit diagnostic naming the task and the missing record. Duplicated completion records, completion ownership inconsistent with the task file or the bound baseline, an unretained or rewritten (non-ancestor) pinned commit, a recorded tree that does not match the pinned commit, and an inconsistent evidence set each fail closed with a distinct reason. The gate never synthesizes a PASS.

### Compatibility

Identity-hash inputs, evidence schema enums, and run-event semantics are unchanged, so existing journals and records remain readable, and the `done` transition itself still evaluates the live gate before persisting the completion record. A legacy done task that previously could pass on live state now fails closed until its completion history is recorded or recovered by an operator. Rewritten history fails closed by design. Interleaved proven history across tasks remains a known false-negative boundary handled by bounded attribution, not by this gate.

Reference: Task 0355 and the [lifecycle integrity audit](audits/2026-12-07-lifecycle-integrity/README.md).

## ADR-0130 - Verification runs are durably journaled from start to terminal outcome

Status: accepted

Date: 2026-12-08

### Context

`apk task verify` wrote its first durable artifact only after the check loop completed: the evidence journal. A verification process that died abnormally mid-run (crash, SIGKILL, supervisor kill) left zero durable trace of the run — no run identity, no owner binding, no record that a verification was attempted, and no way to distinguish "never run" from "ran and died" (lifecycle integrity reproduction B). The agent run journal could not carry the record either: it has no append lock, requires a `RegisteredAgent` identity that ownerless diagnostic verifies lack, its event/outcome enums do not fit verification runs, and its canonical event serializer drops unknown fields.

### Decision

Every `apk task verify` run appends a `started` record to a dedicated `.agentic/verification-runs.jsonl` journal before any check executes, and a `terminal` record (`pass`, `fail`, or `interrupted`) after the check loop resolves. Appends go through a dedicated bounded append lock (`.agentic/verification-runs.append.lock`) and the existing whole-file fail-closed JSONL parsing pattern.

Record schema 1 carries: `schema`, `event`, `time`, `taskId`, `runId`, the task `owner`, the resolved owner `agent` identity when one exists, the verifying process `pid` plus its `processStart` start identity, and the `checkout` identity (`repository: git|none`, `headSha`, `baselineId`, `candidateId`, `worktreeId`). Terminal records add `outcome`, `endTime`, a bounded `reason`, and — for `interrupted` only — the `settledByRunId` of the recovery run that classified it. A `started` record may not carry outcome fields; a terminal record requires an outcome; an `interrupted` outcome requires a settler. Unknown record keys are dropped on read for forward compatibility; unknown event or outcome values, a blank line, malformed JSON, or any other schema violation is a format error that fails verification closed rather than being silently repaired.

The recorded PID plus `processStart` defends against PID reuse, reusing the liveness and start-identity pattern from the task mutation lock. Because an abnormal death leaves the `started` record unsettled, every subsequent `apk task verify` (plain or `--resume`) first runs settlement over unsettled records for the task: a dead PID classifies the run `interrupted`; a live PID whose `processStart` still matches is a genuinely running verification and is left unsettled; a live PID whose start identity differs is PID reuse and is classified `interrupted`; uncertain liveness or unavailable start identity is left unsettled rather than guessed. Settlement is diagnostic-only: it appends terminal records and reports what it classified, never refuses the current run, and never fabricates evidence.

Evidence semantics are unchanged: evidence records are still written only after checks complete, an interrupted run produces no gate-eligible evidence, and a graceful SIGTERM cancellation still produces its existing fail record plus terminal run event. Identity-hash inputs are not mutated, so existing evidence, epochs, and run journals remain readable.

### Compatibility

The journal is a new additive file; older APK versions neither read nor write it and are unaffected, and the file is excluded from file-scope bookkeeping like other lifecycle journals. The `--record` external-result path intentionally writes no verification-run records, so it keeps its current behavior. A corrupted or format-invalid journal fails verification closed until an operator removes or repairs it out of band; APK never rewrites or deletes journal history. Settlement never races the live run it observes: a running verification's own `started` record is only ever settled by a later recovery run after that process is provably dead or reused.

Reference: Task 0356 and the [lifecycle integrity audit](audits/2026-12-07-lifecycle-integrity/README.md).

## ADR-0131 - Historical done-gate re-proof is bounded by the persisted evidence set and replays captured exclusions

Status: accepted

Date: 2026-12-08

### Context

The done-state completion gate added by ADR-0129 still had two re-proof gaps (lifecycle corrective audit 2026-12-08, H1 and H3). First, the historical evidence selection re-read the whole evidence journal instead of the evidence-set declared in the persisted completion record: a completion whose evidence set was emptied or absent (legacy shape) could be re-proven with no evidence binding, and journal records appended after completion — including legitimate same-candidate re-verifications — could be selected as proof of completion. Second, the historical tree match compared the raw baseline-to-pinned diff against the recorded fingerprints without re-applying the proven other-task exclusions used at live capture, so a done task completed while another task's candidate or bookkeeping commits were interleaved inside the stale pinned range could never reproduce its recorded candidate and was permanently blocked.

### Decision

The persisted completion record's evidence set is the authoritative selection boundary for historical re-proof. Verification-check, evidence-category, and review selection — including the diverse-family assurance check — consider only journal records whose id appears in the persisted set. Records appended after completion, including legitimate same-candidate re-verifications, are never selected as historical proof of completion and remain diagnostic-only unless an operator declares them in an amended completion path. Review pass/budget consumption and frontier-usage accounting intentionally remain unconstrained over all gate-eligible records, because resource consumption is historical fact rather than proof of completion. Human-decision and attribution-approval evidence are operator-asserted authorizations evaluated independently, not journal selections.

The done transition persists an additive optional boolean `evidenceRequiredAtDone` on the completion record, true when the task policy required any verification check, evidence category, or independent review. A historical re-proof with an empty or absent evidence set fails closed: marker `true` means the record is tampered or inconsistent, marker absent means a legacy record with unknown requirements; either way the gate blocks with an explicit reason and never synthesizes a PASS. Marker `false` represents a legitimate zero-evidence completion and proceeds with an empty selection.

Live completion capture persists the exclusion set it used — normalized excluded file paths and proven other-task commit shas — as additive optional subject fields (`excludedFiles`, `excludedCommitShas`) that are not identity-hash inputs. The historical tree match subtracts the persisted excluded files from the raw diff path set before fingerprinting, alongside the existing bookkeeping and progress skips, so interleaved proven other-task commits inside the pinned range reproduce the recorded candidate. When the tree match fails and the record carries no exclusion metadata, the gate labels the completion legacy/unknown with an explicit diagnostic and fails closed through the existing comparison-unknown blocker; when exclusion metadata is persisted but the replay does not reproduce the recorded candidate, the gate reports the replay mismatch and fails closed.

### Compatibility

Only additive optional fields are introduced: existing journals and records remain parseable because absent fields parse as `undefined`, identity-hash inputs, evidence-type enums, and live done-gate behavior are unchanged, and older APK versions ignore the new fields. Legacy done tasks whose completions were recorded without an evidence set or exclusion metadata now fail closed as tampered or legacy/unknown instead of being vacuously re-proven; operators recover them through explicit record or reclaim flows, and APK never rewrites history.

Reference: Task 0362 and the [lifecycle corrective audit](audits/2026-12-08-lifecycle-corrective.md).

## ADR-0132 - Historical done-gate re-proof evaluates completion-time policy from a snapshot pinned at completion

Status: accepted

Date: 2026-12-08

### Context

The done-gate re-proof added by ADR-0129 and bounded by ADR-0131 still evaluated several policy inputs against live state at re-proof time: the agent registry (completion-recorder and reviewer gate eligibility), the dependency tasks' current task-file states, human-decision records, the reconciliation journal, and review/frontier resource consumption counted from the live journal and worker session history. Legitimate post-completion activity — a later frontier review spend against the same task, a retrospective operator changes-required decision, a later reconciliation of the historical range, an agent-registry change, or a dependency task being reopened — could flip a legitimately completed task to BLOCKED on re-proof, silently re-judging a completion against policy that was not true when it was recorded. The completion record is the single persisted proof of completion; policy inputs that later activity may legitimately move must not re-evaluate it.

### Decision

The done transition pins a `completionTimeSnapshot` object on the persisted completion record, computed from the gate result and live lifecycle reads inside the same mutation lock. The snapshot captures exactly the policy inputs a historical re-proof must not re-evaluate against live state:

- `agentIds`: the sorted registered-agent id set at done time. Historical gate eligibility — the completion recorder and gate-eligible review/decision records — is evaluated against this set instead of the live registry.
- `dependencyIds`: the task's declared `dependsOn` set at done time. A historical re-proof requires the live task-file declaration to still match the snapshot as a set and then does not read dependency task states; a dependency's current lifecycle belongs to that dependency's own completion proof. A mismatch fails closed as an inconsistent snapshot.
- `decisionIds`: the ids of the human-decision records that existed at done time. Only those decisions are assessed; decisions recorded after completion are diagnostics only, and reopening remains an explicit operator path (release, reclaim, or an amended completion), never a silent gate flip.
- `reconciliationId`: the id of the reconciliation record latest at done time, or an explicit `null` when none existed. A historical re-proof resolves exactly the pinned record; additional reconciliation records appended after completion are diagnostics only. A snapshot referencing a missing or ambiguous reconciliation id fails closed as tampered/inconsistent.
- `reviewUsage`: the review pass count and frontier pass/run consumption as computed by the gate at done time. Historical budget and frontier accounting uses these pinned values instead of re-counting the live journal or reading worker session history.

Snapshot parsing is strict on read: unknown top-level or `reviewUsage` keys, missing fields (including a missing `reconciliationId` — `null` must be explicit — and a missing `reviewUsage` object), and malformed structures fail the whole evidence-journal read closed, so a malformed snapshot can never degrade into a legacy/unknown interpretation or a synthesized PASS. The snapshot is only allowed on `completion` evidence records. A legacy completion record without a snapshot fails closed as legacy/unknown with an explicit blocker; a snapshot that omits its own recording agent fails closed as inconsistent. Live (non-historical) gate evaluation is unchanged: it still reads the live registry, dependency states, decisions, reconciliation journal, and resource consumption. The snapshot write at done is all-or-nothing — if any snapshot input cannot be read, the completion is not recorded.

### Compatibility

Only an additive optional field is introduced on completion records. Existing journals remain parseable because an absent snapshot parses as `undefined` and the record is treated as legacy/unknown on historical re-proof; identity-hash inputs are unchanged (the snapshot is not part of the candidate subject or its identity hash); and older APK versions ignore the field. Legacy done tasks now fail closed on re-proof with an explicit legacy/unknown reason instead of being re-judged against drifted live state; operators recover them through explicit record or reclaim flows, and APK never rewrites history.

Reference: Task 0363 and the [lifecycle corrective audit](audits/2026-12-08-lifecycle-corrective.md).

## ADR-0133 - The done transition is crash-consistent and duplicate completions are resolved by append-only operator classification

Status: accepted

Date: 2026-12-08

### Context

`doneTask` sequences four durable writes: the `completion` evidence append, the task-file `State: done` write, the run-log done-event append, and the shared-reservation release. A crash between any pair left state that a later run could not safely resolve (lifecycle corrective audit 2026-12-08, H4). A crash after the completion append left the task `doing` with a completion record already persisted; the pre-fix re-run appended a second completion record, which the historical done gate then failed closed on permanently, with no supported resolution short of forbidden journal editing. A crash after the task-file write left a done task whose run-log done event was missing; the pre-fix re-run rejected it (`expected one of: doing, review`), so the transition could never complete and the reservation leaked. A crash before the reservation release leaked the reservation, clearable only through the terminal recovery path. The completion append also had no uniqueness guard, so repeated or concurrent appends could duplicate the record.

### Decision

The persisted completion record is the durable proof of the gate decision, and every step of the done sequence is resumable from it:

- The completion append is guarded inside the append lock and refuses a duplicate completion record for the same task, so repeated or concurrent appends fail closed.
- A `done` re-run on a `doing`/`review` task first selects the task's completion records, honoring committed completion-deduplication classifications. A single gate-eligible pass record carrying a completion-time snapshot, recorded by the same agent and bound to the same candidate subject, is reused: the re-run skips the append, writes `State: done`, and appends the run-log done event with the persisted completion run id. A record that is not a gate-eligible pass, was recorded by a different agent, or is bound to a different candidate fails closed instead of appending.
- A `done` re-run on a done task resumes the missing done event from the persisted completion record. It requires the registered task owner and a resumable reservation — live and owner-matched in this checkout, or released by a committed terminal recovery — appends the done event bound to the persisted completion run id, and releases the reservation. It never re-appends completion evidence and never re-runs the gate: the done state is already published, and the historical gate re-proves the record downstream. A done task whose run log already contains exactly one done event keeps the historical rejection verbatim; any other run-log ambiguity fails closed.
- Duplicate gate-eligible completion records are resolved only by the supported operator path: `apk task recover <task-id> --keep-run-id <run-id> --actor <human-id> --reason <text> --apply` appends one committed recovery record classifying the named run as kept and the remaining gate-eligible completion records as duplicates. The historical gate and the done transition both select completion records through the committed classification. Re-applying the same classification is idempotent; re-classification with a different kept run id is refused because the recovery journal is append-only and a classification is a permanent operator decision. Classification never transfers ownership, never writes evidence, and never changes lifecycle state.

### Compatibility

The changes are additive: the completion append gains an optional uniqueness guard, the done re-run paths are new resumable branches, and the recovery journal gains an optional `completionDedup` classification payload whose absence preserves the existing terminal-recovery semantics. Existing journals, records, and completed transitions remain readable and unchanged, and identity-hash inputs are untouched. Duplicates left by a pre-fix crash still fail closed until an operator classifies them; APK never rewrites or deletes evidence to resolve ambiguity. Legacy done tasks without a completion record keep failing closed as legacy/unknown under ADR-0129.

Reference: Task 0364 and the [lifecycle corrective audit](audits/2026-12-08-lifecycle-corrective.md).

## ADR-0134 - Historical evidence-set validation is role-based and diverse-assurance completions persist every contributing review

Status: accepted

Date: 2026-12-09

### Context

The historical done-gate re-proof (ADR-0129, bounded by ADR-0131) required every evidence-set id to resolve to exactly one passing non-completion record bound to the completion candidate. The live gate, however, legitimately persists the selected review id even when that review is non-passing: when the review budget is exhausted and a current `accept-current` decision resolves the structured `review-budget-exhausted` condition, the gate passes and `done` records the non-passing review id in the authoritative evidence set. Such a completion passed the live gate but could never re-prove historically — the evidence-set validation rejected the non-passing review record and permanently blocked a legitimately accepted completion (lifecycle corrective audit 2026-12-09, H6). Separately, for a diverse-assurance task the historical gate requires at least two model/resource families among the current passing reviews inside the persisted evidence set, but the done gate persisted only the single selected review id; because historical selection is bounded by the persisted set, the family check collapsed to one family and produced a hard blocker that `accept-current` cannot resolve — a diverse-assurance completion could never re-prove historically (H5). The H5 policy class is currently latent: the canonical policy resolver cannot emit `diverse` assurance (the risk map caps at `independent`, every trigger raise and rule floor caps at `independent`, tag rules carry no assurance field, and gate call sites resolve policy without options), so the defect is a soundness gap for the day policy starts requiring diverse assurance rather than a live blocker.

### Decision

- Historical evidence-set validation is role-based: every id must still resolve to exactly one journal record that is not a completion record and is bound to the same candidate; review-type records are accepted regardless of `result`, because review acceptability is decided by the review assessment plus the completion-time snapshot decisions (exhaustion or `accept-current`). Every other evidence role — verification checks, evidence categories, attribution approval — keeps requiring `result=pass`.
- When the done-time gate evaluates the diverse-assurance check and it passes (at least two current passing reviews with resource families bound to the candidate), the gate persists every contributing review id — each current passing review with a `resourceFamily` bound to the candidate — into the evidence set, keeping the selected review as the latest current one, so the authoritative evidence set retains at least two model/resource families for historical re-proof. The contribution predicate is exposed as `diverseAssuranceContributingReviews` for direct regression coverage.
- Neither change synthesizes a PASS: the historical gate still requires the selected-review assessment, the pinned provenance, the tree replay, and the snapshot decisions, and a non-passing review remains a hard blocker unless a current `accept-current` decision resolves the structured exhaustion condition.

### Compatibility

The changes are additive and touch no record schema: no new fields, no identity-hash input mutation, and whole-file fail-closed parsing is preserved. Existing completion records remain readable and unchanged. Records persisted by a pre-fix `accept-current` completion — previously blocked on historical re-proof by the passing-requirement — now re-prove as intended. A diverse-assurance completion persisted by a pre-fix gate still fails closed because its evidence set lacks the second family; no such record can exist while the canonical policy cannot require diverse assurance, and APK never rewrites history. Tampered or emptied evidence sets, out-of-set journal records, and legacy empty sets keep failing closed exactly as before.

Reference: Task 0368 and the [lifecycle corrective audit](audits/2026-12-08-lifecycle-corrective.md).

## ADR-0135 - Historical tree replay fingerprints every candidate file class and pins attribution approval to completion-time inputs

Status: accepted

Date: 2026-12-09

### Context

The historical done-gate re-proof re-derives the committed tree at the pinned completion head and compares it with the recorded baseline-aware fingerprints (ADR-0129, ADR-0131, ADR-0132). Its replay fingerprinter understood only regular blob modes (100644/100755), while live candidate capture fingerprints symlinks as `{type:"symlink", targetBase64}` over the worktree target bytes and nested repositories/gitlinks as `{type:"nested-repository", commitSha}` over the checked-out nested HEAD. Any completion whose candidate diff included a symlink or a submodule/gitlink change therefore re-proved `undefined` and failed permanently with "Baseline-aware Git comparison could not be established" — a legitimately completed task could never re-prove historically (lifecycle corrective audit 2026-12-09, H7). Separately, historical attribution-approval selection consulted live state: it chose the latest fresh `accept-attribution` decision from the live journal, including decisions appended after completion, and validated it against live `rev-parse HEAD`, including post-completion commits. A decision recorded after completion could be honored for a historical verdict, and a later split edit of an approved path could produce an ownership-dividing scope violation against a completion whose approval was already recorded and gate-eligible at done time (H8). Both defects let post-completion journal or history activity alter a historical verdict, in either direction.

### Decision

- Historical tree replay reproduces the live capture material shapes exactly: mode 120000 is fingerprinted as `{type:"symlink", targetBase64}` from the committed blob bytes read with `git show` (no filters), and mode 160000 is fingerprinted as `{type:"nested-repository", commitSha}` from the recorded gitlink tree entry. Every other mode still fails closed. Live capture and identity-hash inputs are unchanged; replay only extends which committed classes it can fingerprint.
- The committed blob is canonical for replay while live capture hashes worktree bytes. When configured EOL conversion or clean filters make worktree bytes diverge from the committed blob, the replay fingerprint mismatches and the re-proof fails closed through the existing comparison blocker. Replay never materializes files, never applies or runs clean/smudge filters, and never synthesizes a PASS; divergence is a documented limitation, not a re-proof path. This matches the pre-existing fail-closed behavior of staged candidate checks under EOL conversion and custom filters.
- Historical attribution approval is pinned to completion-time inputs: only `accept-attribution` decisions whose ids the completion-time snapshot pinned are eligible for selection (still requiring freshness against the completion subject and a registered, non-self actor), and validation runs against the baseline-to-pinned-completion-head history recorded in the completion subject instead of live `rev-parse HEAD`. The live working-tree overlap check applies only to live validation, because current edits are outside the historical candidate. Decisions appended after completion and HEAD movement after completion are diagnostics only and cannot alter the historical verdict in either direction.
- Every new option is additive and optional. Live callers — review flows, `verifyTask`, evidence append, and the live gate — keep live selection, live HEAD validation, and the live working-tree overlap check byte-identically.

### Compatibility

No record schema changes, no identity-hash input mutation, and whole-file fail-closed parsing are preserved; existing completion records remain readable and unchanged. Completions with symlink or gitlink candidate diffs persisted by a pre-fix gate — previously blocked forever on historical re-proof — now re-prove as intended when their other evidence is intact. An `accept-attribution` decision appended after completion is no longer honored historically, and a historical approval recorded before completion is no longer invalidated by post-completion commits touching approved paths. Completions whose worktree bytes diverge from committed blobs under configured EOL conversion keep failing closed, now explicitly documented. Tampered snapshots, unknown decision ids, unretained pinned commits, and malformed trees continue to fail closed exactly as before.

Reference: Task 0369 and the [lifecycle corrective audit](audits/2026-12-08-lifecycle-corrective.md).

## ADR-0136 - Done pins the gate-evaluated decision set, validates reused records against the evaluated baseline, and keeps the terminal reservation on run-log failure

Status: accepted

Date: 2026-12-09

### Context

The lifecycle corrective audit (lifecycle corrective audit 2026-12-08, task C) found three consistency defects in the `done` transition. H9: the completion record pins `decisionIds` from a snapshot read taken after gate evaluation, while the live gate evaluates decisions in its own earlier read; a `changes-required` decision appended in between can be pinned without having been gate-evaluated, or evaluated without being pinned, and the historical re-proof — which filters decisions by the pinned set — can then diverge from the live verdict in either direction. The journal-level changed-while-reading guard refuses appends that race an in-flight read, but an append completing cleanly between the two reads slips through. H11: the Window A reuse path validated the persisted completion record's `candidateId` and `worktreeId` but not `baselineId`, which `candidateId` does not incorporate; after a release + re-claim or a no-op epoch with unchanged content, a record bound to a superseded baseline was silently reused. H12: a caught run-log append failure after `State: done` was published released the terminal reservation unconditionally, leaving a done task without its done event and without a reservation — a state less recoverable than the 0364 Window B crash, requiring operator terminal recovery instead of a plain done re-run.

### Decision

- `doneTask` reads the human-decision set before gate evaluation and pins that set into the completion record. Immediately before the completion append it re-reads the decision set and fails closed through the existing gate-error path, with an additional blocker, if the append-only set changed in either direction. Because the journal is append-only and the gate's internal read is taken between the two reads, an unchanged set proves the gate evaluated exactly the pinned decisions; any change fails closed instead of pinning an unevaluated set.
- The reuse path additionally requires the persisted record's `subject.baselineId` to match the baseline the gate evaluated. A superseded baseline reuses the existing candidate-changed fail-closed blocker instead of appending or resuming.
- A run-log append failure no longer releases the terminal reservation. The done transition throws an error naming the run-log failure and the kept reservation, so a done re-run enters the existing Window B resume path: it appends the missing done event bound to the persisted completion run id, never re-appends completion evidence, and never re-runs the gate. Release, block, and cancel transitions keep their existing release-even-on-run-log-failure behavior (ADR-0120); the keep-held behavior is specific to done, whose sequence has a resume path.
- No new locks or lock ordering: revalidation uses existing evidence-journal reads, avoiding holding the evidence append lock across the gate. The gate signature, the live gate input reads, and the agent/reconciliation snapshot read positions are unchanged.
- Audit H13 is closed as fault-injection test coverage: a run-log append failure leaves the reservation held and the missing done event resumable; concurrent `changes-required` probes across the done transition cannot leave a pinned decision the gate never evaluated nor a snapshot-less record; and an unreadable reconciliation journal aborts done without a completion record. The abort-without-record property needed no production change — the 0363 all-or-nothing snapshot write and the gate's unreadable-reconciliation blocker already provide it — it is now covered.

### Compatibility

No record schema changes, no identity-hash input mutation, and no new options. The reuse path becomes stricter: a completion record bound to a superseded baseline now fails closed instead of being reused. The run-log failure path becomes self-recovering: the kept reservation is released by the resuming done re-run, and no operator recovery is required. The doneTask combined run-log-and-release error branch is unreachable by construction now that release is only attempted when the run-log append succeeded, and it was removed; the transition path's combined error is unchanged. Existing completion records remain readable and unchanged, and a done re-run on a fully completed task keeps its historical rejection.

Reference: Task 0370 and the [lifecycle corrective audit](audits/2026-12-08-lifecycle-corrective.md).

## ADR-0137 - Verification-run journal appends enforce journal containment, reads are bounded, and structural lifecycle inconsistencies fail closed

Status: accepted

Date: 2026-12-09

### Context

The lifecycle corrective audit (lifecycle corrective audit 2026-12-08) found three durability defects in the verification-run journal. V3: `appendVerificationRunRecord` validated only the lock path while `readVerificationRunRecords` validated the journal path, so a symlinked `.agentic/verification-runs.jsonl` accepted appends that wrote through the link into an outside file while every read of the same journal was refused — an asymmetry that let a compromised or mistaken checkout escape-write outside the repository. V4: reads were unbounded; gate/verify evaluation and settlement parsed the whole file with no byte, line, or record cap, so an oversized journal was accepted with no diagnostic. V2: the journal was accepted with structurally inconsistent lifecycles — a terminal record without any started record, duplicate terminals for one run, conflicting outcomes for one run, a terminal `endTime` before the started record time, a run identifier reused across tasks, and a `settledByRunId` reference with no started record; settlement detected only duplicate started records.

### Decision

- Append containment symmetry: the unlocked append helper resolves the journal through `resolveContainedAgenticPath` immediately before every mutation, covering both the public append and the settlement terminal loop. A symlinked or escaping journal is refused on both paths and is never written through.
- Bounded reads mirroring the lifecycle-sources precedent: an 8 MiB per-file bound (`MAX_VERIFICATION_RUN_JOURNAL_BYTES`, matching `MAX_LIFECYCLE_FILE_BYTES`) and a 20,000-record bound (`MAX_VERIFICATION_RUN_RECORDS`). The reader lstat-checks the size, opens with `O_RDONLY | O_NOFOLLOW`, rechecks the opened handle, reads a size-plus-one sentinel, and refuses a journal that changed while reading. Bound breaches and integrity refusals throw `TaskVerificationRunJournalError` with explicit diagnostics naming the offending line numbers and run identifiers; nothing is silently truncated or dropped, and a missing journal still reads as empty.
- Structural lifecycle validation runs over the whole journal inside `readVerificationRunRecords` before any task filtering, so settlement and every filtered read fail closed on: terminal-without-started; duplicate terminals for one run, annotated when the outcomes conflict; a terminal `endTime` before the started record's time — compared against the started record, not the terminal's own `time`, because the real flow legitimately computes `endTime` before the append default; a run identifier reused across tasks; and a `settledByRunId` reference with no started record anywhere in the journal. The dangling check is existence-based, not order-based, because the real settle window appends the settlement terminal before the recovery run's own `started` record.
- Duplicate-started detection stays solely in settlement, preserving its existing semantics; the read path does not add it. The caps are generous fail-closed protection, not aggressive truncation: 8 MiB holds tens of thousands of realistic records and 20,000 records spans years of verification runs.

### Compatibility

No record schema changes, no identity-hash input mutation, and whole-file fail-closed parsing are preserved; existing journals remain readable and unchanged. Append behavior becomes stricter: a symlinked journal is refused instead of written through. Oversized journals and journals with the structural inconsistencies above now fail closed with `TaskVerificationRunJournalError` instead of being accepted. A crash inside the settlement window (terminal appended, recovery `started` never appended) leaves a permanently dangling `settledByRunId` that fails closed until an operator repairs it out of band; the guide documents the sanctioned repair.

Reference: Task 0365 and the [lifecycle corrective audit](audits/2026-12-08-lifecycle-corrective.md).

## ADR-0138 - Crash-consistent verification evidence publication is proven: orphan evidence stays candidate-bound, is named by settlement, and needs no protocol change

Status: accepted

Date: 2026-12-09

### Context

The lifecycle corrective audit (lifecycle corrective audit 2026-12-08) found V1: the `apk task verify` help claimed a run killed abnormally "writes no evidence", which is false inside the publication window between the per-check evidence appends and the terminal run-event append of `verifyTask`; the audit classified this PARTIAL (low-medium severity) with an owner decision of proof-first — prove the behavior or fix it — and required the help-text correction before release. The audit also flagged a nested-lock inversion risk to assess before any protocol change: evidence appends hold `.agentic/evidence.append.lock` while the run journal holds `.agentic/verification-runs.append.lock`. Task 0366 required crash-injection proof with no mocks for the crash, answers for the behavior questions (orphan-evidence gate eligibility, `--resume` recovery, unambiguity and repeatability, partial results of required checks, a second crash in the window), a corrected help claim, an orphan-evidence diagnostic in the recovery path, and this record.

### Decision

- Proof by crash injection: the test harness spawns a real `apk task verify` child, SIGKILLs it inside the publication window (gated by a marker file placed outside the git worktree so candidate stability is untouched), and asserts the resulting state. Proven behavior: the orphan evidence record is gate-eligible — `isGateEligibleEvidence` reads only the record's own flags and the registered-agent set, with no journal cross-reference — and stays bound to its recorded candidate subject, so the gate and `--resume` honor it; in-process resume recovers repeatably (the crashed run is settled `interrupted` by the recovery run's ID and gate-eligible PASS evidence is reused); partial required-check results resume correctly for mixed pass/fail outcomes; a second crash in the window compounds without corrupting settlement, because each crash leaves exactly one unsettled started record plus its orphan evidence and recovery names each; and a zero-evidence partial state (report profile with no selected evidence) resumes by rerunning.
- No publication-protocol change: the architecture is proven correct for the demonstrated behavior. Evidence appends and the terminal append are independent lock-protected appends; recovery treats a missing terminal as `interrupted` rather than attempting to roll back or complete evidence; gate and resume selection are evidence-record-local and candidate-bound, so orphan or stale records cannot fabricate a PASS for a changed candidate. No synthetic PASS is introduced on any path.
- Nested-lock inversion assessment: no inversion risk exists. `appendTaskEvidence` holds only `evidence.append.lock`, `readTaskEvidence` is lock-free, and settlement holds only `verification-runs.append.lock` while now reading evidence lock-free inside it. No code path acquires both locks in opposite order, so there is nothing to mitigate.
- Orphan-evidence diagnostic: `settleInterruptedVerificationRuns` performs a best-effort `readTaskEvidence(rootDirectory, taskId)` inside the settlement lock and emits one aggregate diagnostic naming every evidence record whose run ID is started but has no terminal record — "appended without a terminal run event" — listing the record and run IDs and stating the supported resolution: the records remain bound to their recorded candidate and are honored by the gate and `--resume`, and the recovery run settles the owning runs as interrupted when process liveness is proven. A read failure degrades to a skipped-check diagnostic and never fails settlement.
- Documentation alignment: `TASK_VERIFY_HELP_TEXT`, `docs/task-system.md`, and `docs/guides/verification-timeout-recovery.md` now state the proven window semantics — a killed run can leave gate-eligible evidence on disk; that evidence is gate-eligible only while bound to the current candidate; the next verify names such evidence in its settlement diagnostics. The false no-evidence claim does not ship.

### Compatibility

No record-schema, identity-hash, gate, or journal changes; settlement output gains only an additive diagnostic, and existing journals and evidence files remain readable and unchanged. The help-text and documentation corrections fix an accuracy defect rather than altering a contract.

Reference: Task 0366 and the [lifecycle corrective audit](audits/2026-12-08-lifecycle-corrective.md) (V1).

## ADR-0139 - Run-level concurrency semantics: a terminal fence, publish-then-settle ordering, and confirmed-dead settlement, with concurrent same-task runs admissible and no global lock

Status: accepted

Date: 2026-12-10

### Context

The lifecycle corrective audit (lifecycle corrective audit 2026-12-08) recorded V2 as a confirmed design gap (low-medium severity): there is no run-level mutual exclusion, and the journal could be made ambiguous by concurrent verification runs. Three concrete races were proven against the pre-fix code. Race X: `settleInterruptedVerificationRuns` could classify a live run as `interrupted` on a single transient "dead" liveness reading, and the live run would later append its own terminal, leaving two terminal records for one `runId` with conflicting outcomes (`interrupted` plus `pass`/`fail`) — a silently gate-ambiguous journal. Race Y: a recovery run that died between appending a settlement terminal and appending its own `started` record left a permanently dangling `settledByRunId` (the structural case documented in ADR-0137). Race Z: two concurrent `verify` runs on the same task each append their own `started` with a distinct `runId`; the journal stays valid and the gate reads evidence rather than the journal, so this is ambiguous rather than unsound. The owner decision (confirmed 2026-12-08) required proof of the consequences of concurrent runs, documented admissible semantics, and — where evidence integrity or recovery is actually violated — minimal coordination through the existing task/checkout ownership architecture, with no global verification lock and no serialization of independent tasks. The TOCTOU between interruption detection and a new `started` publication had to be checked separately.

### Decision

- Terminal fence (closes Race X at the write path): `appendVerificationRunRecord` re-reads the journal under the append lock before appending a `terminal` record and refuses a second terminal for a `runId` that already has one, throwing `TaskVerificationRunConflictError` naming the existing outcome and its `endTime`. Evidence already appended stays bound to its recorded candidate; a duplicate terminal is never written, so the journal cannot gain two conflicting outcomes for one run. The fence is scoped to the single `runId` being appended and adds no cross-task coupling.
- Publish-then-settle ordering (closes Race Y): the new `startVerificationRun` helper appends the recovery run's own `started` record first and then performs settlement within the same append-lock acquisition, excluding the recovery run's own `runId` from the settlement candidates. Because the recovery `started` record is durable before any settlement terminal that names it, `settledByRunId` always resolves to a published `started` record and the dangling-reference window is closed for the `verifyTask` path. `verifyTask` now calls `startVerificationRun` instead of `settleInterruptedVerificationRuns` followed by a separate `started` append.
- Confirmed-dead settlement (closes the transient-read trigger of Race X): settlement re-reads liveness before classifying a run `interrupted`. A run is settled only on two consecutive dead readings; an inconsistent reading (a transient dead followed by a non-dead) leaves the run unsettled with the explicit reason "process liveness readings are inconsistent; interruption cannot be proven". A single transient reading can no longer misclassify a live run.
- Concurrent same-task runs are admissible, not fenced (Race Z): each run owns its own `runId` and its own `started`/`terminal` pair; settlement is per-task and never serializes independent tasks. A run whose recorded process is still alive with a matching start identity is left unsettled and named by the settlement's "still in progress" diagnostic, so a concurrent run is surfaced rather than silently absorbed. No global verification lock is introduced and no cross-task mutual exclusion is added; parallel development of independent tasks is unaffected.
- Detection stays where it was: duplicate-`started` detection remains a read/settlement-time concern and terminal-without-started, duplicate-terminal, `endTime`-ordering, cross-task `runId` reuse, and dangling-`settledByRunId` remain read-time structural checks (ADR-0137). This task adds the write-path fence and the ordering/hardening above; it does not move detection into the append path beyond the terminal fence.

### Compatibility

No record-schema, identity-hash, gate, or evidence changes; existing journals and evidence files remain readable and unchanged. Appends become stricter: a second terminal for an already-settled `runId` is refused with `TaskVerificationRunConflictError` instead of being silently duplicated, and a recovery run's `started` record is now durable before its settlement terminals. The dangling-`settledByRunId` structural case can no longer arise from the `verifyTask` path, but journals written by earlier versions may still contain it and continue to fail closed until repaired out of band; the sanctioned repair (append the missing recovery `started` record, or follow the operator journal-repair procedure) is unchanged. Settlement output gains only the additive "liveness readings are inconsistent" unsettled reason.

Reference: Task 0367 and the [lifecycle corrective audit](audits/2026-12-08-lifecycle-corrective.md) (V2).

## ADR-0140 - Linux verification shells wait for durable guardian admission

- Status: accepted in task 0357; real Linux SIGKILL/SIGTERM, pre-admission death, stopped-guardian, PID-reuse, same-session subgroup and escaped-session marker tests are the decision evidence.
- Context: A detached shell can outlive a SIGKILL of the verifying APK process. Journaling after shell spawn leaves an admission race and a numeric PID alone cannot authorize termination.
- Decision: Use a Linux guardian as process-group/session leader. It admits work only over a private pipe after a bounded receipt has been synchronized. Closing the pipe stops the group while its leader still anchors the identity. Keep started/terminal journal records backward-compatible; store per-run guardian receipts in the originating checkout, bound by run ID and containing kernel start ticks, boot ID and PID namespace. A durable empty run header differentiates pre-admission interruption from a missing marked receipt, and recovery inspects surviving session membership without signaling recorded PIDs. A descendant that leaves the group or session while retaining its inherited environment is detected through an opaque `APK_VERIFICATION_RUN_TOKEN` marker. A stalled guardian results in bounded failure and an unsettled run; a dead, unsettled run with unresolved containment blocks new checks of that task in the same checkout.
- Publication fence: verification admission and terminal publication take the shared per-task coordination lock, the same lock `done`, claim/epoch/recovery and workspace cleanup use. Cleanup holds it across preservation, final revalidation and native removal, so a supported verification writer either publishes into the preserved window or observes removal and fails closed. The lock order is workspace mutation lock, then shared task lock, then checkout-local append/task lock. Verification does not hold the shared lock across command execution. Verification fences use a wider contention timeout than the default ownership mutation because preservation can be filesystem-bound. The timeout is a contention bound, not a safety bypass: if admission or terminal publication cannot acquire the lock, verification fails and leaves the run unsettled rather than publishing outside the fence.
- Consequences: One Node process and one durable receipt append per shell check. No global scheduler or cross-task serialization. **No absolute orphan-free guarantee:** a descendant re-executed with a cleared environment (`env -i`), a non-dumpable or unreadable `/proc/<pid>/environ`, an independently lost guardian, inaccessible process metadata, non-Linux hosts, builtin APK operations, or an external writer bypassing the shared lock can escape detection/coordination; such uncertainty is documented and may require an operator to inspect and terminate out of band. Receipt data must not be discarded as a generic ignored artifact or recast as proof of verification.

## ADR-0141 - Preserved lifecycle receipts are read-only authoritative sources and cleanup publishes them under a writer fence

Status: accepted in task 0359.

A linked checkout owns its own baseline/epoch chain and its verification process identities. Appending raw baselines to the primary checkout's active journal flattens independent chains and may invalidate historical proofs. Making a checkout-local verification journal active in another checkout could also change recovery authority.

`apk workspaces preserve <id>` inventories an exact native-registered APK-owned source, validates the existing bounded authoritative merged readers, and hashes bytes by relative path. `--apply` publishes a repository-local, content-addressed JSON receipt under the canonical Git common directory: one virtual source with the original UTF-8 journal bytes, per-file SHA-256, source identity and registered HEAD. It rechecks source bytes before publication, uses exclusive, synchronized staging, and reads exact bytes back. Identical content reuses the receipt only if it is a single-link, owner-private regular file inside an owner-private directory. If interrupted after exclusive link publication but before unlinking its staging name, a second link remains and reuse refuses. First stop writers; inspect ownership/mode, real containment, device/inode and digest of both names without following symlinks. A current writer stages `.apk-lifecycle-snapshot-*.tmp` in the Git common directory; earlier writers staged `.snapshot-*.tmp` in the preservation directory. Only if a specific private staging name is proven to be the exact interrupted alias of the same intact receipt may an operator unlink that staging name alone and retry. Leave the receipt and every unknown alias intact; no blanket deletion or automatic orphan cleanup. Apply currently requires verifiable POSIX ownership and permissions. The receipt is never fetched from another repository, is not portable through Git commits, and can contain private fields verbatim. Never publish receipts to a branch or share them as review evidence; report hashes and sanitized outcomes instead.

Lifecycle readers admit each receipt as a separate immutable source: original path bytes, per-file size and SHA-256, protocol and source binding are validated; receipts are bounded per file, per snapshot and in total; an unexpected, duplicate, malformed, conflicting or unreadable receipt makes discovery incomplete rather than silently absent. Evidence, recoveries, reconciliations, agent/run records and verification runs merge by their canonical identities with identical cross-source records deduplicated and true conflicts refused. Baseline/epoch journals are still validated as independent source chains before merge; historical Gate reads the merged baseline for a done task, so a baseline that lived only in the removed checkout or its receipt remains authoritative. Differential diagnostics and source labels are retained. A missing completion or snapshot still fails closed; no legacy or preserved record becomes a synthetic PASS.

Guardian receipts are preserved because they are lifecycle bytes, but they are never consulted as signal authority. Active process recovery continues to inspect only the originating checkout and never sends a signal from repository data.

Ordinary cleanup publishes the same receipt immediately before exact native removal while holding the shared per-task coordination lock. Supported lifecycle writers for that task take the same lock at admission/publication boundaries; the terminal run record is visible before its run is considered settled, and completion/claim/epoch/recovery already use it. The workspace mutation lock is acquired before the shared task lock, then checkout-local locks. This closes the observed append-versus-native-removal window for supported commands and makes `completed in linked workspace -> preserved -> removed -> historical Gate` provable. Independent workspaces and tasks are not serialized. APK cannot fence an external process that writes `.agentic` or mutates Git without APK; such writers remain explicitly out of scope and their uncertainty fails closed rather than authorizing cleanup.

`inspectWorktreeContents` excludes only exact APK lifecycle files and known APK lifecycle directories from the structural dirty check. `agents`/`runs` and the journals are preserved before removal. `reviews`, `sessions`, `perf`, `task-locks` and `verify` are transient coordination/observation state: they are removed with the checkout but are never completion evidence, and review evidence remains in the evidence journal. Unknown `.agentic` files (including an untracked `config.json`) and unknown nested records still hold cleanup. Non-lifecycle ignored artifacts (build output, `node_modules`, `.next`, arbitrary `tmp`, nested repositories, symlinks and unreadable paths) still hold cleanup; there is no category-based force cleanup or owner-authorized discard path in this sprint. Untracked non-ignored files that were archived are removed with an exact path-scoped native `git clean` immediately before native worktree removal; no global clean and no force flag is used.

Admission is bounded to 32 preserved sources in total. That is a practical fail-closed limit, not a consolidation strategy: beyond it, historical Gate discovery is incomplete until an operator archives or removes old receipts. A future index/consolidation design must preserve content addressing and provenance.

Compatibility boundary: receipts are additive and ignored by earlier APK versions at read time, but an earlier APK version can remove a workspace without publishing or fencing, and therefore cannot be mixed with v0.6.6 cleanup on the same repository. The protocol name is versioned and an unknown protocol is refused. Private receipts are owner-only local state, are not committed, and do not travel with a push; a fresh clone cannot prove history from another machine's receipts.

## ADR-0142 - Separate completion ownership from the attribution baseline

The first claim or current epoch remains the Git attribution anchor. A
completion can belong to a later owner when one validated source-local
journal traces relinquishment and claim to that owner. Recovery transfers
must also match the settled operator recovery transaction. Ordinary owner
changes require matching release and claim events from the run journal. An epoch carries
attribution and cannot itself authorize a new owner.

Publication and historical replay use the same ownership proof. New
completion snapshots pin a digest of the observed baseline trail. A legacy completion
can re-prove using pre-completion records and its retained evidence without
an additional completion or any rewrite. Divergent trails, unsupported
transfers, pending recovery, and incomplete authority refuse completion.

## ADR-0143 - Proposed source-local authority with bounded archive reads

Status: proposed for operator approval in task 0374.

Retain raw journals and repository-bound immutable receipts. Separate live
and archived discovery budgets, establish complete key/source coverage and
preserve independent claim/epoch chains. Share a command-local validated
snapshot and evaluate a rebuildable index only if proof-inclusive results
justify it. An index cannot authorize a verdict or destruction by itself.
Replacing authoritative storage or raising the global cap alone has higher
migration or correctness exposure. Require original-byte parity and fallback
or explicit refusal on incomplete reads.

## ADR-0144 - Proposed checkout admission and durable workspace settlement

Status: proposed for operator approval in task 0374.

Capture the checkout generation before work and revalidate the same token
at publication. Cleanup uses durable intent and complete cross-source
conflict validation under a common final publication boundary. Hold the
intent fence across process loss and revalidate authority and the exact
native outcome before idempotent settlement. Keep
existing task ownership and local append checks in their validated lock order.
Require real-process barriers and interruption tests. Releases qualify a
single-mutator-version local filesystem scope; older binaries may bypass
markers. Keep receipts and phase evidence through rollback and defer physical
garbage collection or relocation until separately qualified.

## ADR-0145 - Proposed bounded correctness sprint before v0.6.6

Status: proposed for operator approval in task 0374.

Qualify correctness fixtures, bounded source authority and safe publication
before 0361. Keep 0375 ownership replay and the original historical proofs as
regressions. Reuse current CLI, Gate, Git and public facades. Introduce only
the seams needed for this sprint, defer broader batching, module decomposition
and DX to proof parity and measured gains, and preserve exact-SHA release
qualification and separate operator publication authorization.

The [Research D package](research/v066-roadmap/README.md) records the alternatives,
migration, targets and acceptance criteria for these proposals.

## ADR-0146 - Hosted release-candidate selection by repository variable and incremental coverage merge

Status: accepted in task 0382 under the operator-approved v0.6.6 corrective roadmap (C6).

The exact release-candidate Quality job from 0380 is selected by the repository
variable `APK_RELEASE_CANDIDATE_BRANCH` instead of a branch name in the
workflow. It still runs only for same-repository pull requests and still checks
out and asserts the pull request head SHA. An unset or empty variable selects no
release-candidate job; the operator sets and clears it per release.

`test:coverage` passes `--merge-async` to c8. On a 7 GB Linux host, the
synchronous merge of about 3.5 GB of V8 coverage aborted with exit 134 on the
default Node heap after all tests passed; with the incremental merge the same
command completes with a peak resident size of about 0.5 GB. Thresholds,
reporters, include and exclude sets and the test list are unchanged. Raising the
Node heap was rejected: it hides growth and depends on host memory.

Both Quality jobs time out after 45 minutes. Canonical `pnpm quality:ci` took
19 to 26 minutes locally, which left no margin under the former 20-minute
limit. The measurements are in the
[C6 qualification](audits/v066-c6-hosted-quality-qualification.md).

## ADR-0147 - Bind worker issuance to the material task and exclusive activation

The owner can claim a todo task through worker issuance. Validating a subset of constraint lengths before that transition left independent deterministic rejection paths in target selection and package parsing. The producer now constructs a consumer-validated draft with the same material snapshot used by claims. Claim checks it again under the checkout task lock. The full snapshot preserves typed verification and approval requirements while legacy v1 packages keep their original hash.

The existing review budget lock precedes common task coordination when needed. Common coordination serializes claim, candidate binding, duplicate checks, package publication and activation with ownership changes and results. The checkout task lock fences staging against removal. The review lifecycle lock also protects review activation against orphan cleanup. The common publication guard covers only short publications. A synced private activation file becomes visible by exclusive link. Retrying an inactive issuance reuses the claim and creates a new run. Successful activation is the durable authorization and budget boundary. An existing unresolved activation for the same assignment and candidate prevents duplicate issuance. The recovery instructions and limitations are in [the task system](task-system.md#interrupted-worker-issuance).

## 0385 Diagnostic recapture and qualification integrity

Only status and attention may replay a failed read-only projection, once, when a typed transient version change is detected before five seconds elapse. A second attempt repeats discovery, all reads and final validation with a new invocation-local snapshot. A failed second attempt emits no partial projection. The elapsed limit governs starting another capture. Each read still has its own work bounds. Gate, verification and other lifecycle operations keep their single-attempt semantics.

Workspace inspections precede the ownership reads so slow Git inspections do not extend journal invalidation. The closing witness retains directory timestamps for absent inputs and transient create/remove cycles. A short-lived task lock is indistinguishable from a transient task using only the final directory metadata. Discarding and recapturing handles that case without deleting witnesses. Incomplete discovery, conflicting records and damaged preservation receipts cannot establish valid authority. No new coordination domain or persistent cache is introduced.

A build-current command must propagate Git failure before checking the captured status. Keep all existing tracked, untracked and ignored dist checks. Earlier completion contracts retain their original command text. The 0385 evidence includes a separate conservative coverage comparison because incremental and batch V8 range merging can yield different branch counts.

## ADR-0148 - Require explicit advisory review notes before publishing a pass

Status: accepted

Orchestrator 0244 exposed a defect in v1. Technical completion could publish a positive review containing an actionable finding. APK owns this invariant on both worker and standalone submission. A passing review may omit notes or mark each one as advisory. Any ambiguous finding requires reviewer clarification before evidence publication. Do not infer severity from prose or edit history. [Operator and reviewer instructions](assurance-campaign.md) cover the precise v1 compatibility boundary.

APK controls quality requirements and evidence. Orchestrator controls execution. Later structured findings and measured diff recommendations must preserve this boundary and candidate identity.

## ADR-0149 - Standalone APK and intermediate Git releases

Status: accepted

APK must support a complete local workflow without Orchestrator, Herdr, RigOps or Software Factory. APK owns policy, evidence, role eligibility, budgets and completion. Callers choose clients and models, manage sessions, processes, retries and infrastructure. Optional execution observations remain data. No provider calls or scheduler enter APK.

Adopt the [standalone matrix and release policy](releases/intermediate.md) for every release. Intermediate Git tags a through d carry explicit SemVer build metadata, separate validation records and individual operator approval before publication. Preserve the stable roadmap. Trust requires qualified revision and artifacts. Consumers select required capabilities per operation.

Keep apk-worker-v1 with the documented review admission tightening. Check both directions for optional extensions. Version mandatory semantics separately and hold any conversion that loses a blocker. Retain historical evidence. Future risk reports remain advisory.

## ADR-0150 - Consolidate the unpublished release sequence

Status: accepted on 2026-12-28. The operator approved one numeric plan and retired the unshipped a–d schedule. This supersedes only the scheduling part of ADR-0149. There is no authorization to publish, promote or enroll a consumer.

Prepare one numeric v0.6.8 candidate containing W1, W2, the v0.6.7 availability milestone, the v0.6.8 verification improvements and the reviewed [consolidation work](delivery/consolidation-v068.md). Treat v0.6.7 as an included milestone. W4, W5 and W6 each require their own later decision and prerequisites. Retain explicit letter-pair reading and every historical record. This avoids asking consumers to infer capabilities from equal-precedence versions.

Keep ADR-0149's standalone boundary, two-way worker compatibility, offline and installation matrix, exact hosted checkout, independent review, separate publication authorization and post-tag proof. Local preparation confers no approval. Keep v0.6.6 as the validated install and 0392 as a distinct qualified integration pin until their respective replacement gates pass. Use 0431 for the local freeze, 0433 for remote R1, 0434 for R2 and 0435 for separate stable bookkeeping. The linked plan records the exact dependency changes.

## ADR-0151 - Separate APK identity observations from admission

Task 0426 adds an offline [installation identity report](guides/installation-identity.md). The project declaration and pnpm lock describe intended sources. Installed and executing payloads have separate fingerprints. The same banner and even the same manifest can accompany different distributions. APK exposes bounded local observations and leaves admission to a caller with a reviewed profile and independent evidence. Hashing runs only on explicit request. The ordinary workflow stays standalone.

## ADR-0152 - Separate complete task attribution from its text display

Status: implemented in task 0427

Use the existing bounded DAG and merge proofs for both short and long reports. Continue through overlap and freshness checks on the entire interval. A failed proof cannot contribute exclusions. Only the text renderer shortens attribution rows. Keep complete gate and provenance JSON, candidate fingerprints and review requirements unchanged.

The evidence reader accepts replay lists up to the technical bounds of 128 commits and 512 files. New completion records with exclusions add an ordered digest outside the subject to detect missing or reordered inputs before committed-tree replay. Preserve prior evidence in place. The [task system](task-system.md) describes the append-only trust boundary and the limits of older readers. Keep command-local Git batching and the existing journal and DAG budgets.

## ADR-0153 - Resolve local branch plans before workspace mutation

Status: implemented in task 0428

A repository may opt into named roles and deterministic Git branches using [branch policy](guides/branch-policy.md). Keep legacy behavior in repositories without a policy. Use a local, versioned preview for agents and optional adapters. The same resolver checks new managed creation under workspace and common task locks and guards direct claim and mutable worker issuance under their existing locks. A bare version banner, branch name or tracking ref establishes no authority.

Keep the initial choice on existing reservation, intent and workspace records. Preserve the prior reader path for legacy operations. Require branch ownership, candidate verification and separate integration and cleanup proofs as before. Coordination on integration is limited to named repository actions. Git publication, hosting control and deployment remain outside APK.

## ADR-0154 - Keep consumer admission outside standalone branch resolution

The neutral instruction export and the init and adoption starters share
the same opt-in rules. Existing projects keep their conventions. The kit
can explicitly pin stage and supply the task branch even without an
enabled profile. The verification journal is operational state. Include it
in new ignore rules and tracked-file diagnostics without deleting records.

An adapter records a reviewed immutable build profile and the actual
assignment before effects. Preserve the original profile, branch and run
through recovery and settlement. The local report, branch plan and gate
answer different questions. No APK command requires a coordinator.
[Compatibility tests and rollout](guides/consumer-migration.md) use synthetic
operations. A real enrollment or deployment requires separate evidence.

## ADR-0155 - Parse dependency name lists separately from lock identity

Task 0439 extends ADR-0151 for two pnpm v9 workspace fields. The bounded
reader validates `bundledDependencies` on unrelated package records and
`transitivePeerDependencies` on unrelated snapshots. It keeps each list
as a set of unique package names. Identity readers can consume only
scalars and mappings. Parsing the entire document preserves duplicate
key detection and refuses malformed entries before identity lookup.
Missing integrity, inconsistent source and different launcher bytes
retain their previous meanings. No protocol or admission policy changes.

## ADR-0156 - Keep inline quotes in pnpm warnings separate from identity

A plain YAML warning can contain literal quotes. Rejecting them across
the document loses valid observations of unrelated installations. Extend
ADR-0155 only for a bounded single-line deprecation warning in a different
project package. Require an alphanumeric start and the existing plain
scalar restrictions on the surrounding text. Refuse a final mapping
separator. Check duplicates and the manager document boundary before
identity lookup. All fields used to establish identity retain their
existing grammar. No lock rewriting or repository exception is needed.

## ADR-0157 - Read shared knowledge from an explicitly pinned Git ref

Use one optional publication ref to group related ideas and proposals.
The [design study](research/git-collaboration.md) found a conflict cost
for concurrent writers. Prefer a designated publisher and inspected
fast-forward updates. Resolve an approved local ref, read only bounded
regular blobs by object ID and repeat the ref check. Keep all transport
and publication explicit and external. The CLI validates the entire
selected collection before search and never grants authority or promotes
cards. Existing projects retain local operation and their configured paths.

## ADR-0158 - Make status publication manual and advisory

The [two-reader experiment](research/git-collaboration.md#manual-status-experiment)
showed that a consistent shared view can omit live work. Select an
explicit repository, published baseline, IDs and optional public labels
at the canonical checkout. Print a closed, size-limited snapshot to
stdout. Require a separate reviewed status ref, the expected tip and
an independent local comparison commit at inspection. Report time and
ancestry separately. Missing history cannot grant a claim, assign an ID
or establish that verification passed.

## ADR-0159 - Separate proposed edits from executable worker results

A manual [contribution packet](guides/collaboration.md#inspect-a-proposed-external-contribution)
binds a fresh ID to a committed base, a normalized doing-task contract,
exact files, exclusions and inert check names. The canonical maintainer
retains the digest. Inspect a closed size-limited response with an
independent patch digest. Re-evaluate current task scope and HEAD.
Keep identity, live claim, epoch, prior use and acceptance decisions
with the maintainer. The mechanical inspection cannot confer any of
them. The worker protocol and the experimental delegation pilot remain
separate. A future import path needs its own safety and quality study.

## ADR-0160 - Qualify one release after v0.6.9

Accepted on 2026-12-30. The operator selected v0.6.12 for the combined
work from ADR-0156 through ADR-0159 and the bounded Linux process check
in 0453. This supersedes only the schedule for unpublished milestones.
One upgrade from v0.6.9 lets consumers validate the combined distribution
once. It also requires testing the interaction of all changes together.

Preserve the 0446 freeze and [draft PR 16](https://github.com/HaidaDaniel/AgenticProjectKit/pull/16).
The exact job was skipped in both attempts. No release qualification
carries over from that candidate. Retire 0447–0449 and keep v0.6.10
and v0.6.11 out of the tag sequence. Require 0454–0457 in order with
all [standalone requirements](releases/intermediate.md) and a fresh
installed collaboration check. Publication requires operator approval
of the exact tag and full SHA. The previous stable install, supervised
profile, consumer enrollment and deployment keep their own gates.

## ADR-0161 - Inspect consumers from the target before changing the pin

A pinned reader cannot predict restrictions introduced by its successor.
Use the independently verified target and a read-only, versioned report
to identify local blockers before package or hook changes. Reuse task and
installation readers. Compare generated files without replacing custom
instructions. Report unknown evidence explicitly and keep full lint,
trusted archive identity, rollback replay and supervised admission separate.
The report neither changes lifecycle state nor authorizes a new writer.

## ADR-0162 - Read a queue in one bounded invocation

Repeated single-task commands reread both inventories and may see
different revisions. Use a versioned, read-only JSON snapshot for queue
audits. Build reverse dependencies once, filter after reading the full
graph and discard all rows on inconsistent input. Preserve individual
command output and lifecycle authority. No persistent cache participates
in claim, verification or completion.

## ADR-0163 - Expose a versioned read-only task module

The CLI root runs a command on import. Planning clients need a stable
module that reads a specified project without dispatching commands.
Publish `agentic-project-kit/dist/api/v1.js` with explicit named exports.
Keep the CLI root, aliases, manifest access, distribution paths and
legacy Node directory and extensionless resolution. Leave the package
without an `exports` map. Even a wildcard map breaks CommonJS directory
requests ending in a slash. Guarantee this single public subpath within
the byte-verified distribution, check the manifest against redirects
and test the packed module and CLI in a fresh offline consumer.

## ADR-0164 - Guard optional worker budgets with the projected inputs

Use one builder for read-only preview and guarded issuance. Estimate
the planned lifecycle state and bind the original card separately.
Bind the owner, target, resolved role and level, checkout, baseline
history, raw configuration, selected files and any current fix handoff.
Recheck under the task lock before a reservation or publication.
A successful claim changes exactly the expected card and appends one
claim record. Keep this record distinct from the original claim or
epoch used to attribute a resumed task. Later failures preserve the existing recovery rules.

Keep the preview alongside the worker-v1 package in the issuance
response. It has no run identifier, session, authority to mutate, or
effect on verification and review budgets. Legacy work without either
guard keeps its existing issuance path.

## ADR-0165 - Stream archive reference checks with bounded freshness checks

Task 0469 removes the 1 MiB per-file, 16 MiB aggregate, and 4,096-entry
archive scan thresholds without staging large fixtures or trusting
partial work. Reference matching streams 64 KiB windows with needle
lookahead across chunk, line, binary, and path-separator boundaries.
Explicit ceilings bound files, path bytes, directories, depth, aggregate
bytes, matches, duplicate-result cache entries, and elapsed scan time.
Progress reports files, bytes, and reused inputs; any unreadable,
interrupted, missing, changed, or exhausted scan fails closed and
blocks all candidates.

A snapshot witnesses file and parent metadata plus the Git index.
Archive preflight task-card reads are bounded to 1 MiB per card, 64 MiB
aggregate card bytes and 65,536 cards within the shared 120-second
operation budget, with lstat regular-file/no-follow checks and
non-blocking opens, refusing oversized cards, FIFOs, exhausted budgets
and first-card read failures with retry guidance; verified eligibility
reads enforce the 1 MiB bound, discovered card paths are bound to the
scanned inventory, and duplicate active task ids produce one bounded
shared diagnostic before mutation. Preview and apply share one operation
deadline including post-scan destination checks.
Parsed candidate eligibility is bound to the same identity- and
digest-verified source bytes that feed the scan. Preview and final apply
share the same content scan and each move revalidates that snapshot,
re-enumerates active and archived task card names including Git-ignored
cards, then rechecks destination ignore safety, the deadline and exact
source identity/bytes after the metadata walk and immediately before
mutation; preflight read/parse errors preserve retry guidance, and the
completed batch is validated again with fresh ignore and destination
checks before returning; two final content-verification passes complement
forward and reverse metadata witnesses, with closing destination,
inventory and ignore checks so edits to earlier-sorted files, late
cards, removed or replaced destinations during the walk are detected.
Partial known reference locations, including retained overlap bytes or
bytes read before the EOF probe, are published before an interrupted
read fails the scan. Cleanup re-verifies both names before removing a
created link and falls back only to removing a still-shared link while
the surviving name exists. Moves verify both linked paths as the same regular-file identity
and bytes both before linking and before unlinking, accept a destination
only after its identity and bytes match the source, record the completed
unlink before fallible post-move verification for rollback recovery, and
account for hard-link aliases whose inode ctime legitimately changed.
Cleanup re-verifies the other name before removing the link it created
and otherwise preserves the surviving material; rollback verifies and
preserves conflicts instead of moving unrelated bytes into the active
task path. Deadline checks run inside the move helper before linking and
after post-move verification.
Batch apply therefore performs two content scans regardless of the number
of moved tasks instead of one full scan per task; per-move metadata and
Git checks remain proportional to moved tasks. Freshness and
data-preservation checks are not relaxed. Duplicate search results are
reused only for identical bytes under the same literal set and only
after file identity, metadata, and working-tree reads agree; a card's
self-references are excluded before the match ceiling, self-matching
content is not cached, and the earliest 256 known reference locations
across all needles are retained when the ceiling is exceeded while the
scan remains incomplete.


## ADR-0166 - Record investigation outcomes as opt-in candidate-bound evidence

Completed studies can end with no winner, so treating `done` or adoption
prose as success loses the result. Add a single-line `Outcome` task section
with the bounded vocabulary `qualified`, `rejected`, and `inconclusive`.
It is opt-in: unannotated task rendering, semantics, and material contract
hashes remain unchanged. Pre-0471 readers reject the unknown section heading
before dispatch, and pre-0471 writers cannot parse or rewrite the card, so
they cannot silently drop the requirement.

The task owner records the matching result while `doing` or `review` with
`apk task outcome` (or `recordTaskOutcome`). Recording requires the declared
outcome, a proven candidate scope (or approved attribution), and one or more
unique current gate-eligible passing evidence ids from the same task; outcome,
completion, and human-decision records cannot be cited. The append-only
`outcome` record stores the value, accepted evidence set, and the normal
candidate subject binding task, contract epoch/baseline, candidate, and
worktree. Conflicting, duplicate, stale, mismatched, or wrong-candidate
records are refused. The completion gate independently requires one current
matching outcome, validates its cited accepted evidence, pins both outcome
and cited ids in the completion evidence set, and still enforces verification,
evidence categories, and review. Outcome evidence cannot substitute for
verification or review, alter a historical pass, or be inferred from prose,
stdout, or `done`. Historical replay and provenance consume the pinned
records, and evidence inspection displays the outcome and accepted ids. Older
evidence readers refuse the additive record type rather than ignore it; the
downgrade boundary is documented in the consumer migration guide.


## ADR-0167 - Gate conditional dependency edges with one outcome-aware evaluator

Existing dependency edges can opt in to an outcome requirement with
`Depends on: <task-id>:<qualified|rejected|inconclusive>`. Ordinary IDs retain
legacy done-only semantics. Parsing and creation reject malformed IDs,
duplicate or incompatible requirements, unknown outcomes, missing parents and
cycles; lint reports the same graph/requirement issues, and the task contract
hash covers the requirement. Pre-0472 readers see the colon token as a missing
dependency id rather than an unconditional edge; older direct-claim paths lack
dependency admission, so the downgrade guide requires a compatible build.

One shared evaluator resolves every edge for graph inspection,
recommendations, status, workspace planning/preparation, direct claim, worker
issuance, dogfood, standalone review, verification planning/execution, the
completion gate, recovery to a new owner and historical replay. A conditional
edge opens only when the parent is done, its historical completion gate passes,
and a current gate-eligible outcome record matching the required result is
pinned in the parent completion evidence set; blockers report the parent,
required outcome and observed result (including missing, stale, unproved,
rejected, inconclusive or canceled). Release-only recovery stays available and
ordinary edges keep prior behavior. Plan identities include admission state so
a changed parent invalidates a previously positive plan. Archived parent cards
re-prove their original contract and evidence through the active baseline
path; edited or unproved replacements fail closed.


## ADR-0168 - Export minimal candidate-bound completion receipts

A remote reader cannot distinguish a verified completion from a progress note
when task cards and lifecycle journals stay private. Add an opt-in, stdout-only
`apk-task-completion-receipt-v1` JSON receipt with a canonical SHA-256 digest.
It binds task id, contract hash, epoch/baseline, reviewed SHA, build identity,
required check summaries, review level/status, gate status, lifecycle tip and
known omissions, using explicit observed, unverified and unavailable states.
After completion, the candidate SHA comes only from the completion subject, because a
review of uncommitted work can name an earlier commit (amended by task 0508). The review
SHA is reported separately; build identity comes only from verification evidence, so a
current launcher is never proof of a historical build. A later HEAD with
unchanged task content can validate contract identity while keeping the
reviewed SHA historical and build identity unavailable.

Only allowlisted fields are emitted: private paths, owners, reviewers, prompts,
commands/arguments, tokens, logs and arbitrary summaries are omitted by default.
Missing proof can never appear as an observed pass. Checking a receipt against
an explicit local revision and independently supplied identity recomputes the
digest and reports missing source/card, changed digest, ambiguous branch,
contract mismatch, stale review, failed gate/check proof and unavailable or
mismatched build identity. Check exits nonzero unless fully verified and never
writes journals, publishes refs or creates a reporting channel; a receipt
cannot become gate evidence, restore ownership or authenticate its publisher.
Existing worker and collaboration snapshot readers remain compatible.


## ADR-0169 - Freeze one numeric v0.6.13 candidate without publication

Task 0480 freezes package version `0.6.13` with its pre-tag release note while
keeping the validated-release sentinel on v0.6.12 and the supervised 0392 pin
unchanged. The freeze reconciles all 0458–0479 implementation, verification,
consumer-matrix and paired-performance evidence on one clean full-history
candidate, including the separately scoped corrective 0485 and 0486 fixes.
Qualification uses Node.js 22.24.0 and pnpm 12.31.0 with frozen
install, standalone local harness against `--prior-ref v0.6.12`, release
checks, collaboration and consumer matrices, and committed dist parity.
Receipts remain outside the payload. No tag, hosted mutation, stable
promotion or supervised pin change is part of this decision; publication,
tagging and promotion remain separate operator-authorized tasks 0481–0483.


## ADR-0170 - Record APK process identity for shell verification evidence and resolve explicit receipt revisions

Verification evidence now records the running APK package identity
(`<name>@<version>:current-process`) on executed shell checks as well as
builtin APK operations. The value is resolved from the loaded package
manifest by the APK process that runs verification; it is not read from a PATH
launcher, environment shim or a later invocation. Completion receipts derive
build identity only from recorded verification evidence, so a task with only
shell checks can reach a verified receipt with the matching identity and is
refused with a different one. Existing records without a recorded identity
remain unavailable and are never backfilled from the current launcher. The
optional `resolvedApkIdentity` field is accepted by v0.6.12 evidence readers
on any record independent of `apkOperation`, so newer shell evidence remains
readable by that older reader; older writers simply do not emit the field.

Receipt revision checks accept an exact full commit, `HEAD`, an unambiguous
abbreviated commit, or an existing local branch, remote or tag ref. Ambiguous
abbreviated commits and unsupported expressions such as revision ranges are
rejected with an actionable message naming the accepted forms.


## ADR-0171 - Bind APK verification identity to package content and resolve annotated tags

A version-only identity (`<name>@<version>:current-process`) cannot distinguish two
builds that carry the same package version. `currentApkIdentity` now computes
SHA-256 over the sorted `package.json` and `dist/**` file list, hashing each
`path\0sha256(bytes)\n` entry, and returns
`<name>@<version>:content-<first 32 hex>` within the 120-character field limit
accepted by v0.6.12 evidence readers. Verification computes this identity once
per run and records it on shell and builtin-operation evidence alike. A checker
obtains the expected identity independently from the installed/trusted package
bytes using the same documented recipe; it never asks the running launcher to
upgrade historical evidence. Receipts leave evidence with the old version-only
identity unverified and refuse a receipt whose content identity differs from a
different build with the same version.

Receipt revision resolution also peels annotated tags to their commit for
`--rev` and `--branch`, while a tag that does not peel to a commit remains
missing/unsupported. Shell check lines printed by `task verify` retain their
pre-0488 formatting while the identity remains recorded in evidence and check
results.

## ADR-0172 - Replace the 0480 candidate with the 0493 freeze

Later reviews found blocking defects in the candidate frozen by 0480 under
ADR-0169 and in its first corrections. Task 0493 freezes a new commit that
contains corrections 0487–0491, 0494–0498, 0500 and 0501. The 0480 commit
`360140a9465b2e504f81dff218666b647cae236c` keeps its evidence and is never
published. Tasks 0481–0483 qualify, tag and promote only the 0493 commit. The
other rules of ADR-0169 stay in force: the validated release remains v0.6.12,
the supervised 0392 pin does not change, and publication, tagging and promotion
each need operator authority. The full SHA is reported outside the payload,
because a commit cannot contain its own identity.

## ADR-0173 - Discard a diagnostic read disturbed by home directory activity

Git watches the parent of its global configuration even when the file is
absent. During 0509 an unrelated directory change could abort verification.
Keep the parent witness so create/remove cycles still invalidate the read.
Built-in read-only projections can start once more from an empty snapshot
when the only change is metadata on the ordinary external home directory.
The device, inode and mode must match. A mixed or incomplete observation
cannot use this rule. Raw callbacks retain single-invocation semantics.
Verification commands and journal writes remain outside the retry. This
amends the single-attempt rule in 0385 for this one cause. Status and
attention retain their five-second deadline to start the second capture.

## ADR-0174 - Reject ambiguous local inputs during active candidate capture

Replaced by ADR-0175 before publication.

Unchanged pre-claim dirt belongs to its previous owner. Ignored files carry
no reliable ownership record. Either can supply an implementation to a
passing check and disappear on checkout. For active claimed Git tasks,
refuse to capture the candidate when either case overlaps allowed paths.
Use Git's ignored path listing and the task matcher. Do not read ignored
file contents or transfer ownership. A clean commit containing pre-claim
bytes does not trigger the guard. Keep the existing candidate hash and
historical completion rules. This check observes capture boundaries and
does not isolate command execution.

## ADR-0175 - Warn about local inputs instead of refusing the candidate

This replaces the refusal in ADR-0174, which was never published. Ignored
dependencies, build output and APK's own audit report commonly sit inside
allowed paths. Refusing them blocked ordinary tasks, and a clean checkout did
not help when the check itself writes ignored output. Verification, the live
gate and completion now name these paths in a bounded warning. Ownership,
candidate identity and historical replay are unchanged. If the listing fails,
the warning says so and the gate continues. The remaining risk is accepted: a
completion can still rely on a file that is missing from its commit, and the
receipt does not show it.

## ADR-0176 - Qualify one standalone kit before client adoption

The [v0.6.15 plan](delivery/v0.6.15.md) replaces the external W3 and W4
demonstrations as prerequisites for developing 0394–0396. Use the executable
standalone review and fix cycle in 0521, the typed handoff in 0395 and
disposable consumer tests. An actual supervised deployment still requires
independent downstream acceptance. Keep 0397 outside this release.

A task may permit self-check. Once an eligible reviewer requests changes
on the current candidate, completion must honor the objection. A repaired
candidate needs current verification and fresh review. The proposed
`review-independent` tag sets a minimum assurance level without changing
risk or selecting a client. These are planned semantics. Old completions
remain bound to their original evidence.

Keep a single numeric candidate. Qualify pre-tag and post-tag installations
on the exact reviewed commit. Only then change stable guidance. Historical
writer profiles remain available for settlement. No client enrollment,
operational access or publication authority follows from this decision.

## ADR-0177 - Bind a repair to its review history

A self-check policy permits completion without a reviewer. Once a separate
registered reviewer objects, retain that obligation for the claim, including
handoffs and verification epochs. ADR-0081 still makes all predecessor
evidence stale. Carry only the need for a fresh review through validated
local predecessor links. Select
eligible reviews by task, repository and baseline. Candidate and worktree
hashes both cover content and can both change during repair. Require both
hashes for a current verdict. A pass must be newer than the objection,
including when the owner restores previously approved content.

Keep policy and v1 payload shapes unchanged. Pin the resolving review in
the completion evidence set, including for foreign-task attribution.
Replay completed tasks from their pinned set so a later review cannot
change the original decision. Prior self-check completions without a
pinned review keep their original semantics.

## ADR-0178 - Require independent review by explicit opt-in

The exact task tag `review-independent` sets a minimum assurance of
`independent` through the shared resolver. Risk, resource routing,
evidence requirements and review budgets keep their existing inputs.
A budget decision cannot replace the required verdict. Older binaries
can read the tag as an ordinary classification. Reject unknown and
weaker passes for this tag while retaining the records and counting
their cost. A client must inspect the actual policy before assigning
work. Model diversity and launch permission stay with the client.

## ADR-0179 - Settle one interrupted verification across a local reboot

Keep ADR-0140 for ordinary retry and all workspace operations. An explicit
file-only request may settle one guarded run in its reserved checkout.
Require the original registered owner, current baseline, dead supervisor,
canonical guardian identities in the initial Linux PID namespace and
ordered root systemd events in the trusted local persistent journal.
A different boot ID by itself proves neither locality nor termination.

This is an operational trust boundary on one host. Exclude migrated,
cloned, restored or shared histories. Refuse incomplete observations.
Keep receipts intact and append the interrupted outcome under the
verification journal lock. The owner must still verify the candidate
and obtain the required review.

## ADR-0180 - Settle one prior verification after conservative epoch recovery

A progress note between block and reclaim can leave a permanent mismatch
in the handoff history. A native epoch carries the predecessor changes
forward for fresh verification. Allow the original owner to use ADR-0179
at the first such epoch when the local history proves the prior run
belongs to the initial claim. Require the same material contract, one
owner and a bounded linear Git history. Check the carried files and the
epoch publication digest against the current checkout before settlement.

Preserve both baseline identities. Only the interrupted outcome belongs
to the old run. The new epoch needs its own checks and review. A second
epoch, amendment, transfer, merge or change to the published candidate
requires investigation. Workspace recovery stays separate.

## ADR-0181 - Reproduce a restored progress note at completion

ADR-0142 continues to require one source-local ownership trail. When an
owner restores a progress note after blocking a task, the block snapshot
can be clean while the subsequent release and claim both contain the same
edit. For this single discrepancy, require positive proof from the
candidate's retained Git history. Only a contract requiring independent
review and allowing the progress path can qualify.

Keep the same owner, material contract and handoff commit. The first
verification epoch must carry the path and the full historical delta.
Require one dedicated commit after the last claim or epoch that reproduces
the release fingerprint as a whole-line insertion into the original file.
Use bounded linear Git history through the candidate. No editable stash,
later commit or current worktree can establish the missing observation.

For this handoff the candidate identity includes the exact Git HEAD.
Verification and review must cover the retained history, even when the
final progress file is identical to an earlier revision. Ordinary
candidates retain their existing content identity.

Preserve every ownership check, the original trail digest and the evidence
requirements. Rebuild the proof for live Gate, owner completion and
historical replay. Any other drift still blocks completion.

## ADR-0182 - Recover eight free workspace slots at capacity

Task 0537 adds a bounded automatic agent action under explicit batch
authority. At 32 to 128 registrations, order proved workspaces by the
later of creation and tip commit time. Exclude the last 24 hours. Aim for
24 live registrations to leave eight slots between interventions. Each
verified completion requires a fresh preview and matching apply under
the existing locks, receipts and integration proof. Retain branches and
ignored artifacts. Stop on changes to the observed registrations, a
pending intent or an uncertain effect. Concurrent batches cannot resume
each other's removal. The workflow assumes cooperative local writers and
operator knowledge of external use.

Extend ADR-0179 only for batch preservation with explicit local reboot
inspection. A terminal pass or failure must have an original Linux
guardian receipt. Require the prior local boot proof, initial namespace,
ordered process identities and guardian starts within the run. Terminal
publication must follow or coincide with the end and remain within the
prior boot. Check for a surviving run marker. No replay credit or new journal record results.
Ordinary retry, single-workspace cleanup and interrupted native Git
attempts retain their existing guards. Missing history, uncertain
containment or a boot mismatch by itself cannot authorize removal.

## ADR-0183 - Carry objections across linked claims

Task 0535 amends ADR-0177. In a live Git task, use the common repository
inventory and task ID to find earlier negative reviews. Require a
source-local claim or epoch covering the objection, followed by release
before the destination claim. The owner, checkout, commit and set of
changed files can all differ. An identical candidate in a new epoch and a
prepared checkout with an empty diff have the same obligation. Missing
or conflicting proof blocks completion. A review audit event whose result
is missing can signal incomplete history but supplies no verdict.
Check each surviving record even if its audit is lost. A missing
destination baseline cannot disable the check. A block clears ownership.
A registered actor can release a blocked task even before its first
claim. Check the phase sequence in each source independently. Surviving
worker roles and verdict markers can expose mislabeled records, but
cannot authorize completion. The source-local claim journal identifies the
owner's runless transition to review independently of its reason. A
transfer by task recovery writes a new claim even when its audit event
is recorded as work. The worker run can identify incomplete result
metadata even if the result lost both actor and task. No proof can recover an objection if every
identifying trace has been removed from all registered sources.

Workspace preservation can leave an earlier snapshot of a journal in
the same repository. Compare baseline IDs in order for each task after
checking record contents. Keep the longest source when another is an exact
copy or a prefix. Overlapping fragments and forks cannot establish a
single history. Apply this rule to both live review and scope attribution.

A source release on a divergent branch need not be an ancestor of a repair
after a cherry-pick. For an ambiguous activity check on the same task,
count the repair as active only with positive local activity and disjoint
earlier chains released before the destination opened. For a leading
release, require the same unowned blocked contract at its Git commit.
Require matching task files and contracts, ordered events and consistent
owners. Keep competing tasks and foreign exclusions conservative.

Only the need for a newer independent pass crosses the boundary. An old
pass, the new owner or a budget decision cannot satisfy it. Preserve the
original journals. Historical completion and exported review proof stay
bound to the evidence selected at completion.

## ADR-0184 - Bind one post-exhaustion review to one repaired commit

Ten independent objections on different commits can outlive the grants
for passes nine and ten. Raising the ordinary limit or repeating the last
grant loses the distinction between a spent pass and a permission for a
different commit. A human can instead approve a single repair of the last
rejected commit in the same active Git claim. Its review can only settle
that repair. The ordinary and frontier budgets keep their existing limits.

[The procedure](task-system.md#one-repair-after-ten-objections) uses
a distinct versioned projection. The evidence journal records an
operator assertion, the two worker reservations and an integrity digest
at completion. A second append records the authorization digest in
the run log. A surviving audit or session prevents a missing evidence
suffix from reopening the ordinary path. APK evaluates the chain for issuance, result submission,
the gate and replay. A reservation precedes the exclusive activation
link. An incomplete reservation holds the operation, even if this means
losing an attempt. Automatic replacement would risk a second review.
A negative verdict or failed worker also stops continuation.

This is an opt-in journal compatibility boundary. The older 0392 reader
rejects the new evidence type. Use one qualified build across all affected
readers and writers. Retain the original checkout, claims, verification
journal and sessions. Exact local paths matter for live reservations.
There is no second long-lived distribution. The
[qualification](delivery/review-continuation.md) describes the pre-migration
limits and why an unsupported reader blocks activation.

## ADR-0185 - Keep author self-reports outside evidence

Task 0394 lets an implement or fix result carry an optional
`apk-self-report-v1` block. The evidence journal is the input to gates,
handoffs and strict older readers, so the block is not stored there. It is
a private file beside the issued package and names the evidence row it
accompanied. Losing it changes nothing that APK decides. The worker package
and gate envelopes keep their fields, and the issued prompt mentions the
option in text. Review results refuse the block, which prevents a second
channel for a verdict.

## ADR-0186 - Store typed findings beside their string form

Task 0395 adds an optional `apk-review-findings-v1` block to review
evidence. Gates, handoffs and older readers already depend on the string
list, so APK derives those strings from the block and keeps both in one
row. A row is invalid when its strings differ from those the block yields.
A `fail` without blockers yields none, so its strings are not compared. Only in-scope blockers
become strings on an objection, because every string there is work for the
fixer. A repeat link is checked against earlier reviews of the same task
and is otherwise informational. It cannot block, clear or widen a task.

## ADR-0187 - A technical review failure is spending without a verdict

Task 0396 adds an optional `apk-worker-execution-v1` block to worker
results. A review that names a `failure` keeps the stored type `review` and
result `fail`. Budget accounting therefore needs no exception, and older
readers see an objection rather than missing history. Current readers leave
the row out of verdict selection, repair handoffs and linked objections. It
cannot approve, object or clear an objection. Resource values are caller
reports. Absent values stay unknown and no value changes a limit.
