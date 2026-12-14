# R01 — Exact candidate evidence ledger

**Code:** `51019449393cf337a1e673926853df79176ae186` · **Scope:** disposable Linux checkout only · **Tools:** Git 2.56.1, Node 24.24.0, pnpm 11.25.0, dependencies resolved from exact frozen lockfile with lifecycle scripts disabled. Package specifies Node ≥22.22.1 and pnpm 10.28.1; these are targeted R01 tests, not canonical qualification. Tracked production files were not edited.

## Source discovery boundary

One empty committed Git repository, no archived receipts, all linked worktrees detached and healthy. Add one at a time with native Git. Counts include primary; exact imported dist functions: [`countLiveWorktreeRegistrations`, `listLifecycleSources`, `withLifecycleRecoveryBudget`](https://github.com/HaidaDaniel/AgenticProjectKit/blob/51019449393cf337a1e673926853df79176ae186/src/core/repository/lifecycle-sources.ts). The wrappers and manual reduction were called only in this disposable fixture. One timed sample per row, not a benchmark or SLA.

| Native live | Operating (complete, sources, ms) | Recovery (complete, sources, ms) |
|---:|---|---|
| 27 | true, 27, 60 | true, 27, 39 |
| 28 | true, 28, 36 | true, 28, 39 |
| 31 | true, 31, 51 | true, 31, 52 |
| 32 | true, 32, 41 | true, 32, 52 |
| 33 | **false**, 32, 59 | true, 33, 56 |
| 128 | false, 32, 43 | true, 128, 161 |
| 129 | false, 32, 44 | **false**, 128, 251 |

- Operating limit diagnostic at 33/128/129 says discovery stopped at 32 and that APK cleanup requires at most 128 live worktrees **and complete authority**. Recovery limit diagnostic at 129 tells the operator to reduce non-APK registrations. After removing only fixture-owned native worktrees to 31, ordinary discovery was complete, 31 sources.
- Separate exact **CLI mutation control** using the same disposable fixture (not customer state): write and commit a synthetic in-progress task owned by fixture; start at 31 registrations; `workspaces create --task 0001 --owner fixture --name candidate --branch fixture-apk --json` exits 0, registrations 32. Second call with a fresh name and branch exits 1, registrations still 32; `git show-ref --verify` for the refused branch exits 1. Diagnostic: "Refusing a new workspace: the repository already has 32 live worktrees and lifecycle coverage is bounded at 32." This verifies admission, not a 33→32 managed cleanup or any Historical Gate.
- A preliminary `prepare` call without a task card hit missing-task preflight, not capacity. It is excluded from admission evidence. No count or ownership changes were exercised in real downstream repos.

## Targeted existing source tests

Compiled exact TS to an isolated output, copied the tracked Handlebars templates, then used Node's test name filter for these seven cases. Final **7 PASS, 0 FAIL**; not the full source suite. An earlier direct harness attempt produced 4 PASS and 1 missing-template failure because the temporary build did not yet contain nested templates; after copying those templates it passed. That earlier failure is a fixture error, not a product failure.

| Candidate test | Protected behavior |
|---|---|
| [CLI: creates/lists/removes only exact owned worktree](https://github.com/HaidaDaniel/AgenticProjectKit/blob/51019449393cf337a1e673926853df79176ae186/src/cli/cli.test.ts#L898-L933) | Idempotent list, dry run nonmutating, exact apply, single-worktree fallback |
| [Stale metadata](https://github.com/HaidaDaniel/AgenticProjectKit/blob/51019449393cf337a1e673926853df79176ae186/src/cli/cli.test.ts#L1051) | Explicit apply required |
| [Ignored nested repository](https://github.com/HaidaDaniel/AgenticProjectKit/blob/51019449393cf337a1e673926853df79176ae186/src/cli/cli.test.ts#L1609) | Foreign data and unique commit preserved |
| [Unavailable source](https://github.com/HaidaDaniel/AgenticProjectKit/blob/51019449393cf337a1e673926853df79176ae186/src/cli/cli.test.ts#L1672) | Refusal without pruning either registration |
| [Preview is read-only and binds ID](https://github.com/HaidaDaniel/AgenticProjectKit/blob/51019449393cf337a1e673926853df79176ae186/src/cli/cli.test.ts#L1697) | Read-only and no target substitution |
| [Interrupted create intent](https://github.com/HaidaDaniel/AgenticProjectKit/blob/51019449393cf337a1e673926853df79176ae186/src/cli/cli.test.ts#L1851) | Visible durable intent; ambiguous retry refuses |
| [Operating bound and scoped recovery](https://github.com/HaidaDaniel/AgenticProjectKit/blob/51019449393cf337a1e673926853df79176ae186/src/core/tasks/lifecycle-worktree.test.ts#L983-L1004) | Partial view refuses; scoped budget does not leak |

Known limits: no assertion of reboot/power cut, sustained saturation, huge archives, alternate filesystem or history retention. The [developer release evidence](https://github.com/HaidaDaniel/AgenticProjectKit/blob/6f26ccc31bbfa557e0e31afca62860920fd60584/audits/v0.6.6/51019449/development/README.md) is a different task and neither substituted for nor rerun by this research.
