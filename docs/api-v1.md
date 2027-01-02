# APK task API v1

Use the installed ESM subpath `agentic-project-kit/dist/api/v1.js` from a Node
consumer. Select a [verified package](guides/installation-identity.md)
that supplies this API. Earlier builds, including the v0.6.12 control,
do not supply it. The package root still starts the CLI.
The full subpath above is part of the v1 compatibility contract. The
layout of other compiled modules remains an implementation detail.

## Read a queue

```js
import { inspectTasks, TASK_INSPECT_PROTOCOL } from "agentic-project-kit/dist/api/v1.js";

const view = await inspectTasks(process.cwd(), {
  all: true,
  open: true,
  include: ["deps", "policy", "context"],
  level: 3,
});
if (view.protocol !== TASK_INSPECT_PROTOCOL || !view.complete) {
  console.error(view.diagnostics);
  process.exitCode = 1;
} else {
  for (const { id, deps, policy, context } of view.tasks) {
    console.log(id, deps.missingDeps, policy.blockers, context.files);
  }
}
```

The first argument names an existing project root. Select either
`all: true` or `ids: ["0007", "0018"]`. Optional `open` is a boolean.
`include` defaults to all three projections and `level` defaults to 3.
The promise resolves to `apk-tasks-inspect-v1`. Read
[ordering, bounds and diagnostics](task-system.md#bulk-inspection)
before scheduling an audit. A failed read has `complete: false`, no
rows and a diagnostic code. Never turn a failed lookup into an empty queue.
A successful read can still contain blocked work, cycles or missing parents.

With `include: ["deps"]`, each prerequisite edge exposes an optional
`requiredOutcome` (`qualified`, `rejected`, or `inconclusive`) for conditional
dependency syntax `Depends on: <id>:<outcome>`. Ordinary edges omit it and keep
the legacy done-only meaning. Inspection remains one read-only inventory with
no Git, lifecycle-journal or evidence read; live admission and observed result
blockers are resolved by the shared evaluator in status, CLI `task deps`,
workspace preparation, claim, work, verification and gate paths. The CLI and
API agree on the dependency graph, parent IDs, missing edges and cycle issues;
observed outcomes remain lifecycle state rather than a second graph model.

For another language, run the installed CLI once and decode stdout as JSON.

```sh
apkit tasks inspect --all --open --include deps,policy,context --level 3 --json
```

Exit 0 indicates a complete read, 1 an unavailable result and 2 an invalid
request. Check both the exit status and the protocol. Preserve ID strings,
archive flags and prerequisite order. No display text needs parsing.

## Contract helpers

| Named export | Input | Result |
| --- | --- | --- |
| `parseTaskMarkdown` | One Markdown string | Parsed task or a thrown format error |
| `renderTaskMarkdown` | Parsed task | Canonical Markdown, which can differ from the original bytes |
| `resolveTaskPolicy` | Parsed task | Effective requirements, classifications, diagnostics and blockers |
| `findTaskPathContractOverlaps` | Allowed and forbidden path arrays | Overlap records with the conflicting patterns |
| `renderTaskPathContractOverlap` | One overlap record | A human-readable explanation |

These functions inspect values in memory. Importing v1 does not select
a repository, start a worker, claim a task or publish evidence. Keep the
original file for byte identity. Use the normal APK commands and current
gate for lifecycle changes. Avoid private imports for new integrations.
Legacy entry points remain available for existing consumers.

## Preview worker inputs

```js
import { previewWork, WORK_PREVIEW_PROTOCOL } from "agentic-project-kit/dist/api/v1.js";

const view = await previewWork({
  rootDirectory: process.cwd(),
  taskId: "0007",
  owner: "writer",
  target: "codex",
  role: "implement",
  level: 3,
  budget: 16000,
});
if (view.protocol === WORK_PREVIEW_PROTOCOL && !view.diagnostics.length) {
  console.log(view.inputId, view.files, view.estimatedUnits);
}
```

Supply a registered owner, target and level (1, 2, 3 or `"auto"`).
Optional fields are `role`, `resourceId` and `budget`. Invalid requests
and inconsistent reads reject the promise. The resolved
`apk-work-preview-v1` view includes the task, owner, resource if set,
resolved level and role, selected files, per-file entries, output
paths, total units, diagnostics and input digest. Check diagnostics
before using the digest. File contents and handoff text stay local.

Pass the same options to `work` with `--expect-input`. Compare the
returned `preview` object directly and compare its `files` to
`workerPackage.context.files`. Only issuance can provide an active
run. Preview does not grant admission, issue credentials, consume a
review pass or establish that the task is ready for completion.

## Optional author self-report

An `implement` or `fix` result submitted with `--result-json` may carry
`selfReport`. It is absent from worker packages, gate envelopes, evidence
rows and handoffs, and no package asks for it. A reader that never sends
the block never receives it. Only the reply to the caller that sent it
echoes the field inside `result`.

```json
{
  "protocol": "apk-self-report-v1",
  "criteria": ["Retry limit is enforced in queue.ts."],
  "checks": ["Ran the queue tests. Did not run the full suite."],
  "evidence": ["src/queue.test.ts"],
  "risks": ["Clock changes are untested."],
  "doubts": ["The second criterion may need a migration."],
  "scope": ["No files outside the contract."]
}
```

Every list is optional and at least one entry is required. A list holds
at most 16 single-line strings of 320 characters, and the block at most
16,000 characters in total. Unknown fields, other protocols and control
characters reject the whole submission before anything is recorded. Correct
or omit the block and submit the same run again. `review` and `verify`
results refuse it. The older v1 parser ignores the field on `implement`
and `fix`, so the result is still accepted there and the report is lost.

APK saves the accepted block as `self-report.json` in the local session
directory of the run, next to `package.json`, with the evidence ID and
candidate it accompanied. If saving fails the text reply says so and the
recorded result stands. These are the author's claims. They satisfy no
check, earn no review credit and start no further agent.

## Typed review findings

A reviewer may replace string findings with `--findings-json` on
`work result` or standalone `review --result`. In `--result-json` the same
block is the `typedFindings` field of a `review` result.

```json
{
  "protocol": "apk-review-findings-v1",
  "items": [
    {
      "key": "retry-limit",
      "severity": "blocking",
      "scope": "in-scope",
      "claim": "Retries never stop after a timeout.",
      "location": "src/queue.ts:40",
      "evidence": "Ran the timeout case twice.",
      "detector": "manual probe",
      "repeats": "work-1798906869879-1w5mz3"
    }
  ]
}
```

`key`, `severity`, `scope` and `claim` are required. Severity is `blocking`
or `advisory`. Scope is `in-scope`, `pre-existing` or `out-of-scope`. A
block holds 1 to 32 items with unique keys and single-line fields of at
most 320 characters. Only an in-scope item can block. A pass refuses any
blocking item and `changes_requested` needs at least one.

Keep the key when the same defect returns on a later candidate. `repeats`
may name the earlier review run of this task that recorded that key. An
unknown run or key is refused. The link carries no verdict, so each review
states its own severity again.

The evidence row stores the block in `typedFindings` and writes the usual
strings to `findings`, as `[key] claim (location)`. A pass writes its
advisory items there with the `advisory: ` prefix. Other verdicts write
only blockers, which are the items the next fixer receives. A `fail`
without blockers writes its `work result` reason, and the standalone
command has no reason to write. Older readers ignore the new field and
see the same blockers. They do not see advisory items that accompany an
objection. Text that would not fit the string form is refused, never
shortened. Use one form per result. String findings work as before. The
older v1 parser ignores `typedFindings`, so check that `work result --help`
lists `--findings-json` before sending it.

## Technical failures and resource use

Any worker result submitted with `--result-json` may carry `execution`,
which holds what the caller observed about the run.

```json
{
  "protocol": "apk-worker-execution-v1",
  "failure": "timeout",
  "providerCall": "started",
  "observed": { "provider": "example", "model": "large-model" },
  "usage": { "inputTokens": 1200, "durationMs": 60000 }
}
```

Every field except `protocol` is optional. Omit what was not observed.
APK shows an omitted field as `unknown` and never as zero. It does not
measure, estimate or verify any value. Usage also accepts `outputTokens`
and `costUsd`. The requested resource comes from the issued package, so a
different observed model stays visible beside it.

`failure` is `timeout`, `quota`, `lost-reply`, `unavailable` or `other`. It
requires status `failed`, a reason and no findings. On a review it means
that no verdict was reached. The gate then asks for a fresh review instead
of a fix, and an earlier objection stays in force. The run still uses one
review pass and any scarce allowance. A `failed` review without the field
remains an objection.

The same ceiling holds when review is optional. It refuses further review
runs and further technical failures, and it does not make a review
required. A run issued earlier can still record its real verdict. An
objection above the ceiling then blocks the task until the operator grants
passes for the re-review. The text gate shows this budget. The JSON gate
omits `review.budget` while review is optional and reports each failure in
`diagnostics`.

`providerCall` is `started` or `not-started`. It does not change accounting.
APK counts a scarce run when it activates the package, before any provider
call. After a lost reply or during a quota wait, keep the run open and
submit its real result when it arrives. Asking for the same run again is
refused while it is active. Record a failure only when no verdict can
arrive, because a settled run accepts no second result.

Older readers ignore the field in stored evidence and treat the failed
review as an objection, which is stricter. A [repair continuation](task-system.md#one-repair-after-ten-objections)
binds its complete rows, so keep one build for it from start to replay. An older parser refuses
`execution` on a completed review without recording anything. Submit the
result there without the field.

## A strict worker cycle

The [command map](cli-commands.md#worker-cycle-for-a-git-consumer) and
the 0521 cases in [the CLI suite](../src/cli/cli.test.ts) exercise a
Git consumer with one required check and independent review. The consumer
starts a new process per command. It reads only public responses.
No worker writer is exported by this ESM module.

Pin the tested build and select a reader before issuance. Validate exit
status and one complete JSON document within the consumer's byte limit.
Reject unsupported protocols, unexpected envelope or subject fields,
missing required fields and unrecognized required output capabilities.
The fixture checks the exact field sets for its worker packages, worker
results and gate envelopes. It rejects an unsolicited self-review report.
An extension needs a separately selected, supported contract. If either
side lacks a required capability, stop without a lossy conversion.
This cycle introduces no new wire fields.

Select the assurance profile from the trusted task before reading a
reply. The current fixture requires the explicit `review-independent`
trigger and level in inspection and gate before issuance. The earlier
0392 capture uses the `invariant` trigger and lightweight review. Keep
these profiles distinct. The examples assume one allowed output file,
one named reviewer and no resource selection. They check the fields
used for this cycle and do not implement a universal schema validator.

Require a nonblank reason on `failed` or `changes_requested`. For a
completed review, every supplied reason or finding must be a single
line starting with `advisory: ` followed by nonblank content. Refuse
incompatible expectation flags and context levels before launch.

For each activated run keep the task, actor, role, run ID and input
subject. Compare repository, baseline, head, candidate and worktree.
Implementation and fix results describe their output, which can differ
from the input. A review must still cover its issued input. Check the
review binding, actor and changed files. Associate each accepted result
with exactly one evidence ID for that run. Never count a worker report
as verification or a reviewer's finding as an independent pass.

A passing live gate still requires an authorized owner action. After
completion the historical subject includes the completion run ID. Its
reviewed SHA and selected evidence remain bound to the original candidate.
The lifecycle commit has its own identity. Compare both with the
[receipt](task-system.md) and preserve earlier attempts for audit.
