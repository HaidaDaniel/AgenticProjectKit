# Verification timeout and interrupted-run recovery

This guide covers long-running task verification, interrupted `apk task verify`
runs, and the supported recovery path for a downstream task whose lifecycle is
blocked after implementation. It applies to APK v0.6.4 and later; v0.6.3 exposed
the failure described below without the timeout and output controls documented
here.

## Preview checks on the v0.6.8 development branch

For a claimed task in `doing` or `review`, use the registered owner's ID.
Run the same profile selection you intend to verify.

```sh
apk task verify 0042 --owner agent-a --plan --profile deterministic
apk task verify 0042 --owner agent-a --plan --resume --json
```

The `apk-verification-plan-v1` report identifies the candidate and lists
each check as `run`, `reuse`, `external`, `skip` or `blocked`. With
`--resume`, reuse requires the same current local pass as real verification.
The check ID and matching evidence ID are visible. Commands are omitted.
An external check still needs its own evidence process. A profile exclusion
remains visible even when that check is required.

A successful plan means the observation completed. It grants no gate
approval and does not run commands or settle prior attempts. An unsettled
verification or unresolved scope blocks planning of local work (exit 1).
Inspect the earlier attempt before retrying. File, configuration or journal
changes during capture can require another observation. Actual verification
performs its own admission checks and can stop after an earlier failure.
Planning cannot predict later changes, tool availability or hosted CI results.
Omit `--plan` and `--json` when you intend to execute checks.

### Restoring tracked content

On Git 2.43, a worktree diff can rewrite the index after an edit is
undone, even with optional locks disabled. Diagnostic diffs suppress
that refresh. For ambiguous modifications they ask Git to compare
content against the requested baseline in bounded batches, preserving
its handling of indexed CRLF files under `text=auto`. A binary result
needs an extra comparison because Git can report binary statistics
even for identical bytes. No temporary index is created.

Mode changes stay visible. Git handles line endings and working-tree
encoding. A tracked symbolic link may be stored as a link or a file
containing the target name. When a filter driver is configured, the
comparison checks the paths that have a filter attribute. A matching
path can conservatively stay in scope. The extra comparison avoids using
a custom filter to dismiss an edit. A missing attribute remains distinct
from a filter literally named `unspecified`.

The original index and settings remain part of snapshot validation.
A split index can cause Git to touch the shared index during status,
which can still invalidate a snapshot.

### Resuming after a merge

If another task finished on a branch while yours was released, inspect
the plan after reclaiming your task. APK must still prove which files
came from the completed task. For a two-parent merge it now reads groups
of paths from each of the four Git trees involved in the comparison.
Each proof reads its own entries. There is no cache to refresh.

A missing path in a successful listing can represent a deletion. A failed
listing cannot establish that a path is absent. If the plan reports an
unresolved merge, check the parents, base, completed task evidence and any
manual resolution before launching a long verification. The
[local comparison](../research/v068-verification-cost.md) covers clean
merges with proven incoming work.

### Inspect local verification files

Keep `.agentic/verification-runs.jsonl`, its append lock
`.agentic/verification-runs.append.lock` and `.agentic/verify/*` local.
Keep `.agentic/config.json` trackable. Inspect the actual destination with
`git check-ignore -v --no-index -- .agentic/verify/run.log` and
`git ls-files --stage -- .agentic/verify/run.log`. Doctor samples log and
extensionless paths. An individual filename may have its own exception.

Use the same output choice for preview and execution. The plan ID binds
the path without printing it. A valid plan never writes the log.

```sh
apk task verify 0042 --owner agent-a --plan --output-log .agentic/verify/run.log
apk task verify 0042 --owner agent-a --expect-plan "$PLAN_ID" --output-log .agentic/verify/run.log
```

If the file is tracked, re-included or outside the permitted directory,
preserve it and choose another destination. For an older project, inspect
`apk adopt --preview` before making any changes, or omit `--output-log`.
Reusing a passing check with `--resume` does not regenerate command output.

A lock age is diagnostic only. Check writer identity and settlement first.
Preserve the journal, task evidence and needed logs. Neither a preview nor
an ignore rule changes what Git already tracks.

### Check setup before a long verification

Set up the branch and its upstream before planning. Keep Git configuration
stable until verification finishes. The plan reads the local checkout and
tracking refs without contacting a remote. An upstream of `same-head`
compares the local tracking ref with HEAD. It cannot establish which remote
commit a hosted job ran, whether its selector matched or whether it succeeded.
A missing or different upstream is advisory because local workflows may have
no upstream at all. Inspect the workflow, branch conditions and exact run
separately when the task requires hosted proof.

Run the plan first, inspect it and pass the returned ID to a separate run.

```sh
apk task verify 0042 --owner agent-a --profile all --resume --plan
apk task verify 0042 --owner agent-a --profile all --resume --expect-plan "$PLAN_ID"
```

Set `PLAN_ID` to the full printed `plan:…` value, or read `planId` from
the JSON response. Keep the same task, owner, profile and resume choice.
The opt-in comparison includes the claim, candidate, HEAD, local Git setup,
tracking state, selected observations, reconciliation and previous attempts.
A stale or blocked plan exits before starting or settling a run. Inspect the
new plan and the reason for the change before retrying. Ordinary unguarded
verification remains available, including settlement of interrupted attempts.
Avoid moving the branch or editing configuration during either command.

Two starts for the same run ID make the local history ambiguous, even with
one successful terminal record. Both planning and guarded verification
refuse this history. Preserve the journal for investigation. An ordinary
unfinished attempt with a unique ID appears as `unsettled-verification`
in the plan and follows the recovery procedure below.

The ID is a change detector. It carries no approval, saves no result and
provides no lock against later edits. The comparison does not inspect remote
services, installed tools or every environment variable. Verification still
checks admission, execution and publication independently. Comparing a plan
costs an additional local read, so use it where a stale run is expensive.

### Read the evidence separately from the action

`observation` and `observationId` describe the current per-check evidence.
`external` identifies a separate CI, live or manual observation. For example,
a CI command can have `action: run` locally while its required CI observation
is still missing. A skipped or failed hosted job needs investigation even
when the local command passed. Never record the local result as a hosted pass.

`summary.missingExternal` lists required external checks without a current
pass. `summary.missingExcluded` lists required checks outside the selected
profile without a current pass. A check can appear in both. An empty list
does not satisfy dependencies, review, scope or other gate requirements.
Use `apk task gate 0042` to see those decisions.

## Inspect a task timeline

```sh
apk task timeline 0042
apk task timeline 0042 --json
```

The v0.6.8 preview reads task history without starting checks or settling
abandoned attempts. The `apk-task-timeline-v1` response reports up to 60
recent events and the number omitted. Totals use the complete readable
local run journal for the task, even when the visible events are truncated.

- `local-run` covers attempts recorded in the current checkout only.
  Verification time is the union of known start-to-end intervals for pass
  and fail records, including verification overhead. Simultaneous attempts
  count once. Unsettled, interrupted and undated intervals have unknown
  duration. Malformed journals, including reversed intervals rejected
  by the journal reader, make the timeline unavailable. A recovery timestamp cannot establish a crash time.
  No measurable interval yields `null`. A measured zero stays zero.
- `transition` shows entry into review and cancellation from the run log.
  A later review verdict is a distinct evidence event. The legacy run log
  uses the Unix epoch as a fallback for a missing timestamp. Such transitions
  count as undated, even if the log contains that exact time explicitly.
- `baseline` and `evidence` use APK's merged lifecycle sources. Coverage
  indicates incomplete discovery. A recorded observation might be historical,
  diagnostic or superseded. Check IDs are displayed only when they match a
  compact ID on the task. Review, completion and human decisions are recorded
  events. Use `apk task gate` for current eligibility.
- Timestamps use recorded wall clocks. Clock skew can affect their order.
  Gaps between events do not measure human work, waiting, model use or CI
  runtime. A completion event does not establish integration into another
  branch. Empty local history is common after changing checkouts.

## What changed

`apk task verify` executes each declared check with a bounded command runner.

- The default per-command timeout is **10 minutes** (`600000` ms).
- `--command-timeout-ms <ms>` or `taskVerification.commandTimeoutMs` overrides
  the timeout from `1000` ms to 24 hours. The default stays bounded; zero,
  negative, fractional, non-finite, and excessive values are rejected.
- stdout and stderr are always drained. A bounded sample is retained for
  diagnostics; verbose output never fails a command that exited successfully.
- `--max-output-bytes <bytes>` changes the capture bound from 1024 bytes to
  64 MiB; the default is 2 MiB. Truncation is reported in the result metadata.
- `--output-log .agentic/verify/<name>.log` writes an explicit, bounded copy
  with mode `0600`. Lifecycle journals and hardlink aliases are refused. Raw
  output can contain secrets, so this is opt-in and is not stored in evidence.
- On timeout or cancellation APK terminates the child process group with
  `SIGTERM`, escalates to `SIGKILL`, and still drains the pipes.

Use the repository root and the configured repository-relative
`taskDirectory`. An absolute `taskDirectory`, a `..` segment, or an internal
`dist` module import is unsupported and fails validation.

## Read the diagnostic first

`apk task verify` reports the process outcome and reason separately from the
compatibility exit code.

| Outcome | Meaning | Remediation |
| --- | --- | --- |
| `timeout` | The configured limit elapsed. | Raise `--command-timeout-ms` or `taskVerification.commandTimeoutMs` if the check is legitimately longer; otherwise narrow the check. |
| `output-overflow` | A legacy capture bound rejected raw output. | Redirect or reduce output, or raise `--max-output-bytes`. The current runner drains rather than failing on volume. |
| `signal` | The process ended from an external signal. | Inspect the harness, terminal, container, or supervisor. If it may have been a timeout, set an explicit limit. |
| `cancelled` | The run was aborted. | Rerun when ready. |
| `spawn-failure` | The command could not start. | Fix the tool, path, or working directory. |
| `exit` | The command returned an observed nonzero code. | Fix the failing check. |
| `unknown` | No supported classification matched. | Keep the diagnostic and inspect the command and runner environment. |

Duration, configured limits, and truncation metadata are preserved in the
result. A failure also suggests inspecting `apk task gate` and recording an
explicit blocker when the failure is environmental or repeats.

First gather read-only facts:

```sh
pnpm exec apkit task evidence <task-id>
pnpm exec apkit task provenance <task-id> --json
pnpm exec apkit task gate <task-id>
pnpm exec apkit task policy <task-id>
pnpm exec apkit task recover <task-id>
```

## Command length and missing evidence

If an older APK reported `Evidence.command must be at most 240 characters`,
inspect the effects of **all** checks before retrying. A command and the
checks after it may have finished before evidence publication failed.
`--resume` can repeat any work without a reusable current PASS. Preserve the
journals and reconcile any side effects first.

Task 0406 adds a check before starting a run. Use single-line commands
of at most 240 UTF-16 code units. A refusal here leaves any prior run and
evidence untouched. Shorten an unclaimed command or move the logic into a
tracked script within scope. Run `apk lint` to check the corrected task.
If a claim already exists, follow the operator-approved amendment procedure
in step 3 below, then verify and review the new candidate. A later admitted
run uses the normal interruption recovery rules. Never substitute a manual
pass for a required local automated check.

## Verification run journal

Every admitted `apk task verify` run appends a `started` record to
`.agentic/verification-runs.jsonl` before any check executes and a `terminal`
record (`pass`, `fail`, or `interrupted`) once the run resolves. The records
carry the run ID, task, owner, resolving process PID with its start identity,
and the checkout identity, so a verification that dies abnormally (crash,
SIGKILL, supervisor kill) still leaves a durable trace instead of a zero-trace
death.

An unsettled `started` record means a run died before it could record its
outcome. The next `apk task verify` for that task settles it first: a provably
dead process — or a live PID whose start identity no longer matches, which is
PID reuse — is classified `interrupted` and attributed to the recovery run's
ID. A dead classification requires two consecutive dead liveness readings; an
inconsistent reading leaves the run unsettled with an explicit "liveness
readings are inconsistent" diagnostic, so a single transient reading can never
misclassify a live run. A live run whose start identity still matches is left
unsettled, so settlement never races a genuinely running verification.
Settlement is diagnostic-only: it appends terminal records, reports what it
classified, and never refuses the current run. The recovery run publishes its
own `started` record before settling, under a single append-lock acquisition,
so every `settledByRunId` it writes resolves to a published record. A terminal
append for a `runId` that already has one is refused at append time with an
explicit conflict error, so two conflicting outcomes for one run can never both
reach the journal. A run killed inside the publication window
between per-check evidence appends and the terminal run event can leave
gate-eligible evidence on disk without a terminal record; settlement names each
such orphan record in its diagnostics (appended without a terminal run event),
listing the record and run IDs. That evidence stays bound to its recorded
candidate and is honored by the gate and by `--resume`, so a safe rerun is
always available; a graceful SIGTERM cancellation keeps its existing fail
record plus terminal run event and is not reclassified.

Read the journal read-only when diagnosing an interrupted lifecycle:

```sh
cat .agentic/verification-runs.jsonl
```

The journal is parsed whole-file and fail-closed: a malformed record fails
verification with an explicit format diagnostic until an operator repairs it
out of band. Appends resolve the journal through the same containment guard as
reads, so a symlinked journal is refused on both paths and never written
through. Reads and settlement are bounded by an 8 MiB file bound and a
20,000-record bound; exceeding either fails closed with an explicit journal
diagnostic instead of truncating or dropping records. The journal is also
structurally validated: a terminal record without a started record, duplicate
or outcome-conflicting terminals for one run, a terminal `endTime` before the
started record time, a run identifier reused across tasks, and a
`settledByRunId` reference with no started record all fail verification until
repaired. A dangling `settledByRunId` could historically arise from a crash
inside the settlement window — the settlement terminal appended before the
recovery run's own `started` record — but the verify path now publishes the
recovery run's `started` record before settling, so the window is closed for
new journals. Journals written by earlier versions may still contain the case;
it fails closed like any structural inconsistency. The sanctioned repair is to
append the missing recovery run's `started` record out of band (that run did
exist; it died mid-settlement), or to follow the operator repair procedure for
the journal as a whole. APK never rewrites or deletes journal history. The
`--record` external-result path writes no run records by design.

## Linux process recovery after APK death

On Linux, local shell verification runs in a private process group under a
guardian. Before admitting the shell, APK records the guardian PID, exact
kernel start ticks, boot ID and PID namespace in a bounded, checkout-local
receipt journal under `.agentic/runs/verification-processes/`. The receipt is
synchronized before APK opens the control gate. A durable run-bound header
precedes the guarded started record; a header without child identities means
no check was admitted, whereas an expected but missing or malformed receipt
is unresolved. Losing the parent pipe before
the gate opens launches no command. Losing the pipe after admission triggers
group termination and escalation while the guardian still owns the group
identity. The shell cannot inherit the guardian's control or result channel.

After an unexpected APK exit, use the same checkout and task:

```sh
apk task verify <task-id> --check-files-only --owner <agent-id>
```

The run settlement inspects guardian receipts from that checkout. It does
not use saved PIDs to send signals. A current guardian, a surviving session
member (including in a different process group), uncertain process visibility,
an invalid receipt or a different host/PID namespace leaves the interrupted
run unsettled with a diagnostic. If the guardian cannot respond before
the runner's bounded termination deadline, the CLI returns a failure and
leaves recovery pending rather than issuing an unverified signal. While a dead
run has unresolved containment, the same task cannot launch further checks.
Once the session is gone, rerunning the command settles the old run without
replaying its commands. Running without `--check-files-only` performs the
normally selected checks. Parallel live runs remain separate.

### Confirm a local Linux reboot

First inspect the [checkout and outstanding work](restart-inspection.md).
Use this procedure only on one trusted physical system with the original
checkout, machine identity, unmodified local receipts and persistent
systemd journal. Exclude snapshots, clones, shared or copied journals,
containers, migrations, clock corrections and remote writers. Confirm
the reboot and check for partial command effects independently. If any
of these assumptions is uncertain, preserve the checkout and investigate.

When a guarded run is still pending after ordinary inspection, identify
its exact started record. As the same registered owner with the same
active task baseline and reservation, run only the following flags.
For an ambiguous handoff, read the [first epoch procedure](#first-epoch-after-handoff-drift)
before creating an epoch.

```sh
apk task verify <task-id> --check-files-only --owner <agent-id> --recover-reboot <run-id>
```

Before appending, APK requires an intact canonical run journal with
capacity for recovery. It checks supervisor liveness and the complete
guardian receipt. All
identities must agree on one prior boot and the initial PID namespace.
The fixed local `/usr/bin/journalctl` must find root PID 1 systemd events
in `/var/log/journal/<machine-id>` for both boots. The old event must
cover the run start and precede the current boot estimated from uptime.
The current event must follow it. APK compares monotonic and wall times
and uses `/usr/bin/getconf CLK_TCK` to place ordered guardian starts
between the verification start and the prior event. Use only continuous
clocks, with no suspension or change of kernel tick units across boots.
Missing access, uncertain chronology,
a changed receipt or a running supervisor leaves the old run pending.
Do not alter a journal, clear a lock or signal a recorded PID.

A successful file-only operation appends one interrupted outcome to the
selected run. It runs no checks and grants no evidence or review credit.
Repeat requests for a settled run fail. Inspect the result, then run
`apk task verify <task-id> --owner <agent-id> --profile all` on the committed
candidate. This procedure grants no authority for workspace cleanup.

### First epoch after handoff drift

A note written while a task is blocked can invalidate the recorded
handoff even after restoring the file. Inspect the claim, timeline,
provenance and diff, including each committed path and local edit.
Keep the registered owner, contract and original checkout. When the
history is linear and every material path belongs to this task, the
owner can use `apk task epoch <task-id> --owner <agent-id> --reason "<explanation>"`
to carry the complete delta into a fresh verification baseline.

Confirm the epoch links directly to the original claim and carries every
material path. Before editing, staging, releasing or committing, run the
[file-only reboot procedure](#confirm-a-local-linux-reboot) for the original
run. APK checks the owner throughout the local history, the material
contract, original run commit, current HEAD, index and carried contents.
A transfer, amendment, merge, missing path, later handoff or second epoch
cannot use this route. Stop and preserve the checkout on ambiguity.

Confirm a single interruption on the old baseline. Check the new scope,
commit the candidate and run all required verification and fresh review.
Evidence from before the epoch remains stale.

This applies to Linux with accessible procfs and a filesystem that supports
the durable receipt writes. Linux PIDs in a container can remain visible as
zombies until its init reaps them; zombies are not surviving work. A process
group does not contain a check that deliberately changes its process group or
session. To detect a descendant that calls `setsid` or otherwise leaves the
recorded group while keeping its inherited environment, the guarded shell
receives an opaque `APK_VERIFICATION_RUN_TOKEN` environment marker; recovery
scans readable `/proc/<pid>/environ` entries and reports a survivor that still
carries the marker.

The detection is deliberately bounded, not absolute. A descendant re-executed
with a cleared environment (`setsid env -i …`), a non-dumpable/setuid helper, an
environment that procfs does not expose, or a process re-executed with an
environment from which the marker was removed is indistinguishable from an
unrelated process. In that case
APK can settle the run without reporting a survivor even though the process
remains; it does not claim that the tree is orphan-free. APK never kills from a
saved PID, so an out-of-band operator may need to inspect the host and
terminate the reported or suspected process, then rerun recovery. A guardian
independently killed or stopped, host/PID namespace changes and inaccessible
procfs can likewise require platform/operator inspection. APK leaves detected
uncertainty visible instead of attempting an unverified kill. The existing
timeout/cancel handling remains on macOS and Windows; automatic cleanup after
abnormal parent death is not provided there, and no platform other than Linux
claims guardian containment. Builtin APK operations are outside the guarded
default shell runner.

Keep these receipts when diagnosing or preserving a checkout; they are
local process observations, not PASS evidence or reusable signal authority.

## Concurrent runs and run ownership

Verification runs are owned per run ID, and the journal records ownership
explicitly, so concurrent runs are admissible rather than forbidden. The
admissible semantics and the minimal coordination that protects them are:

- Each run owns its own `runId` and its own `started`/`terminal` pair. Two
  concurrent `apk task verify` invocations on the same task each append their
  own `started` record with a distinct run ID; this is allowed and does not
  corrupt the journal.
- Settlement is per-task and never serializes independent tasks. Running
  verification on two different tasks in parallel is unaffected. There is no
  global verification lock.
- A run whose recorded process is still alive with a matching start identity is
  left unsettled and named by the settlement diagnostics ("still in progress;
  left unsettled"). A concurrent live run is surfaced, never silently absorbed
  or interrupted.
- A terminal append for a `runId` that already has a terminal record is refused
  at append time with an explicit conflict error, so two conflicting outcomes
  for one run can never both reach the journal. Evidence already appended stays
  bound to its recorded candidate.
- A recovery run publishes its own `started` record before settling, under a
  single append-lock acquisition, so the `settledByRunId` it writes always
  resolves to a published record.
- A dead classification requires two consecutive dead liveness readings. A
  transient single dead reading leaves the run unsettled with an explicit
  "liveness readings are inconsistent" diagnostic.

The gate reads evidence records, not the journal, and every evidence record is
bound to its own candidate subject, so concurrent runs cannot fabricate a
gate-eligible PASS for a changed candidate. Producers should assume each run is
independent and owns its records; consumers (settlement, gate, `--resume`)
assume the journal may contain several run IDs per task and select by candidate
and freshness, never by run ordering alone.

## Safe continuation and resume

`apk task verify <task-id> --resume --owner <task-owner>` may reuse an existing
gate-eligible PASS instead of rerunning an expensive check. Reuse is allowed
only when all of the following are still true:

- the run is made by the registered task owner;
- the material task contract and authoritative claim/epoch are unchanged;
- the candidate subject is unchanged;
- the latest current gate-eligible record for that check is a PASS;
- the check id, exact command, artifact reference, and freshness match;
- no newer reconciliation intervenes.

A reused check does not append fabricated PASS evidence; it reports the source
evidence id. A newer current failure, a changed candidate or contract, an epoch
change, an owner mismatch, a command or artifact change, or an unknown record
forces a normal rerun. Builtin `apkOperation` checks always rerun. Dependency
completion is rechecked by the completion gate.

Resume is an optimization, not a proof boundary: `apk task gate` still decides
completion from registered, owner-bound, current evidence.

Partial `--profile` and `--check-files-only` runs do not append `not-run`
records for intentionally unselected checks, so they cannot shadow a current
pass. A partial `--profile` run still fails on its own when a required check was
not selected. A `--check-files-only` run reports only its file-scope result and
may return its own pass, but it never satisfies required checks or the
completion gate.

## Decision tree

### 1. A current PASS already satisfies the gate

If the latest current record for every required check is a PASS, do not rerun.
Confirm the task is `doing` or `review` under its registered owner, then:

```sh
pnpm exec apkit task gate <task-id>
pnpm exec apkit done <task-id> --owner <agent-id>
```

A later failing verification appends a newer current record and shadows the
older PASS, so a failed retry must be followed by a fresh passing run.

### 2. The failure is environmental and the candidate is unchanged

Fix the environment (tool version, disk, memory, network, service), then rerun
with an explicit limit and, when appropriate, resume:

```sh
pnpm exec apkit task verify <task-id> --owner <agent-id> \
  --command-timeout-ms 1800000 \
  --resume
```

Use `--output-log .agentic/verify/<task-id>.log` only when you need a bounded
artifact for diagnosis. Do not treat the log as trusted evidence.

### 3. The verification command cannot honestly fit the limit

Changing a declared check is a material task-contract change after claim. Use
the operator-approved amendment epoch; do not delete required coverage or
record a manual/CI/benchmark pass for an ordinary automated check.

1. Reclaim the task if needed (see step 4).
2. Narrow or split the check so it still proves the changed behavior and fits
   the limit. Keep the acceptance criteria and required evidence intact.
3. Preview the exact contract transition:

   ```sh
   pnpm exec apkit task amendment preview <task-id> \
     --actor <human-operator> \
     --reason "Correct verification scope for a long-running check"
   ```

4. The operator reviews the complete before/after contract and approval digest,
   then applies the epoch:

   ```sh
   pnpm exec apkit task epoch <task-id> --owner <agent-id> \
     --reason "Correct verification scope for a long-running check" \
     --actor <human-operator> \
     --approval-digest <sha256-from-preview> \
     [--prior-snapshot <path>]
   ```

5. Rerun verification, review, gate, and done:

   ```sh
   pnpm exec apkit task verify <task-id> --owner <agent-id>
   pnpm exec apkit review <task-id> --owner <agent-id>    # when review is required
   pnpm exec apkit task gate <task-id>
   pnpm exec apkit done <task-id> --owner <agent-id>
   ```

The epoch is an audited contract correction, never a completion bypass.

### 4. The task is blocked or the claim is stale

A plain `blocked` task has no active reservation. Release it to `todo` and
reclaim with the same authoritative baseline:

```sh
pnpm exec apkit release <task-id> --owner <agent-id>
pnpm exec apkit claim <task-id> --owner <agent-id>
```

For a stale or foreign claim, inspect first, then let an operator recover it:

```sh
pnpm exec apkit task recover <task-id> --json
pnpm exec apkit task recover <task-id> \
  --actor <human-operator> --reason "<reason>" \
  [--from-owner <old-owner>] [--to-owner <agent-id>] --apply
```

Commit task-owned work before the handoff so reclaim sees stable fingerprints.
Recovery never writes verification, review, or completion evidence.

### 5. The current task cannot be completed honestly

Preserve the journals and current state, then create a proportional successor:

```sh
pnpm exec apkit task provenance <task-id> --json
pnpm exec apkit task evidence <task-id>
pnpm exec apkit cancel <task-id> --owner <agent-id> --reason "<reason>"
pnpm exec apkit task create --title "<successor>" \
  --mode maintenance --lane verification --risk medium \
  --scope <scope> --allowed <paths> \
  --context "AGENTS.md,docs/task-system.md" \
  --verification-json '[{"id":"focused","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"<focused command>"}]'
```

If the old work is already integrated and the successor must link it, use
`apk task reconcile` on the successor after releasing any active claim. Supply
the exact linear range and explicit operator reason:

```sh
pnpm exec apkit task reconcile <successor-id> \
  --base <base-ref> --head <head-ref> \
  --actor <human-operator> --reason "<historical linkage>" \
  --operator-confirm --apply
```

`--operator-confirm` is required when the range does not touch the successor's
own task contract, which is the normal successor case. The range must not touch
another task's contract file, and the successor's `--scope` and `--allowed`
paths must cover the reconciled implementation paths. Reconciliation links
already-integrated implementation only; it never proves verification, review,
or completion.

The successor still needs fresh verification and review. A successor does not
prove the old task's completion.

## Nuts Garden task 0195

The downstream report is consistent with the v0.6.3 fixed ten-minute timeout:
`pnpm quality:gate` passed directly, but a single over-broad verification
command exceeded the timeout and the old runner reported it as
`outcome=signal`. The absolute `taskDirectory` deep import produced `Task file
not found`; it is not a supported API.

Run all commands from the Nuts Garden repository root with its pinned APK.
Keep `.agentic/` journals in place.

1. Capture facts and confirm the blocker:

   ```sh
   pnpm exec apkit task evidence 0195
   pnpm exec apkit task provenance 0195 --json
   pnpm exec apkit task gate 0195
   pnpm exec apkit task recover 0195
   ```

2. Upgrade the repository to an APK release containing the timeout, output,
   resume, and evidence-integrity fixes, using the project's exact-pin install
   and upgrade process. Do not import internal `dist` modules. The upgrade commit
   changes the candidate/HEAD, so prior evidence normally becomes stale; plan a
   fresh verification after the upgrade rather than assuming old evidence is
   current.

3. If a current gate-eligible PASS exists for every required check, run
   `task gate` and `done`. If a later timeout appended a current failure, that
   failure shadows the older pass; continue with a fresh run. Steps 3 and 5
   apply only when the candidate was not changed by an upgrade; otherwise
   complete a fresh verification first.

4. If the task is `blocked` or its claim is stale, release/reclaim or run the
   operator recovery in step 4 above.

5. If the candidate is unchanged and a required check already has a current
   owner PASS, reuse it safely instead of rerunning:

   ```sh
   pnpm exec apkit task verify 0195 --owner <agent-id> --resume
   ```

   `--resume` reruns anything stale, changed, failed, unknown, or not owned by
   the task owner.

6. If the existing declared check is legitimately longer than ten minutes,
   either rerun with a bounded higher `--command-timeout-ms`, or use the
   operator-approved amendment epoch to narrow or split the check while keeping
   the required behavior. The `task amendment preview` and `task epoch`
   commands are documented in [the task system](../task-system.md#profile-aware-verification)
   and in `apk task --help`; they are not in the generated command synopsis
   block. Then run the full required verification, independent review if
   required, gate, and done.

7. If the old contract cannot be preserved, cancel 0195 after preserving its
   evidence and create a proportional successor. Optionally reconcile the
   already-integrated history on the successor, then verify, review, gate, and
   complete the successor normally.

## Forbidden shortcuts

- Do not import `dist/core/tasks/index.js` or pass an absolute
  `taskDirectory`.
- Do not edit `.agentic/evidence.jsonl`, create PASS records by hand, backdate
  evidence, or write a command output log over a lifecycle journal.
- Do not edit `.agentic/verification-runs.jsonl` or settle an unsettled run by
  hand; settlement happens only through a later `apk task verify`.
- Do not use `apk task decision --result accept-current` to bypass verification;
  it resolves only review-budget exhaustion.
- Do not delete required checks, relabel an automated check as manual, live,
  CI, or benchmark, or use an epoch to hide a timeout.
- Do not treat `--check-files-only`, a partial profile, a hook, or hosted CI as a
  substitute for the required current verification evidence.
- Do not force-push, amend, or rewrite a candidate after evidence is bound to
  its commit.
