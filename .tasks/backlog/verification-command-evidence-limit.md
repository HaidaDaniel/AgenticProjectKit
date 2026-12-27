# Verification runs accepted commands over 240 characters but cannot record their evidence

Backlog-Id: b411bc2e-95f4-46a7-9e2c-cd71e1456a7f
Status: promoted
Priority: high
Promoted-Task: 0406

## Motivation

APK accepts a required local command, runs it successfully, then refuses to save the result. The task stays blocked even after independent review. Retrying can repeat side effects.

**Downstream incident, 2026-12-27.** On v0.6.6 (51019449) a planning task used a 293-character Python dependency graph check. Creation, lint and claim succeeded. The check exited 0 over 118 cards when run directly. Six preceding checks had current PASS evidence and an independent reviewer verified the graph and passed the candidate. The gate still reported missing evidence for the seventh check. Shortening the command to 237 characters preserves the graph test but changes the pinned task contract. An operator-approved amendment and fresh verification are required. The task was blocked to release the checkout.

**Reproduction on main at 5aec735, version 0.6.6+a.** Use a fresh disposable Git fixture per length with APK configured, current instruction exports, a tracked README.md, ran.log ignored and a registered owner named probe. Use a POSIX shell. The comment pads the command without changing its effect.

```sh
n=241
checks=$(node -e '
const check = (id, command) => ({id, type:"automated", required:true,
  environment:"local", profile:"deterministic", command})
const command = "echo ran >> ran.log #".padEnd(Number(process.argv[1]), "x")
console.log(JSON.stringify([check("short", "true"), check("length", command)]))
' "$n")
apk task create --title "Command boundary" --scope docs --type docs --risk low \
  --allowed README.md --context README.md --verification-json "$checks"
apk lint --json
apk claim 0001 --owner probe
echo updated >> README.md
git add -- README.md .tasks/0001-command-boundary.md
git commit -m "Fixture candidate"
apk task verify 0001 --owner probe
apk task gate 0001
```

In a new fixture the first ID is 0001. Inspect the gate even if verify exits 1. In every case creation, lint and claim succeeded and ran.log contained one line after verification.

| ASCII length | verify | Current evidence | Gate | Run journal immediately after verify |
|---|---|---|---|---|
| 239, 240 | 0 | Both checks pass | Pass | started and terminal |
| 241, 293 | 1 | short passes, length missing | Blocked | started only |

```text
Invalid task evidence:
- Evidence.command must be at most 240 characters.
```

At 241, running `apk task verify 0001 --owner probe --resume` appended a second line to ran.log and failed identically. APK settled the first attempt as interrupted. The new attempt again lacked a terminal record. Inspect .agentic/evidence.jsonl and .agentic/verification-runs.jsonl. This example requires no private repository, credentials or external service.

**Cause observed in source.** In src/core/tasks/index.ts, parseVerificationCheck accepts a non-empty command. Length checks on short references cover artifact, evidence and evidenceRef. verifyAdmittedTask copies the command into appendTaskEvidence after execution, before the terminal journal append. In src/core/tasks/evidence.ts, normalizeEvidenceRecord reads command via optionalText with its default limit of 240 UTF-16 code units and a single-line constraint. The exception interrupts publication after earlier evidence may already have been written.

## Why not now

The downstream workaround is to keep commands within 240 units before claim or invoke a tracked host script when scope permits. Existing pinned tasks need a supported recovery path. Select a compatible evidence representation and validate it against prior records before changing the writer.

## Promotion criteria

- criterion-1: Confirm the boundary and resume behavior in an isolated CLI regression fixture on the target branch.
- criterion-2: Choose and document one bounded command contract for task input and evidence including existing claimed tasks and older readers.
- criterion-3: Agree on recovery semantics for a completed command whose evidence could not be published. Preserve candidate binding and independent review requirements.

## Proposed outcome

Prefer storing the exact command with a dedicated bounded limit shared by parsing and evidence validation. Keep short locator limits independent. If the representation cannot hold a command, identify the task, check ID, measured length, unit, limit and remedy at creation or lint and before any command runs. Handle pre-existing contracts explicitly without silently rewriting them.

Cover structured JSON, legacy command lists, edited Markdown, single-line rules, Unicode, both sides of the chosen limit and the 293-character regression. Verify pass and fail outcomes, restart, resume and stale candidates. Confirm that distinct commands with a shared 240-character prefix cannot reuse each other's evidence. Preserve old evidence and the normal amendment process.

On an evidence write failure, retain earlier valid records, report exactly which checks ran and what remains unrecorded, and close the run with an accurate failure when safe. Warn before retrying effects that may already have occurred. Never manufacture a pass, truncate command identity or suggest manual evidence for a required local automated check.

## References

- src/core/tasks/index.ts
- src/core/tasks/evidence.ts
- src/core/tasks/verification-runs.ts
- src/core/tasks/task.test.ts
- docs/task-system.md
