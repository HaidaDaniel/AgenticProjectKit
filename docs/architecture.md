# Architecture

Agentic Project Kit uses a layered architecture:

1. CLI entrypoints.
2. Command handlers.
3. Core domain services.
4. Template and exporter system.
5. Repository scanners and context selection.
6. Internal docs and config as the source of truth.

## Current design rules

- Keep the human-readable policy in the repository.
- Generate agent-specific instruction files from one neutral source.
- Use tasks as the primary unit of work.
- Select context explicitly rather than loading the whole repository.
- Keep commands thin and predictable.
- Keep future ideas in a lightweight tracked backlog, separate from executable task lifecycle.

## Repository branch policy

The optional [branch policy](guides/branch-policy.md) maps repository roles to named local refs. The core resolver shares a versioned preview between the CLI and optional consumers. It reads local Git and the existing common workspace and reservation stores. Mutation rechecks the selection under coordination locks. Persisted selections extend the existing records without a new database. The planner has no network, deployment or worker-launch dependency. See ADR-0153.

### Consumer boundary

The [migration contract](guides/consumer-migration.md) keeps build admission,
enrollment, process tracking and remote settlement with the caller. APK
owns the local selection, claim, worker package, verification and completion
evidence. Neutral Git guidance is shared by the canonical export, init and
adoption. The verification journal remains local in every checkout. See
ADR-0154.

## Queue inspection

`src/core/tasks/inspect.ts` builds an invocation-local task graph and
returns `apk-tasks-inspect-v1`. It shares the Markdown parser, dependency
validator, policy resolver and unbudgeted context selector. A dedicated
metadata witness checks the config, directories and cards once more
before returning rows. No lifecycle snapshot, perf trace or Git index
is needed. See [bulk inspection](task-system.md#bulk-inspection).

The [public ESM subpath](api-v1.md) exports the same inspection function
and pure task helpers from `src/api/v1.ts`. It has no CLI entrypoint.
The CLI and ESM interfaces share validation, diagnostics and serialization
semantics. Package qualification verifies the entry points and every
installed distribution file.

## Backlog layer

`<taskDirectory>/backlog/<slug>.md` stores future-work cards as Git-tracked Markdown. An immutable opaque `Backlog-Id` identifies a card independently of its human-readable slug; promotion criteria carry stable local IDs. Backlog cards are deliberately outside `ProjectTask`, `TASK_STATES`, task inventories, dependency resolution, status, workers, review, evidence, and completion gates. The CLI only reads or writes bounded repository-local files; there is no second task database, service, daemon, or model runtime.

## Optional collaboration

[Offline discovery](guides/collaboration.md) reads bounded immutable Git
objects using locally configured card directories. It reuses both Markdown
parsers and stays separate from context selection and lifecycle state.
See ADR-0157 and the [design study](research/git-collaboration.md).

The [manual status view](guides/collaboration.md#inspect-a-snapshot)
reuses the same pinned reader. Its strict public projection contains
no private worker context. Baseline comparisons and age are independent
of live authority under ADR-0158.

The [contribution interface](guides/collaboration.md#inspect-a-proposed-external-contribution)
uses the canonical normalized contract hash and scope checks. Its response
format is distinct from a worker result. It has no session, activation or
evidence path. See ADR-0159.

## Application/runtime and repository tooling semantics

Repository scanning keeps the backward-compatible flat `detectedStack` projection, but its canonical semantic view is additive: `runtime.applicationRuntimes`, `runtime.toolingStack`, `runtime.ambiguousRuntimes`, and bounded `runtime.components`. APK's root `package.json` plus pnpm lockfile is repository tooling evidence, not proof that a Python or Go application is Node.js. Strong Node evidence includes an application entrypoint, production dependency, recognized application framework, runtime script, or a discovered nested application component; a real Node frontend remains visible in a mixed repository. The optional root-manifest `runtimeManifestRole` config override is limited to `application`, `tooling`, or `mixed`, and controls ownership semantics without fabricating runtime capabilities.

Project Map, adoption output, and audit readiness consume this semantic projection. Tooling-only manifests do not trigger Node application package-script or test-directory assumptions, while ambiguous manifests remain visible and conservative. Discovery is deterministic, read-only, and bounded; if its bound is reached, the projection reports that discovery is incomplete. APK distribution remains repository-local `package.json` plus pnpm and is not moved or replaced.

## Current resource-aware execution

[Resource-Aware Execution](execution-profiles.md) records the accepted architecture implemented by Tasks 0082-0088 and shipped in [v0.4.0](releases/v0.4.0.md). It separates project mode, task risk/assurance, and execution profile; models model, harness, and executable worker/resource independently; and routes roles through the existing vendor-neutral worker contract.

The implementation extends current task policy, gate, evidence, review, provenance, status, and `apk-worker-v1` modules. It does not add a parallel completion gate, evidence store, task classifier, or model runtime. Deterministic verification remains the first line of checking, and unavailable mandatory assurance fails visibly rather than being silently downgraded.

Portable resource/profile/budget/override state extends the existing optional config schema. Deterministic detection is read-only by default; generated calibration remains distinct from user overrides and is applied only after schema validation. Secrets stay outside APK configuration.

Tasks 0083-0085 implement the optional secret-free model/harness/worker registry, deterministic profile/routing foundation, and adaptive assurance/budget projection. Task 0086 adds read-only resource detection and validated calibration; Task 0087 adds the semantic `apk attention`/`apk workers` projection, which binds workers to canonical issued work sessions and fails closed on stale/orphaned runs without claiming live process state. Task 0088 adds optional APK-owned isolated Git worktree workspaces with ownership-marker, path-containment, and clean/registered-state proof before destructive cleanup. Legacy `none`/`lightweight`/`independent` policy fields and the existing completion gate remain authoritative compatibility boundaries.

## Current runtime boundary

APK is a repository-local semantic workflow/control plane. It is not a terminal, process, or session runtime. An external runtime such as Herdr owns the live operator environment; APK integrates with it only through repository files, paths, and the existing vendor-neutral worker/package contract. The full decision is recorded in [ADR-0039](decisions.md#adr-0039---apk-is-a-repository-local-semantic-control-plane-not-an-external-runtime).

APK owns tasks, dependencies, claim/ownership, scope, risk, execution profile, resources, routing, assurance, verification, review, evidence, provenance, gate, semantic attention, and safe Git worktree ownership/lifecycle.

Optional performance observability is a local diagnostic projection, not a
second provenance or runtime system. When explicitly started, it records
bounded monotonic APK/subprocess intervals under ignored `.agentic/perf/`
storage and reports only observed tooling wall-clock. LLM generation, idle
gaps, and unwrapped direct shell commands remain outside its claims. The
measurement contract is maintained in [the performance research artifact](research/apk-performance-measurement-contract.md).

An external runtime owns PTY, terminal panes, persistent shells, detach/reattach, live process lifetime, remote-machine connectivity, SSH/session UI, and operator navigation.

APK does not implement a terminal emulator, a tmux clone, a Herdr clone, an SSH manager, a global process supervisor, a global APK daemon, cloud coordination, or a generic swarm.

The documented multi-machine model is an operator machine connecting over remote SSH or an external runtime to a persistent Ubuntu dev host that holds several repositories. Each repository has its own repository-local APK state; there is no global APK project database, and one APK executable/package serves many repositories. An external runtime may open a repository or an APK-managed Git worktree path as a pane/workspace cwd.

Semantic attention and isolated workspaces are runtime-neutral: Task 0087 projects task/run/gate/review/evidence state (including canonical worker-session binding) without asserting live-process facts, and Task 0088 owns safe Git worktree lifecycle. They do not claim PTY/SSH/multiplexer/process-supervisor behavior.

## Accepted target architecture

The accepted Resource-Aware Execution target ([ADR-0034](decisions.md#adr-0034---execution-profile-is-independent-and-assurance-is-resource-aware), [Task 0082](../.tasks/archive/0082-document-resource-aware-execution-architecture-and-backlog.md)) is implemented and is described above. No accepted, unimplemented architecture target is recorded here. Any new architecture target needs an explicit accepted decision and a task contract before it is treated as planned work.

## Deferred architecture

An external-runtime dogfood (for example, with Herdr) is deferred until the APK backlog is complete. It is a validation exercise, not an adapter implementation; no integration task or runtime dependency is planned ([deferred plan](execution-profiles.md#external-runtime-dogfood-deferred), [ADR-0039](decisions.md#adr-0039---apk-is-a-repository-local-semantic-control-plane-not-an-external-runtime)).

## Excluded architecture

APK does not implement a terminal emulator, terminal multiplexer, PTY/session manager, SSH manager, global process supervisor, global APK daemon, cloud coordination, provider/model SDK runtime, remote executor, or generic swarm. These responsibilities remain outside the repository-local control plane (see [ADR-0039](decisions.md#adr-0039---apk-is-a-repository-local-semantic-control-plane-not-an-external-runtime) and [ADR-0034](decisions.md#adr-0034---execution-profile-is-independent-and-assurance-is-resource-aware)).

## Current generated outputs

APK generates or maintains:

```txt
AGENTS.md      # only full common-policy export
CLAUDE.md      # thin Claude Code import of AGENTS.md
GEMINI.md      # thin Gemini CLI import of AGENTS.md
docs/**
.tasks/**
```

Codex, OpenCode and Cursor read `AGENTS.md` directly and receive no separate
common-policy file. `apk export --report-legacy` / `--cleanup-legacy` handle
obsolete generated exports from earlier versions without deleting customized
files.

## Flow

- `init` creates the repository structure.
- `adopt` performs a lightweight repository-shape scan and adds kit files.
- `mode` changes the active operating rules.
- `next-task` selects the next actionable item.
- `context` resolves what files an agent should read from the task contract and repository docs.
- `prompt` generates a tool-specific prompt from the neutral rules.
- `export` writes agent-specific instruction files.
- `audit` reads the repository and writes lightweight kit/workflow and export gap reports.
- `quality detect` reads bounded manifests/configuration and evaluates explicit quality policy without running commands or mutating the repository.
- `sync` checks or updates generated files from internal policy.

## Repository quality capabilities

`src/core/quality/index.ts` exposes the stable vendor-neutral capabilities `typecheck`, `lint`, `tests`, `build`, `coverage`, `hooks`, and `ci`. Evidence retains the discovered file/script and confidence; vendor names are evidence metadata, not policy identity. A lint script containing only `tsc --noEmit` is classified as typecheck/static analysis and is not counted as source lint.

`apk quality detect [directory] [--json]` is read-only and deterministic. It reports the same sorted capability records, evidence, policy disposition, recommendations, and diagnostics in human and JSON output. Optional `.agentic/config.json` quality policy can list explicit `required` and `recommended` capability IDs. Missing recommendations do not fail diagnostics; missing or unknown required capabilities do. Doctor and audit project the shared result rather than repeating tool-specific inference.

APK-local guardrails are separate from adopted-repository policy: `typecheck` runs the compiler, `lint` runs the TypeScript-aware ESLint source rules, `test:coverage` emits c8 text and JSON-summary output, and `quality` composes only the fast typecheck/lint/test lane. Husky/lint-staged hooks apply only to this checkout and provide non-authoritative developer feedback; task verification, review, gate, CI, and release evidence remain independent.

`.github/workflows/quality.yml` is AgenticProjectKit-only repository tooling. Its single bounded clean-checkout job pins the supported Node.js/pnpm versions, installs with `--frozen-lockfile`, asserts `GITHUB_SHA == git rev-parse HEAD`, runs the local quality/release surface, then uses the freshly built `node dist/cli/index.js` entrypoint for read-only APK lint/sync checks and report-writing audit. The job never depends on a global or self-linked root-package binary. A final tracked-drift check makes audit or generated-output mutation visible. CI proves reproducibility for checked-out SHA; it never substitutes for candidate-bound APK verification, independent review, gate, or Task 0075 frozen-release evidence.

## Evidence storage

Task evidence uses a dedicated append-only `.agentic/evidence.jsonl` store. It is separate from agent/run analytics so verification, manual/live checks, reports, and later review evidence retain their own typed results and revision-bound subject identities. Appends use an evidence-specific lock, never the task lifecycle lock. Records explicitly mark gate eligibility; anonymous verification remains diagnostic-only. Read operations tolerate a missing store (no evidence) and report malformed records with line diagnostics. The legacy global JSONL remains the compatibility layout; a malformed line is diagnosed at read time and can still affect the global reader until evidence sharding is introduced.

Benchmark evidence stays in this same store and gate. A structured verification check opts in with `evidenceType: "benchmark"`; the policy declares that category and the per-check gate accepts only a current passing record of type `benchmark` for that check. Local execution and the external `apk task verify --record` path share the existing candidate/baseline/worktree/HEAD subject. This proves provenance and declared-result conformance, not benchmark methodology or scientific validity; free-text commands and summaries never alter evidence type.

An `artifact` on a structured check declares a separately satisfiable evidence category represented by the exact artifact reference on the result record. Local verification and external manual/live recording both copy the check's declaration into that field; `--evidence` remains a distinct observer-supplied reference. Artifact and structured evidence references are single-line and at most 240 characters. Per-check matching requires the record's artifact reference to equal the task declaration; category matching accepts only references declared by required checks. APK does not claim to validate arbitrary file existence, integrity, or trust. Artifact presence does not change the record's evidence type or satisfy unrelated categories.

Agent instructions are generated from one neutral policy. `AGENTS.md` carries the canonical workspace contract: one mutable task per checkout, `apk workspaces prepare` for parallel work, managed worktrees under the canonical primary `.apk-workspaces/` base, execution in the coordinator-provided cwd, cwd-local `tmp/apk/` scratch, durable evidence in its declared location, and explicit operator approval for sibling copies, independent clones, manual external worktrees, or any path outside the assigned checkout and canonical base. `CLAUDE.md` and `GEMINI.md` remain thin imports; retired `.codex`/`.opencode`/`.cursor` policy files are not recreated. The policy is cooperative and does not provide OS-level sandboxing or filesystem isolation. See ADR-0119.

Repository-wide lifecycle visibility is read-only and additive. APK discovers the primary and linked Git worktrees through native `git worktree list --porcelain` and reads lifecycle journals from each available checkout. The current checkout remains authoritative for the task it is evaluating: its claim/epoch baseline, candidate, and verification subject stay local. Baselines, evidence, agents, run events, and worker sessions from linked worktrees are merged for visibility, foreign-task attribution, and historical proofs. Records are deduplicated only when identical; conflicting evidence or baseline identity fails closed. Unavailable or pruned linked worktrees are skipped with bounded diagnostics, and discovery is bounded to 32 worktrees including the current checkout and 64 MiB of lifecycle text. This does not move journals into a shared directory, copy evidence, mutate another checkout, or make one worktree's claim silently satisfy another's gate.

The canonical resolver proves the invoking top, invoking Git directory, common directory, primary candidate and native registration relationship; a separate-git-dir administrative directory cannot become the base. A shared base-containment gate rejects symlinked/junction ancestors and resolved bases outside the repository for create, prepare, adopt, cleanup, status and inventory; adoption and cleanup revalidate before destructive work. See ADR-0121.

Workspace creation, adoption, cleanup and intent reconciliation resolve one canonical primary checkout from the shared Git common store. The resolver requires the common store to be a primary `.git` directory, the candidate's `--git-dir` to equal `--git-common-dir`, its `--show-toplevel` to resolve to itself, and a live non-bare native registration; bare, separate-git-dir and ambiguous layouts fail closed. Workspace worktrees live under the primary `.apk-workspaces` base, records and intents in the primary `.agentic/workspaces` store, and one common-scope workspace lock serializes mutations. Legacy side-checkout workspaces are observed read-only and reported as `legacy-side-checkout`. See ADR-0117.

Coordinator prepare is a single shared-lock pipeline: canonical workspace lock, shared task coordination lock, reservation, pinned worktree creation in the canonical base, atomic reservation rebind, target claim and baseline, and record publication. It composes lower-level creation and claim primitives through a `coordinationHeld` seam rather than reacquiring the shared lock. A committed doing/review task in the pinned snapshot blocks prepare; an uncommitted active task in the primary checkout does not. Retry after reservation, worktree creation, rebind, record or claim is idempotent; a same-owner materialized creation intent is finalized from its surviving registered worktree, while an unreadable, unregistered or foreign-owned surviving path fails closed. See ADR-0118.

Historical reconciliation and stale-claim recovery are explicit operator workflows, not implicit fallbacks. Reconciliation stores a linear, ancestry-checked historical range and never manufactures original lifecycle state; the gate consumes it only as implementation linkage alongside fresh verification and independent review. Recovery serializes through the shared per-task coordination lock, records an operator audit entry, and either releases or transfers the claim while preserving release/claim handoff lineage. Lifecycle journals remain checkout-local; cleanup refuses to remove a worktree whose ignored metadata is unretained, and a repository-scoped store remains a separately tracked follow-up.

Claim baselines use a parallel append-only `.agentic/task-baselines.jsonl` store. A baseline captures HEAD, dirty-file fingerprints, task path, owner, and explicit bookkeeping exclusions. Scope attribution preserves the earliest task baseline and recomputes bounded Git lineage from existing baseline, task, evidence, and run-log records. Git path lists are NUL-delimited and preserved exactly; invalid UTF-8 and literal backslash paths fail closed. A successful lineage result is bound to its evaluated HEAD, which scope and candidate capture recheck along with dirty paths overlapping excluded commits. It excludes a commit only when it is a direct child of another task's baseline and that task's successful `done` evidence binds the exact commit, candidate, baseline, and gate evidence set; the other task contract must also be unchanged from the Git parent through the candidate tree. A narrow task-file-only terminal bookkeeping child is recognized separately. Release/reclaim intervals require every intervening commit to have that proof and preserve identical dirty fingerprints. The history walk is bounded to a two-parent Git DAG: a clean merge may inherit only from already-proven parent branches, while octopus merges, unproven branch commits, same-file branch changes, conflict-resolution paths, dirty changes, missing evidence, and over-limit history fail closed with merge/parent/path diagnostics. APK stores no parallel ownership ledger and does not infer ownership from commit author or text.

A verification epoch is an append-only recovery anchor layered on this store. `apk task epoch` does not rewrite the original claim, erase evidence, or alter task state; it records a predecessor link, explicit reason, contract identity, and carried-forward candidate/path identity. Current scope consumers use only the latest epoch suffix, while prior evidence remains visible as stale history. Recovery requires a proven single-parent predecessor chain and unions all historically touched paths with newly changed endpoint paths, so deleted/restored paths remain attributable without relabeling unchanged pre-existing files on a clean lineage. A stale predecessor carries the full discoverable non-bookkeeping delta conservatively, so unknown or forbidden paths can cause blockers but cannot be laundered into pre-existing state; a carried path overlapping a proven other-task commit remains ambiguous and is never excluded. Epoch baselines remain valid exact parent anchors for later completed-task attribution. Epoch creation requires active ownership, contract/path continuity, a Git anchor, a bounded carried set, and a stable snapshot before append; it cannot serve as a generic force/reset bypass. The feature keeps one task ID and one gate/evidence model and remains separate from, but compatible with, the bounded Git DAG/merge attribution model.

## Effective policy resolution

`src/core/tasks/policy.ts` is a deterministic policy layer over task risk, tags, and structured verification. It applies conservative low/medium/high defaults, merges additive classification rules, reports required evidence categories, and returns explainable blockers/diagnostics. The `apk task policy` command exposes this calculation read-only. The resolver does not mutate lifecycle state; later completion work consumes its result together with verification, scope, evidence, and review outcomes.

## Independent review and completion gate

`src/core/tasks/review.ts` adds reviewer-only runs and evidence on top of the shared subject/freshness contract. It validates reviewer/implementation-owner separation, persists a compact prepared review session under `.agentic/reviews/<task>/<review-run>.json`, binds the result to that immutable subject, and rejects stale/mixed revisions without rebasing. `src/core/tasks/gate.ts` is the single read-only evaluator for task completion: it composes dependency state, policy blockers, shared baseline-lineage attribution, current trusted verification evidence, evidence categories, and independent review freshness. Git comparison failures and ambiguous ownership are explicit blockers; an empty successful diff remains distinct from an unknown diff. `doneTask` invokes it under the existing mutation lock, rechecks the candidate before persistence, records a `completion` evidence provenance set, and only then writes the terminal task state.

## Task provenance reporting

`src/core/tasks/provenance.ts` is a read-only reporting layer over those existing stores. It joins task identity, claim baseline, run-log events, registered agents, revision-bound evidence, completion gate evidence IDs, and bounded Git metadata by task ID. It does not introduce a second policy or telemetry store and never emits raw command logs. Evidence history remains append-only: current freshness is evaluated against the present candidate, while completion retains the exact candidate and decision-time freshness used at persistence. Lifecycle-only task-file changes are excluded from the implementation subject hash; attributed implementation paths still create new candidate revisions. Provenance exposes the exact scope attribution shared with verify and gate, including proven other-task commit/file exclusions or bounded ambiguity diagnostics. It also separates task-attributed changed files from the broad `repository activity since task baseline` commit/diff range, which may include parallel-agent activity. `apk task provenance` exposes human output and `--json` machine output, with explicit diagnostics for unavailable baseline, commits, or links.

## Model-agnostic worker boundary

`src/core/work/contract.ts` is the vendor-neutral boundary between APK task orchestration and a coding harness. `apk-worker-v1` packages task/context/constraints/output expectations with one of four roles: `implement`, `review`, `fix`, or `verify`. A package provenance is the issued/input candidate; mutable worker results recapture an output candidate, while review results remain bound to the prepared/current subject. Parsing and serialization are bounded and SDK-free; exporter templates only adapt the common guidance to each tool.

`src/core/work/index.ts` creates each package in a temporary session directory and atomically publishes it, transitions `doing` to `review` only after successful independent-review issuance, resolves roles from the canonical gate projection, and records implement/fix output candidates separately from issued inputs. This keeps the task contract and provenance in the core workflow while allowing one harness to implement a task and another to review or fix it.

`src/core/resources/index.ts` validates optional model, harness, and executable worker declarations with stable IDs, bounded capabilities, protocol support, capacity, cost, availability, and secret rejection. A worker references one model and harness; it is the routing identity, while model and vendor/harness names remain metadata. `apk resources` is read-only and does not probe or launch anything.

`src/core/execution/index.ts` keeps `executionProfile` independent from project mode and consumes existing task-policy requirements as input. It provides deterministic local/constrained/balanced/abundant routing, cost/capacity/availability filtering, explicit override explanation, and wait/needs-human outcomes. It does not derive assurance, escalation triggers, review budgets, or completion-gate decisions.

`src/core/resources/detect.ts` builds a deterministic, read-only inventory from declared resources, local harness markers, and the shared quality-capability detector, with a stable fingerprint and no secret access. `src/core/execution/calibrate.ts` emits a bounded `apk-calibration-v1` planner package, validates an external recommendation deterministically (unknown IDs, capacity, availability, profile, assurance, secret-shaped values), and applies only the generated `executionCalibration` field on explicit request, preserving user overrides. Saved calibration is advisory and stale when its inventory fingerprint changes; there is no provider SDK, model runtime, or second config authority.

Task policy now also emits ordered assurance levels, stable escalation triggers, and bounded review budgets. The single completion gate consumes the same append-only review evidence and refuses a further failing review loop after the declared pass budget is exhausted; no parallel assurance store or gate is introduced.

Terminal worker and review results use one evidence-lock transaction for duplicate detection plus append, so concurrent submissions cannot both commit. Worker review preparation and activation share a per-run lifecycle lock; failed pre-activation issuance removes only the exact worker-origin preparation and preserves standalone, successor, or correctly activated review state.

Human/operator decisions for review-budget exhaustion are a first-class append-only `human-decision` evidence type in the existing single evidence store. Records carry a bounded decision vocabulary (`accept-current`, `grant-review-passes`, `changes-required`), an `actor` distinct from the recording agent, and an honest `operator-asserted` trust model. The completion gate consumes structured review/budget/decision state: `accept-current` resolves only the `review-budget-exhausted` condition while deterministic verification, scope, dependency, evidence, and assurance blockers remain typed hard blockers, and budget extension is additive with a +2-per-candidate cap. No parallel gate, generic bypass, or automatic decision synthesis exists (Task 0119, ADR-0059).

Audit readiness findings are reconciled with quality-capability detection at the audit layer: audit computes quality detection first and suppresses the "Top-level test directory not detected." readiness info whenever `tests` is detected through another supported mechanism, including canonical Git-inventory Go `*_test.go` discovery (tracked plus non-ignored untracked, `.gitignore`-aware) in the shared quality detector. The Project Map keeps raw inventory facts, and Node/Python behavior is unchanged (Tasks 0122, 0135).

## Filesystem mutation boundary inventory

`src/core/config/mutation-boundary.test.ts` is the durable guard for repository and external filesystem mutations. It enumerates every shipped source file that calls a mutation primitive, requires an explicit boundary decision with a trust-boundary reason for each file, and pins both a readable per-site matrix (exact `file::function::callee` path plus trust-boundary category for every one of the shipped call sites) and a SHA-256 fingerprint of that per-site inventory. A new or moved mutation call anywhere in shipped source changes that fingerprint and requires an inventory review before it can ship. Decisions are `repository-contained` (validated helper before mutation), `external-owned` (temporary Git worktree/temporary directory with ownership proof), `user-local` (developer-local preferences outside the repository), or `follow-up-required`. The shared contained write batch, contained delete batch, and contained `.agentic` runtime path are each exercised with symlinked-ancestor and symlink-final-component negatives; other sites inherit those proofs through their recorded helper, and per-site negative coverage outside the shared helpers is carried by the owning module's existing tests.

One decision is explicitly `follow-up-required`: `resolveSafePathBasedDestination` in `src/core/skills/index.ts` currently creates the destination parent directory before validating its ancestors, so a symlinked ancestor could be materialized before containment is proven. The inventory records this gap; this task does not change skill installation behavior. A separate bounded containment fix is required before removing that decision.

The inventory also covers the four mutation-owning modules introduced by the workspace-governance cycle: `src/core/tasks/claim-recovery.ts`, `src/core/tasks/reconciliation.ts`, `src/core/workspaces/adoption.ts`, and `src/core/workspaces/reservations.ts`. Their recovery/reconciliation records are contained `.agentic` writes, their locks use validated task ids in the shared Git common directory or the contained fallback, adoption writes only to an operator-proven managed worktree administration directory plus the contained record store, and reservations are exclusive records under the shared Git common directory. The suite executes in `test:source`; `scripts/check-test-discovery.test.mjs` additionally fails canonical verification when a tracked `src/**/*.test.ts` is neither selected nor explicitly excluded, so the guard cannot silently disappear from the release gate again.

## Independent security-verdict oracle

`src/core/security/verdict-oracle.test.ts` and `scripts/benchmarks/verdict-oracle-fixture.mjs` verify APK security verdicts against ground truth obtained only from Node filesystem primitives and direct `git check-ignore`. The oracle never imports APK policy, gate, review, status projections, family tables, or blocker text, so APK cannot certify its own verdicts using the assumptions under test. Covered classes are deletion escape, report write escape, ignore-rule false pass, and self-certification; negative controls demonstrate that each original defect pattern would diverge from the oracle verdict. The oracle is deliberately narrow: it does not prove cross-platform behavior, dynamic imports, or Git subprocess mutations outside these fixtures.

## Orchestrated execution

APK resolves assurance, verification, role eligibility, budgets and completion for the current candidate. A coordinator may run the next eligible step under operator authority. It cannot infer success from process exit, skip verification or issue its own quality verdict. The [campaign contract](assurance-campaign.md) distinguishes the current review correction from future integrations.

## Standalone operation

A person can drive every native step through the CLI with repository-local state. A worker can be any compatible agent. Optional consumers observe the same gate as a human. Process control, client and model selection, retries and infrastructure stay with callers. Missing resource observations remain unknown. See ADR-0149 and the [release matrix](releases/intermediate.md).
