# Agent experience and context-efficiency report

APK is operated by AI agents; TypeScript quality alone is insufficient. This
report uses measured document/contract sizes and observed workflow costs. Token
counts are estimates (bytes/4), not tokenizer counts.

## Measured context surface

| Surface | Size |
| --- | ---: |
| `AGENTS.md` | 85 lines / ~6.8 KB |
| `docs/task-system.md` | 931 lines / ~158 KB |
| `docs/architecture.md` | 180 lines / ~31 KB |
| `docs/decisions.md` | 2,915 lines / ~294 KB |
| Task contracts | 215 active files (+159 archived); average 114 lines; average 9.8 context files |
| `apk prompt` for 0371 | ~3.5 KB, 74 lines |
| 0371 context files | 16 files, 552 KB, ~138k estimated tokens |
| Root CLI help | ~9.1 KB |
| Task CLI help | ~2.8 KB |
| Workspaces CLI help | ~1.8 KB |

The 0371 context is a worst-case research task: it includes the full decisions
journal, audit, briefs, backlog and release records. A normal implementation
task is smaller, but even 50–100k tokens of mandatory context is expensive for
local models and leaves little room for source/tests.

## Lifecycle command cost

A normal completion path is roughly:

1. claim (or prepare workspace + claim);
2. verify (often one or more reruns);
3. review transition;
4. review prompt/submit (and possibly a separate reviewer);
5. gate;
6. done;
7. commit task-file bookkeeping;
8. cleanup/preserve for a workspace.

Operator recovery, contract amendments, epochs, duplicate-completion
classification and release qualification add more commands and explicit
approvals. The commands are individually documented, but the agent must know
which recovery path applies and which authority is current.

## What is necessary for correctness

- owner/agent registration and reservation ownership;
- claim baseline and material contract pin;
- candidate/scope/attribution checks;
- verification evidence bound to candidate;
- independent review where policy requires it;
- completion record with evidence set and policy snapshot;
- historical Gate after workspace removal;
- preservation/cleanup fence;
- fail-closed handling of malformed/ambiguous journals.

These cannot be removed for convenience.

## What is mostly ceremony or duplicated presentation

- Multiple ways to inspect the same state (`status`, `attention`, `tasks`,
  `provenance`, `task evidence`, `task gate`) with overlapping projections.
- Repeated restatement of the same invariants in AGENTS, task-system, decisions
  and task contracts.
- Large help texts that agents rarely need after the first task.
- Manual run-log/task-file bookkeeping steps that could be derived from a
  transition result.
- Separate review transition + review prompt + review submit commands that
  could be one guided flow with explicit checkpoints.

## Answers to the required questions

1. **What is necessary for correctness?** Ownership/reservation, baseline and
   candidate pinning, evidence binding, review independence, completion
   snapshot, historical Gate, preservation/removal fence, fail-closed journal
   validation.
2. **What is mostly ceremony?** Repeated status/attention/provenance views,
   duplicated help/instruction text, manual bookkeeping restatements, and
   multi-step review/approval invocations that could be guided by one state
   machine.
3. **What can be shortened without losing guarantees?** Split `docs/decisions`
   into an index + ADR files; generate task-type context packs instead of
   repeating all policy; keep AGENTS as a short index with exact links; reduce
   duplicate invariants in task contracts by referencing canonical sections.
4. **What can be safely automated?** Deriving run-log/task-file bookkeeping
   from a committed transition result; suggesting the next command from gate
   blockers; preserving/cleaning a completed workspace as one guarded flow;
   generating a review prompt from the current candidate.
5. **Which diagnostics could suggest recovery?** Missing owner/registration,
   stale baseline/epoch, interrupted verification containment, duplicate
   completion, missing review budget, malformed journal, unavailable source,
   and workspace preservation conflict. Each should name the exact supported
   command and the authority it will change.
6. **How to make APK friendlier to Codex/OpenCode/Claude Code/local models?**
   Smaller canonical context, explicit command aliases/deprecations, stable
   JSON output, machine-readable blocker codes, and recovery suggestions that
   do not require reading the full decisions journal.
7. **What is hardest for limited-context models?** The 34-file combined domain (26-file value cycle),
   the 9k-line task facade, the 19.8k-line test file, long decision history,
   implicit lock/authority ordering, and multi-journal recovery reasoning.
8. **Can actions be reduced without weakening provenance/review?** Yes:
   guided transition commands that still require the same evidence and
   independent review; fewer repeated reads; automatic next-action diagnostics;
   generated context packs. Do not remove approvals, ownership checks or
   evidence validation.

## Concrete friction evidence

- `apk task verify` can run without `--owner`, but gate eligibility depends on
  owner registration; agents must read policy to know the consequence.
- `apk tasks` lists tasks while `apk task ...` operates on one task; the
  singular/plural split is easy to confuse.
- `pnpm exec apk` and `pnpm exec apkit` are aliases; docs use both.
- Historical Gate failures distinguish legacy/unknown, missing snapshot,
  duplicate completion, stale baseline and source incompleteness, but the agent
  must choose among recovery, reclaim, epoch and reconciliation.
- The research context for 0371 is ~138k estimated tokens; a local model may
  need selective context even when the task is well specified.

## Recommendations (research only)

- A generated "task start pack" with: contract, baseline, current gate blockers,
  required context excerpts and the next supported command.
- A stable diagnostic code + safe detail + next action schema.
- ADR index and task-type policy excerpts.
- Guided but explicit review/approval flows; no bypass of independence.
- Split the task facade and tests so agents can load a smaller domain.

No recommendation here authorizes removing provenance, independent review,
ownership checks or fail-closed evidence validation.
