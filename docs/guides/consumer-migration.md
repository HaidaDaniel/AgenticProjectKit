# Admitting a new APK build

APK works locally without an adapter, enrollment service, model runner or
network connection. Use [branch planning](branch-policy.md) directly for
standalone work. This guide describes what a consumer must prove before
replacing an existing supervised operation profile. It does not enroll a
project or authorize any rollout.

## Move read-only planning clients

Check the verified build for [API v1](../api-v1.md) before replacing
private imports. Compare `tasks inspect` JSON with the existing queue
on identical cards, including archived and missing inputs. Move Node
clients to `agentic-project-kit/dist/api/v1.js`. Keep the CLI JSON alternative
for non-JavaScript clients. Treat an unavailable module or unsupported
protocol as a capability mismatch. Keep existing operations on their
original profile through settlement and rollback.

## Restart a review cycle

Before upgrading, exercise the [public command sequence](../cli-commands.md#worker-cycle-for-a-git-consumer)
on disposable inputs. Compare the original worker and gate examples from
the [0392 profile](../releases/orchestration-pin.md) with the tested
current reader. Both use worker and gate v1. The rollback tag with the
same package version refuses JSON gate. Do not parse its text as a gate
or assume the older SHA provides today's inspection and preview commands.

Recover the activated run and its single matching evidence row through
`task provenance --json` and recheck the gate in a new process. Hold on
missing, duplicate or disputed evidence. A failed request may have
already recorded a result. Do not issue a replacement based on transport
status. Route a current objection to fix with that exact handoff. After
a new commit, require fresh checks and another independent verdict.
An empty role, a clean preview or a complete inspection cannot authorize
a launch, task completion or remote change.

## Establish identity before launch

Keep the [0392 profile](../releases/orchestration-pin.md) at
`773b69aee32ba1882299dcc8db797da3dbfa6eaa` available for operations
admitted on it. Preserve its exact reviewed tarball and SRI, version
`0.6.6`, manifest SHA-256 `822aa9a069dcb201c1bf40b8b3bc622cc9058ac9b3a18816e2597ce8d3ef76ad`
and distribution SHA-256 `272902219a27f9018411fba415072896561332ef119b27ce9108d015399a13a0`.
The validated standalone v0.6.6 tag lacks JSON gate support and cannot
substitute for that operation profile.

A new entry in a consumer's reviewed catalog needs all of these fields.

* Record exact source, annotated tag object and peeled commit when tagged,
  archive SHA-512 integrity, literal package version, manifest bytes and
  distribution fingerprints. Reproduce the [hash procedure](installation-identity.md)
  in a trusted process before invoking any project alias. Check the root
  importer, locator, tarball, snapshot and package resolution together.
  Confirm all aliases point to that payload. Run the trusted CLI's
  `doctor --json` for additional observations. Unknown, mismatch or drift
  stops admission. A matching banner, protocol string or exit 0 from
  doctor alone never selects a build.
* Bind the tested worker, gate, workspace and inventory protocols and the
  naming strategy. For planned work also bind `apk-branch-plan-v1`,
  policy version and policy ID. Reject unsupported mandatory semantics.
  Keep the prior reader available for historical operations. Validate
  the runtime engines, package manager, lock format and actual cold and
  frozen installs. Use the release record for archive integrity, never
  a locally generated tar digest.
* Before effects save the selected immutable profile with the operation,
  canonical project and origin, anchor and execution checkout, registration
  counts, task, owner, branch, target, base SHA, approved plan ID and
  expected directory. Append verified workspace, run, resource and receipt
  identities as they become available. Keep private paths, approvals and
  operation records in the consumer. Require matching identity on every
  later action. Preserve the original fields for legacy records. An
  unversioned operation needs unambiguous legacy proof or an inspection
  hold. Never adopt a different profile on resume.

## Preflight from an isolated target

Use the [upgrade check](installation-identity.md#upgrade-readiness) before
switching. Preserve a copy first. Resolve each blocker with the owner and
repeat the check. Never bypass a lint hook to land a pin change. Inspect
unfinished claims and runs in every linked checkout. A compatible marker
cannot rule out another running writer. `writer-incompatible` or an
unsettled verification requires recovery with the original version.

`rollback.metadata` records only the availability of consistent local pin,
lock and installed version information. `priorReader` checks the known
v0.6.6 and 0392 exclusion limits of 128 paths and 64 commits against merged
evidence. A missing journal leaves replay unproven. Preserve larger records
intact and keep a compatible reader. Always prove actual restoration and
historical gates on a disposable copy before rollout.

`supervised.declaredPin` compares the project declaration with 0392.
Even a local pass leaves the target ineligible without separate review of
the immutable source, archive, installed bytes, enrollment and operations.
Keep the existing profile available for settlement.

## Outcome and conditional-work downgrade boundary

Tasks that declare an explicit `Outcome` (`qualified`, `rejected`, or
`inconclusive`) are opt-in v0.6.13 contracts. A pre-0471 reader rejects the
unknown section heading before dispatch, and pre-0471 writers refuse the card
instead of stripping the declaration. The evidence journal also gains the
additive `outcome` record type: older evidence readers reject that journal
rather than silently ignoring the result. Ordinary tasks without `Outcome`
retain their bytes, hashes, and done-only dependency semantics.

Do not downgrade or share a checkout while an outcome task or its journal is
active. Finish it on a compatible build, or prove a disposable-copy rollback
that preserves the journal and never restores an older writer over it.
Conditional dependency requirements introduced for v0.6.13 follow the same
fail-closed rule: old readers must reject the opt-in card syntax before any
dispatch, never treat a conditional prerequisite as ordinary unconditional
work.

## Free-form dependency text

v0.6.12 accepted any text in `Depends on`. v0.6.13 reads text after a colon as
a possible required outcome. A todo, doing, review or blocked card is invalid
when a dependency has one of these forms:

- A single word after a colon, such as `jira:ABC-12` or `0001:maybe`.
- Any text after a numeric task id and a colon, such as `0001: see notes`,
  unless it is `qualified`, `rejected` or `inconclusive`.
- An empty part after a colon, such as `ext:`.
- An outcome name anywhere after a colon, such as `ext:not qualified`.

`apk tasks` and `apk next-task` then exit 1 without naming the card. Run
`apk lint`: its `task-malformed` finding gives the path. `apk status` names the
card too. Before upgrading, move
external references from `Depends on` to `Notes` and keep only task ids.

Done and canceled cards keep such text and need no change. Other text on an
active card, such as `0001 (see notes)` or `ext:9`, stays readable and is
reported as a missing dependency, as in v0.6.12.

The published v0.6.13 reader rejects a repeated id with an outcome, even
on closed cards. The v0.6.14 reader preserves ambiguous
groups such as `0001:qualified,0001` as legacy text on done and canceled
cards, including archived cards. A unique outcome for another id still
applies. When creating or reopening work, use one edge per annotated id.
Check these cards with the older reader on a copy before rolling back.
When upgrading, [export completion receipts again](collaboration.md#export-and-check-a-minimal-completion-receipt)
if v0.6.13 used the review commit.

## Local proof versus live acceptance

A production contract whose declared checks are all local or CI can still
describe operational acceptance in prose. Lint reports a warning-only
operational-acceptance advisory for those ambiguous contracts; it never
changes a gate or rewrites a card. Explicit deployment/release tags and types
keep the existing required live evidence semantics, and CI records, local
tests, optional live checks, prose, and task titles never satisfy a required
live observation. Before claim, add a required live check or deployment/release
classification to the todo contract. For an owned task, use contract-amendment
preview and an epoch so the change is approved and original provenance is
preserved. Offline-only production fixes remain eligible when they state that
no deployment or live acceptance is required.

## Orchestrator changes to review separately

The following map comes from a read-only inspection of revision
`98d173786bf8c056dd694dccbbd587453441a661`. Confirm it again in the
authorized consumer checkout. These are adapter changes still to make.

| Surface | Required transition |
| --- | --- |
| `internal/projectapk/assurance.go` and `internal/supervised/apk_linux.go` | Keep the exact 0392 source, SRI and fingerprint checks. Introduce a reviewed profile lookup and bind package and distribution bytes before a launch. Fail closed on missing or unrecognized input. |
| `coordinator/desktop_clients_linux.go`, `coordinator/interactive_linux.go`, `engineering/check-inputs.mjs`, Makefile and integration fixtures | Review startup path and manifest probes, lock checks and executable aliases. Keep existing `opencode-next` and enrolled anchor assumptions confined to legacy projects. Replace four-digit-only validation consistently before sending wider IDs. Never truncate IDs or infer an enrolled branch from the default branch. |
| `internal/supervised/apk_linux.go`, `state_linux.go` and `observe_linux.go` | Preserve `opencode/supervised-<id>` and `supervised-<id>` for recorded legacy work. For new projects resolve the configured integration role, proposed task branch, base and target locally. Check origin and actual remote head independently. Store the chosen directory separately from the branch. Recheck the assignment and activation, metadata and package hashes before dispatch. |
| `recover_linux.go`, `recover_launch_linux.go` and `exit_linux.go` in the same package | Use the stored profile, branch and cwd during restart, fix and observation. A lost reply may follow a successful launch. Reconcile the exact pending activated run and saved receipts. Abort before effects only when absence of effects is proved. Never relaunch because a PID disappeared. Preserve the narrower legacy launch-recovery rules. |
| `requests_linux.go` and `settle_linux.go` | Pause and stop are holds. Confirm cancellation separately. Reconcile terminal evidence before closing once. Retain the closed operation identity across restarts. Verify exit, gate, historical ownership, host ancestry, content and remote settlement separately. |

### Assignment and settlement

1. Require a complete, diagnostic-free `apk-worktree-inventory-v1` for the
   exact primary path and head. Inspect `--paths` only on the private host.
   Bind both total and registered counts. Discount only a well-formed
   record-only missing entry. Count locked and stale registrations. Hold
   unknown, conflicting or partial observations and pending recovery.
   The existing adapter allows managed preparation below 32 registrations.
   At 32 its serial path requires a distinct clean approved checkout, matching
   anchor and fresh capacity. Above 32 hold. A failed prepare never grants
   serial permission. Recheck both counts before the first effect.
2. In managed mode require an unchanged plan, pass `--expect-plan` and
   verify the `apk-workspace-state-v1` receipt and exactly one proved
   binding against the recorded owner, task, branch, path, base and workspace.
   Prepare already claims. In a permitted serial path validate the same
   inputs before creating the exact branch at the pinned SHA, then claim
   once. Store the activated `apk-worker-v1` package, metadata and
   activation fingerprints. On an uncertain response inspect the existing
   run, journal and receipts. Never guess a second run ID.
3. Require an independently identified reviewer. Reject ambiguous pass
   findings without consuming a verdict. Require the current handoff for
   a fix, new committed candidate, re-verification and fresh review.
   Decode the strict `apk-task-gate-v1` envelope and subject within the
   adapter's 1 MiB bound. Reject unknown top-level fields, truncated data,
   scope uncertainty, missing required evidence and stale subjects.
   A refusal may be valid JSON with exit 1. Require exit 0, a passing gate
   for the precise subject, explicit `nextRole: null` and current independent
   review where required. Never infer completion from a null role.
4. Observe owner completion and the historical gate for the original
   reviewed commit. Bind the completed implementation and distinct review
   activations and selected evidence. Verify that only the allowed task
   lifecycle tail separates candidate and workspace tip. Require both
   commits in the clean named host target. Check the integrated contents
   against the approved changes. A merge may retain ancestry and discard
   content. Require the coordinator's separate remote confirmation against
   the live ref before settlement. A tracking ref is insufficient.
   A local cleanup preview cannot grant deletion. Deployment requires a
   separate environment, actual deployed hash, health check and rollback
   record.

## Consumer qualification matrix

Run the disposable matrix before approving a rollout. It covers thirteen
consumer scenarios (four tag-pinned 0.6.6 installations, six 0392 supervised
consumers, a distinct same-banner intermediate, one 0.6.9 installation and a
legacy 0.5.0 reader) plus a separate v0.6.12 control. Each scenario records
failure controls, required action, retest and rollback; see the
[v0.6.13 consumer matrix](../delivery/v0613-consumer-matrix.md) for the full
table and remedies.

```sh
node scripts/qualify-consumers.mjs --local
node scripts/qualify-consumers.mjs --installed <package-directory>
```

`--installed` verifies the supplied package manifest and distribution hashes
against the expected build (or `--expect-manifest`/`--expect-dist`), exercises
its launcher and `dist/api/v1.js` API without repacking or falling back to
local `dist`, and refuses a different build with the same banner. Both modes
build an individual disposable fixture per scenario and derive every reported
observation from command exit codes, parsed output and file hashes, including
the executed v0.6.12 control (missing-integrity fixtures, instruction exports
and customized-variant byte preservation). Scenario 01 depends on missing
ignore rules alone. Scenario 11 extracts the real 773b69a and e6cac35 packages
from Git, reports the target upgrade check's actual verdict unchanged, and
records a version-collision refusal only when the executed expected manifest
and dist comparison returns that refusal. Each scenario lets the target create
a rollback-probe task; local mode then runs pinned v0.6.12 from Git on the same
fixture and records what it can read, while installed mode records prior-reader
rollback as `not-run`. The matrix document names the observed gaps, including
v0.6.12 refusing scenario 13's intentional Outcome fixture. The local mode also
exercises pinned older readers: an observed refusal requires the ordinary lint
control to pass and the refusal to be attributable to the outcome section or
conditional edge; a missing commit/tag is reported as `missing-reader`, not as
an observed refusal. Negative regression tests break a fixture and remove each
scenario's defining condition; both require the affected scenario and matrix
report to fail.

Adoption order: keep 0392 pinned for active operations; settle old operations
on their original build; resolve lock/integrity, hooks, journals, owner
amendments, closed-task history, cross-branch drift, private receipts and
customized exports explicitly; keep one writer version per Git common
directory; admit no unknown build; and retest upgrade check, frozen install,
bulk JSON/API parity, preview parity, historical replay and rollback on a
disposable copy. Local fixtures never substitute for live enrollment,
independent remote archive retrieval or deployment qualification.

## Qualify and roll out

Run `node --test scripts/consumer-compatibility.test.mjs` in a trusted
full-history kit checkout with built dist and installed dependencies.
The fixture executes real 0392 and current CLI payloads in separate Git
stores. It exercises managed and serial paths, profile and receipt drift,
pause/resume, rejected owner review, ambiguous pass, fix handoff, stale
and missing proof, historical completion, local integration and canceled
close. A small fixture models admission, capacity and operation transitions.
It does not run the Go adapter, simulate physical failure, contact a remote,
or qualify a deployment. The [standalone matrix](../releases/intermediate.md)
adds actual installed-alias, migration, offline and rollback tests.

* First complete APK 0431, authorized 0433 and approved 0434. Require
  0435 for the stable recommendation. Keep [W3 and later prerequisites](../delivery/consolidation-v068.md)
  intact. Orchestrator 0264 (R3) requires its 0256 and a second reviewed
  build under ADR-021. Its 0265 (R4) still names APK 0403 and v0.6.6a.
  Obtain separate authority there to replace that prerequisite with
  completed numeric R2 and the exact payload. Require R3 completion and
  packaging checks. Keep 0253 → 0254 → 0275 on the existing pin independent.
  Do not unblock 0252 by inference.
* In a disposable consumer test the actual adapter and its historical
  operations, including loss of the launch response and settlement retries.
  Confirm one launch, one close, strict protocol decoding, old profile
  retention and mismatched enrollment refusal. Require fresh build and
  deployment evidence before authorizing one low-risk real pilot.
* For each authorized repository inventory open work, ignored journals,
  pending locks and recovery, enrollment, current pin, package manager,
  approved branches and rollback artifact. Drain operations or finish on
  their original profile. Check enrollment under the consumer's idle
  journal guard (`WhileIdle`). A stopped but unsettled operation is busy.
  Retain one compatible writer version across the entire Git common directory.
* Update manifest and lock in the same reviewed change. Verify cold and
  frozen installs, fingerprints, protocol refusals, inventory and historical
  gates. Preview generated-file changes before sync and preserve customized
  files. Start with explicit existing names and `warn`. Move to `enforce`
  only after the authorized pilot and checks of direct and managed paths.
  Record actual acceptance before advancing to the next repository.
* On failure stop dispatch and rollout. Preserve both binaries and journals.
  Test rollback in a disposable copy first. v0.6.6 and 0392 can refuse
  persisted attribution above 128 path entries or 64 commits. Never truncate
  proof or start a second writer to recover. Restore the last approved
  compatible manifest, lock, profile and artifact only after proving the
  old reader can consume the current records. Recheck health and enrollment
  separately. Keep the project held if proof is unavailable.
