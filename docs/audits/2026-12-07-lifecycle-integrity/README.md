# Lifecycle Integrity Audit — 2026-12-07

Reproduction, classification, and invariant register for the lifecycle defects
observed downstream (Nuts Garden on APK v0.6.5) and confirmed against a
controlled v0.6.5 build. This directory is the durable contract for sprint
tasks 0355–0361 (v0.6.6).

Corrective follow-up: the independent audit of the 0355/0356 *implementations*
(findings H1–H4 and V1–V4) is classified in
[`2026-12-08-lifecycle-corrective.md`](../2026-12-08-lifecycle-corrective.md);
its corrective tasks extend this sprint and must land before the 0361 release.

## Environment

- APK under test: v0.6.5 (tag `6b38ac3`); reproduction build from `7d52f7b`
  (zero `src/` diff versus the tag; only post-tag documentation/bookkeeping).
- Invocation: `node <repo>/dist/cli/index.js` after `pnpm build`.
- Host: Linux, Node v24.22.3, pnpm 10.28.1.
- Downstream signal source: read-only Nuts Garden clone at `bf2281e`
  (`.agentic/`, `.tasks/`); its GitHub remote was unavailable (private repo),
  so downstream claims rest on the local clone plus first-hand reproduction.

## How to reproduce

```sh
pnpm build   # in the APK repository
bash run-repro.sh <abs-path-to>/dist/cli/index.js <fresh-workdir>
bash run-focus.sh <abs-path-to>/dist/cli/index.js <fresh-workdir>
```

Both scripts create a throwaway repository, register a synthetic agent, and use
scoped process kills only (`pgrep -f '^sleep 20$'`); they never use global
`pkill`/`killall` and never touch processes outside the throwaway repo.

- `run-repro.sh` — full scenario A–F (gate invalidation, interrupted
  verification, workspace list/cleanup divergence, evidence deadlock).
- `run-focus.sh` — focused durable-state capture: full, untruncated
  `.agentic/evidence.jsonl` and run-journal dumps after SIGTERM and SIGKILL of
  an in-flight `apk task verify`. Added because `run-repro.sh` truncates its
  dumps (`tail -8`), which obscured the exact record sets.

`reproduction/run-01-initial.txt` … `run-05-final.txt` are five iterations of
`run-repro.sh`; behavior is stable across runs (only commit SHAs, PIDs,
timestamps, and durations differ). `run-05-final.txt` is canonical for
scenarios A, E, and F. `run-06-focus.txt` is the canonical capture for C and D.
Absolute paths inside the captures point at the scratch run directory and
contain no personal data.

## Findings

Classification scale: CONFIRMED DEFECT / EXPECTED BEHAVIOUR / PARTIAL /
NOT REPRODUCED / DESIGN GAP / REQUIRES OWNER DECISION.

### A. Done-task gate invalidated by later bookkeeping — CONFIRMED DEFECT

Scenario A1–A4 (`run-05-final.txt` lines 16–39):

1. Task 0002 verified (`Result: pass`), gate pass (A1).
2. `done` recorded; gate still pass before the task file is committed (A2).
3. Gate still pass after the task-file commit (A3).
4. A second task (0003) commits an unrelated file `b.txt`; the done task's
   gate now flips to blocked (A4):

```
### A4 another task committed a different file (HEAD c5b12e0)
Gate: blocked
  - check: missing (stale)
  - Baseline-aware Git comparison could not be established; gate-eligible evidence is blocked.
  - verification evidence belongs to another candidate revision for check check.
  - Commit c5b12e0dfd5a (b.txt) is compatible with active task 0003 as well as another task; ownership is ambiguous and scope fails closed.
```

Mechanism (verified in source at `7d52f7b`):

- `resolveTaskCandidateCommit` (`src/core/tasks/index.ts:5191`) skips commits
  whose task is done or not the active task, so a done task's own commits are
  structurally unprovable; the chain walk (~`src/core/tasks/index.ts:5964`)
  then re-derives a candidate from live HEAD.
- Unproven commits enter `taskOwnedCommitFiles`
  (`src/core/tasks/index.ts:6439-6446`); the overlap loop
  (`src/core/tasks/index.ts:6447-6478`) fails closed on any proven later-task
  commit touching a task-owned file.
- `evaluateTaskCompletionGate` (`src/core/tasks/gate.ts:411`) has no
  done-state branch: it re-validates live state instead of consulting the
  persisted `completion` evidence record written by `doneTask`
  (`src/core/tasks/workflow.ts:461`, record shape at 498-528).

Fix direction: task 0355 (historical completion validation against the pinned
candidate; never a synthetic PASS; never `if state === done return PASS`).

### B. Legacy done tasks lack completion records — CONFIRMED (quantified)

The `completion` evidence type exists since v0.4.0, but tasks completed before
adoption (or through paths that did not write the record) have none:

- This repository: ~85 done tasks without completion records.
- Nuts Garden sample: 147 done tasks, zero completion records.

Consequence: any gate design that requires a completion record must label and
fail closed on legacy tasks rather than synthesize PASS. Fix direction: task
0360 (read-time `legacy/unknown` labeling, no bulk task-file migration).

### C. Interrupted verification leaves no durable trace on crash — CONFIRMED DEFECT

`run-06-focus.txt` (canonical; full untruncated dumps):

- SIGTERM of in-flight `apk task verify` (exit 1): exactly one evidence record,
  `gateEligible:true, result:"fail"`, summary `command was cancelled with
  SIGTERM; rerun verification when ready`, plus a terminal run-journal event
  `outcome:"error"`. This is EXPECTED BEHAVIOUR and must be preserved.
- SIGKILL of in-flight verify (exit 137): evidence.jsonl unchanged (the
  SIGKILLed run's id appears nowhere), zero new run-journal events, task left
  `doing` with owner, no lock. A crashed run is indistinguishable from a run
  that never started — no started-intent record, no interrupted classification,
  no recovery path.

Mechanism: the run id exists only in memory during verify
(`src/core/tasks/index.ts:7903-7905`, `7995`); evidence is appended only after
checks complete (`src/core/tasks/index.ts:8276-8314`); the run-journal event is
written only at completion and only with `--owner`
(`src/core/tasks/index.ts:8316-8326`).

Fix direction: task 0356 (durable verify-started + terminal/interrupted
records; reuse the liveness/start-identity pattern from
`src/core/tasks/lock.ts:82-107`, `208-295`).

### D. Abnormal apk death orphans the verification process tree — CONFIRMED DEFECT

`run-05-final.txt` line 67 and `run-06-focus.txt`: after SIGKILL of the apk
process, the check child survives
(`sleep 20 still alive after apk death: 363493` in run-05, `367093` in
run-06); the SIGTERM path is clean
(`terminateTaskProcessTree`, `src/core/tasks/index.ts:7478-7497`, handles the
signal but not apk death). Checks are spawned detached
(`src/core/tasks/index.ts:7550`) with `shell: true` (7548), so the tree is not
contained. The timeout-recovery guide
(`docs/guides/verification-timeout-recovery.md`, 288 lines) covers the 0195
timeout case only; it has no orphan-process or apk-death section.

Fix direction: task 0357 (process-group containment where supported; recovery
acts only on recorded children with verified start identity; never global
kills; guide extension).

### E. `workspaces list` renders `cleanup=safe` where cleanup refuses — CONFIRMED DEFECT

`run-05-final.txt` lines 99–104:

```
- ws-mxdwkm49-0b76dec9 task=0003 ... cleanup=safe ... next=apk workspaces cleanup ws-mxdwkm49-0b76dec9 --apply
$ apk workspaces cleanup ws-mxdwkm49-0b76dec9
Refusing to remove workspace ws-mxdwkm49-0b76dec9: Complete Git status reports 5 changed, untracked or ignored path(s).
```

Mechanism: list verdicts come from `assessWorkspaceSafety`
(`src/core/workspaces/index.ts:1776-1874`), which uses plain
`git status --porcelain` (1855) and ignores ignored-path content; cleanup uses
the stricter `assessWorkspaceCleanup` (713-786) plus `inspectWorktreeContents`
(575-642, ignored-aware at 591-600). Render site: 2413-2419.

Fix direction: task 0358 (one shared eligibility classifier; list must render
`blocked:content` or `unverified`, never `safe`, when cleanup would refuse).

### F. Cleanup deadlocks on trapped evidence and destroys it on apply — CONFIRMED DEFECT

`run-05-final.txt` lines 104–129: the only way to pass the cleanup dry-run is
to delete the ignored artifacts and the trapped `.agentic` directory (restoring
tracked `.gitkeep` files via `git checkout -- .`):

```
Removed: false ... Reason: dry-run: Integrated into master (8103e22b7724); task done; Complete status and independent inventory agree the checkout holds only tracked content.
Removed: true ...
$ apk task evidence 0003
Evidence: 0
$ apk task gate 0003
Gate: blocked ... lineage=intervening
```

The worktree held 2 unique gate-eligible evidence lines (`worktree evidence
lines: 2`, line 95) that were never merged into the primary store; removal
(`src/core/workspaces/index.ts:2372-2386`) deletes them permanently and the
task's gate is then blocked with `lineage=intervening`. There is no
preservation step, no post-append verification, and no preservation receipt.

Fix direction: task 0359 (preserve-before-remove protocol; ignored lifecycle
data becomes a preservation trigger; non-lifecycle ignored artifacts remain
holds pending an explicit owner decision).

### NOT A DEFECT: SIGTERM "missing evidence record" report

An earlier handoff reported "0 evidence records after SIGTERM". That was an
artifact of grepping CLI output (`apk task evidence` renders records without
raw ids) instead of the JSONL. The focused capture (`run-06-focus.txt`) shows
SIGTERM leaves exactly 1 gate-eligible fail record plus a terminal run event.
No defect; the behavior is preserved by design and must stay preserved.

## Invariant register

### Preserved guarantees (v0.6.2–v0.6.5) — must not regress

Claim ownership; ownership epochs; task amendments; baseline-aware scope
verification; candidate identity; review independence; operator approvals;
workspace prepare/adopt/handoff; integration atomicity; rollback; fail-closed
on ambiguous ancestry; recovery after partial lifecycle operations.

### New v0.6.6 invariants

1. No synthetic PASS: a done task's gate may pass only on a persisted,
   gate-eligible `completion` record (or equivalent trusted historical proof);
   legacy/unknown tasks fail closed with an explicit diagnostic.
2. No identity-hash input mutation: baseline/candidate/worktree/evidence id
   derivations stay byte-stable across versions.
3. Whole-file fail-closed evidence parsing is preserved; preservation and
   migration must not weaken validation.
4. Preservation-before-removal: cleanup may not remove lifecycle data that is
   not preserved and verified in the primary store.
5. Unified eligibility: list and cleanup verdicts derive from one classifier;
   list may render `unverified` but never `safe` when cleanup would refuse.
6. Durable verification intent: a started verify leaves a durable record before
   the first check runs; abnormal death yields an unsettled record classifiable
   as interrupted.
7. No global process kills: recovery acts only on recorded children whose start
   identity verifies.

## Implementation guardrails (compatibility constraints)

- Evidence journal: strict `oneOf` enums (`src/core/tasks/evidence.ts:11-27`);
  unknown top-level fields are ignored AND dropped on re-serialization; the
  read path is whole-file fail-closed with bounds (8 MiB/file, 64 MiB total,
  32 worktrees, 8192 entries — `src/core/repository/lifecycle-sources.ts`,
  10-13). Adding evidence type values breaks older readers; prefer additive
  optional fields and never mutate id inputs.
- Run journal: `canonicalRunEvent` (`src/core/agents/index.ts:209-229`) has no
  membership check, so v0.6.6 event types are tolerated by older readers but
  invisible to consumers filtering on specific events (e.g. `event === "done"`
  in `readAuthoritativeRunLog`, 437-482). Do not rely on old readers seeing
  new events. `migrateAgentLogs` (576-620) is the existing idempotent
  legacy-to-shard migration precedent.
- Task Markdown: unknown `##` sections are a hard fail (`parseSections`,
  `src/core/tasks/index.ts:673`; titles 208-225; order 227; `TaskFormatError`
  936-938). Legacy `Status:`/`in-progress` is normalized to `doing` on read
  (776). New sections require synchronized `SECTION_TITLES`/`SECTION_ORDER`.
- Locking/recovery pattern to reuse: `src/core/tasks/lock.ts` (liveness and
  start identity 82-107, 208-295; `withLocalMutationLock` 432-476;
  `recoverLocalLock` 483-532).
- Process prohibitions: no special-cases for Nuts Garden; no manual edits of
  historical evidence, approvals, journals, or claims; no global `pkill` or
  `killall`; no coverage-threshold reduction; no release with a failing gate.

## Open decisions

- REQUIRES OWNER DECISION: disposition of non-lifecycle ignored artifacts
  (e.g. `node_modules`, `.next`, `tmp`) in workspace cleanup. Default for
  task 0359 is hold; an explicit owner-authorized discard flag is a documented
  proposal only and must not silently discard.
- Host-level resource coordination (machine-wide verification scheduling) is
  backlog material only; no distributed scheduler in v0.6.6.

## Provenance

- Audit subagent sessions: batch 1 `ses_dadcfe76effeHLcb9vTauWWgpK`,
  `ses_dadcf76c8ffen0AoNUa93Lq2FN`; batch 2 `ses_dad86a6b7ffedRRXVotQ0w5iiM`
  (cleanup/evidence), `ses_dad861ecaffeaJAnDONcy9Rw3L` (migration/
  compatibility); adversarial `ses_dad858637ffezQtPYR09oPFH5t` (verification
  tail only; full report unrecoverable — guardrails above derive from
  first-hand source reads).
- Sprint tasks: 0354 (this record), 0355 (A/B fix), 0356 (C), 0357 (D),
  0358 (E), 0359 (F), 0360 (compatibility/migration), 0361 (qualification and
  release v0.6.6).