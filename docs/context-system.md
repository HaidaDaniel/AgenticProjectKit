# Context System

The context system tells an agent exactly which files to read before working on a task.

Default context output stays concise and readable; expand it only when the task needs detail.

## Budgeted packs

`apk context <task-id> --budget <units>` and `apk prompt <agent> --task <task-id> --budget <units>` build deterministic packs with approximate token units. Each file costs `max(1, ceil(bytes / 4))`. The reader uses raw file length,
which matches encoded UTF-8 length for valid text including CRLF. Empty
files cost one unit. Malformed UTF-8 and binary files use raw length too.
No text decoding or file-type inference is needed for sizing. Direct API
callers can supply already computed units through `fileSizes`. Missing
paths and required names without a safe regular file use the existing
`max(1, ceil(path.length / 4))` fallback. Listing such a name never
authorizes a read through a link or device.

The budgeted reader filters candidates before sizing, measures inputs
serially and stops after required overflow or an exact fill. It checks
the observed directories, files and missing entries again before return.
Retry if the observed identities or metadata change. Concurrent writers
can still race a completed check. The estimate describes one selection
and provides no lock or guarantee of future content. Unbudgeted path
selection and bulk inspection need no reads of the named context files.

`apk context <task-id> --section <heading>` is an optional additive selector for routine work. Instead of listing whole files, it reads each selected file (bounded to 1 MiB) and emits only the exact `## <heading>` excerpt from files that contain it; files without the heading are omitted. An absent heading produces a visible section warning and a smaller bundle, not a silent empty selection. Section selection never removes a task-required file when the selector is not used, and it cannot be combined with a budget in the same request. The API equivalent is `section` in `TaskContextOptions`. The reader skips nonregular, oversized, NUL-containing and malformed
UTF-8 inputs. Reads use a bounded file handle and verify the measured
identity. A skipped binary file cannot supply a Markdown excerpt.

Budgeted packs select tiers in order:

- `required`: agent instructions, level base contracts, active task, explicit task context, level-2 decisions, and available metadata-relevant design contracts;
- `relevant`: changed/dependency/recent files, files matching allowed task paths, and lexical task/path matches;
- `optional`: remaining available files, admitted only when budget remains.

Required files are never evicted. If their estimated units exceed budget, the result keeps them all and returns `required-over-budget` with exit code 1. Otherwise selected files stay within budget. Ordering, tier, reason, and units are exposed in the context selection; prompt rendering consumes the same representation. Operational lock, registry, run, evidence, baseline, and archived-task paths remain excluded. Legacy `--level` calls without `--budget` keep the existing selection and output.

## Worker inputs

Use `work preview` with the intended owner, target, role, level and
budget to estimate a worker. A generic prompt can use a different
level or describe a card before the claim. A worker uses level 3 for
high risk and level 2 otherwise when the level is automatic. At level
3 a 45,679-byte decisions file costs 11,420 units once, even if named
again. The estimate uses the planned card bytes after claim or review.

With a budget, worker selection uses the same required tier and ranked
extras as a budgeted prompt, including dependency signals. A reviewer
also needs the current change paths. Missing concrete edit targets
outside required inputs are outputs and consume no read budget. A
missing required file stays visible with fallback cost. A pattern is a
literal instruction, never a recursive read authorization. Check the
cost again if expanding it. Unbudgeted work keeps its original level
selection, including allowed paths. The preview counts normalized
duplicates once and marks output-only entries at zero units.

Units describe file inputs. They exclude prompt framing, constraints,
review findings, subprocess output and later reads. The worker-v1 path limits also apply before issuance, including
200,000 UTF-16 units across the selected paths. The preview
fingerprints selected content up to 32 MiB. Over-budget diagnostics
need only metadata. A failed or over-budget projection cannot authorize
issuance. See [worker preview](api-v1.md#preview-worker-inputs).

## Advisory hygiene estimates

`apk lint` also exposes bounded, read-only advisory estimates built from the same canonical unit (`ceil(UTF-8 bytes / 4)`) and context selection: canonical always-loaded instructions, task-contract files, unique required context, and selected relevant/optional context. Each normalized selected source is counted once in the initial-load total, with overlap, missing, and unavailable sizes exposed explicitly; totals estimate selected text, not real model/harness tokens or total repository reasoning cost.

Deterministic hygiene findings (always advisory) flag exact repeated command lines, repeated normalized context references, generated legacy full-policy copies, and decidable missing references with paths and conservative wording. They never set lint `hasErrors`, fail `done`, lower assurance, add evidence, or impose a universal size limit; deliberate repetition may be legitimate and an unreferenced/planned output is never treated as a hard failure.

## Context levels

### Level 1

Minimum context:

- `AGENTS.md`
- the current task file
- `docs/project.md`
- `docs/scope.md`
- `docs/architecture.md`

### Level 2

Add the relevant design docs:

- `docs/decisions.md`
- engineering docs related to the task;
- product docs related to the task;
- delivery docs related to the task.
- when scanner facts are available, use task `Mode`, `Lane`, `Scope`, and `Tags` to include only present matching docs.

### Level 3

Add source files and supporting repository files:

- likely affected modules;
- tests;
- configuration;
- migrations;
- generated files if relevant.
- excludes operational lock, registry, and run log files.

## Exclusions

The following operational files are not prompt context by default:

- `.tasks/.apk.lock`;
- `.tasks/archive/**`;
- `.agentic/agents.jsonl`;
- `.agentic/runs.jsonl`;
- `.agentic/evidence.jsonl`;
- `.agentic/task-baselines.jsonl`;
- `.agentic/task-reconciliations.jsonl`;
- `.agentic/task-recoveries.jsonl`;
- `.agentic/agents/**`;
- `.agentic/runs/**`;
- `tmp/apk/**`;
- `.apk-workspaces/**` (managed child checkouts are not parent-project evidence).

Agent registry, run logs, and archived tasks are analytics and history, not implementation context. Ignored `tmp/apk/` scratch is intermediate work, not canonical evidence or a durable handoff location; required reports and final artifacts belong in tracked repository paths.

The canonical managed workspace base `.apk-workspaces/` is excluded from broad runtime scanning, quality test discovery and context fallback, including when Git enumeration fails. A legitimate monorepo package with a different path and explicitly required task context remain available; only the managed child checkout subtree is hidden from parent discovery. A budgeted pack can retain an ordinary child source file explicitly named in the task. It still excludes child runtime data and nested checkouts. Downstream tools that index broad directory trees (IDE indexers, watchers, Python lint recursion, Docker build contexts) need their own project-specific exclusions where an actual tool requires them; APK does not mutate host or downstream configuration.

Budgeted discovery prefers Git's canonical repository view (`git ls-files --cached --others --exclude-standard`) so root and nested `.gitignore` rules, negation patterns, and CRLF line endings are honored through Git-native semantics without a custom `.gitignore` parser. A bounded filesystem walk is the fallback when Git is unavailable, retaining the hardcoded heavy-directory exclusions (`node_modules`, `dist`, `build`, `.next`, `.turbo`, `.cache`, `coverage`, `.git`). Ignored/untracked runtime state therefore does not become a context candidate and a large ignored directory is not walked.

`contextExcludes` in `.agentic/config.json` is an additive layer of explicit exclusion paths on top of Git semantics; it can also be supplied per call through the `excludePaths` option. Configured exclusions only remove discovery candidates: required and explicitly named task context (including `## Context files` entries and an explicit `--task-file`) are always retained, even when Git ignores them or a configured exclusion matches them.

## Selection rules

- Prefer the smallest context set that still makes the task safe.
- Do not dump the entire repository into the prompt unless the task truly needs it.
- For local models, be stricter about exact file lists and allowed edits.
- For audit and adopt flows, include scanning and repository-shape documents first.
- Prefer task metadata (`Lane`, `Scope`, `Tags`, `Parallel`) over long planning prose when splitting parallel work.
- Keep evidence and run history out of implementation context; expose bounded evidence summaries through task/status commands when needed.
- Use scanner facts as availability bounds for metadata-driven docs.
- Budget signals may include explicit changed/dependency/recent paths; repository task dependencies are added deterministically by task id.
- `apk suggest-context` adds deterministic local signals to its lexical fallback: tracked/staged/untracked Git changes, relative JavaScript/TypeScript imports, importers and related tests, task allowed/forbidden patterns, and explicit recent/dependency paths supplied through the API. Unsupported languages or project shapes skip import parsing and retain path/keyword ranking; no compiler, network, model, or embedding service is required. Every returned suggestion includes `role`, `score`, and `reason`. Forbidden paths may be context-only but never edit targets.
- Use `apk suggest-context "<task description>"` as optional local heuristic support when drafting a task. Suggestions are candidates, not guaranteed affected-file analysis.
- Independent review prompts use the task contract plus the evaluated HEAD, baseline, candidate/worktree identity, changed paths, acceptance criteria, and allowed/forbidden scope; they are inspection prompts, not implementation prompts.
- When present, review prompts also carry the task's correctness assumptions, invariants, required evidence references, review questions, and counterexample searches. Empty groups are omitted so low-risk or legacy tasks keep compact prompts.
