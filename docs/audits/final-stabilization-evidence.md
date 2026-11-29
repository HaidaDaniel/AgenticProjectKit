# Final Workspace Correctness Stabilization — Evidence

Candidate baseline: `de518cdae68766c8f9f7a9beba59ba11fb12b044`
Scope: the six integrated-audit P1s and the finite invariant register.

## 0334 — Canonical topology and workspace base containment

### Pre-fix evidence

- `git init --separate-git-dir "$D/admin/.git" "$D/work"` produced `primaryRoot=$D/admin`; `create` wrote `.apk-workspaces` and `.agentic/workspaces` under the administrative directory.
- A symlinked `.apk-workspaces` to an outside directory allowed `workspaces adopt --apply` and `workspaces cleanup --apply` to adopt/remove an external worktree containing `OUTSIDE_SENTINEL.txt`.

### Correction

- `resolveCanonicalWorkspaceContext` now validates the invoking top, invoking Git directory, common directory, primary candidate and native registration relationship. A non-primary invoking checkout whose Git directory is the common store (separate-git-dir) fails closed; a linked worktree must have an administration directory strictly inside the common store and a live registration.
- One `resolveContainedWorkspaceBase` gate rejects a lexical base outside the repository, any symlinked/junction ancestor, and a resolved base outside the repository. It is used by create, prepare, adopt, cleanup, status, inventory and intent reconciliation.
- Adoption and cleanup revalidate the contained base under the lock; cleanup revalidates immediately before native removal. Outside intents are preserved and reported.
- Adoption authorization is still bound to its canonical facts; the base gate runs before and inside apply.

### Post-fix evidence

```text
$ node --import tsx --test --test-name-pattern 'workspace|Workspace|canonical|legacy|primary|missing-workspace|separate-git-dir|cleanup|concurrent|adoption' src/core/tasks/task.test.ts src/cli/cli.test.ts
tests 98, pass 98, fail 0
```

New tests: `separate-git-dir with an admin .git directory fails closed`; `a symlinked base cannot authorize adoption or cleanup outside the repository` (outside sentinel and registration unchanged). The existing symlinked-base create test now reports the symbolic-link refusal.

Full focused set: task/cli/lifecycle/mutation-boundary = 625 pass, 0 fail. Static quality and build pass.

### Related invariants

I3 (no APK-owned mutation escapes the canonical base), I4 (independent clones separate), I5 (foreign records cannot authorize ownership or destruction), I9 (preview never authorizes apply without fresh validation).

### 0334 metadata recovery

The local claim baseline append for 0334 was interrupted and left a NUL line and an empty reservation file. The empty reservation was removed, the task was released and re-claimed at `6626509` (the implementation commit), and the canonical evidence was re-recorded. The implementation remains commit `6626509`; the re-claim baseline is the code-bearing commit, so this task's candidate evidence is documentation-only and the implementation is referenced by SHA in this report.

## 0335 — Release/block handoff and terminal reservation recovery

### Pre-fix evidence

- Release/block appended the handoff record before publishing the task state; a forced task-write failure left `doing/owner-a` with a trailing `release` baseline and `lineageStatus=clean`, allowing a foreign in-scope commit to be attributed.
- A real SIGKILL after publishing `canceled`/`done` before reservation unlink left the terminal task with a shared reservation; `task recover` refused terminal states.

### Correction

- Release/block now publish the task state first, then append the handoff; a handoff failure restores the prior task state. A trailing release/block handoff on a `doing`/`review` task now yields `lineageStatus=intervening` instead of `clean`.
- A fenced terminal orphan-reservation recovery mode was added: explicit actor/reason, no `--to-owner`, full reservation identity comparison, shared-lock plus local-lock serialization, checkout-binding check, owner/branch/workspace-fenced release, intent/committed journal, no task-state change, idempotent repeat.

### Post-fix evidence

```text
$ node --import tsx --test --test-name-pattern 'release handoff failure|terminal orphan reservation recovery|terminal reservation recovery survives' src/core/tasks/task.test.ts
tests 3, pass 3, fail 0
```

The SIGKILL test runs a real child process that publishes `canceled` and kills itself before reservation release; the parent verifies the reservation survives, recovers it, and verifies terminal state is unchanged.

Full focused set: task/cli/lifecycle/mutation-boundary = 630 pass, 0 fail. Static quality and build pass.

### Related invariants

I6 (durable intermediate state valid/recoverable/held), I7 (history cannot claim a transition that did not happen), I8 (terminal transitions cannot strand ownership reservations), I9 (preview/apply validation), I2/I5 (ownership/reservation fencing).

Terminal recovery also converges when a previous attempt wrote the intent but failed before the committed record: the deterministic transaction intent is reused, not duplicated, and a reservation already released by the failed attempt is completed from the pending intent. Regression tests force an unlink failure and then retry, and a real child process is SIGKILLed after publishing both `canceled` and `done`.

Terminal recovery fails closed when the reservation is unreadable or malformed, and only completes a pending intent when reservation absence is proven under the lock. Regression coverage includes block-handoff failure, an unreadable-reservation refusal followed by a convergent retry, and real SIGKILL for both terminal states.

## 0336 — Prepare resume identity proof

### Pre-fix evidence

A workspace record copied from independent repository A into repository B was accepted by `prepareWorkspace` in B: it returned `claimed: true`, bound B's reservation to A's checkout, and left B's own task `todo`.

### Correction

Before acquiring a reservation or rebinding, prepare now validates the existing record/intent against the canonical repository identity, base containment, exact path, worktree identity, live native registration, branch, administrative directory containment, ownership marker, task id and state. A foreign/copied record or tampered marker fails closed before mutation. Valid same-repository resume remains idempotent.

### Post-fix evidence

```text
$ node --import tsx --test --test-name-pattern 'prepare refuses a copied|prepare refuses a tampered' src/core/tasks/task.test.ts
tests 2, pass 2, fail 0
```

The copied-record test uses two independent repositories at the same commit, copies the record, and asserts B's prepare fails with no reservation and B's task still todo. The marker test tampers the admin marker and asserts refusal.

Full focused set: task/cli/lifecycle/mutation-boundary = 637 pass, 0 fail. Static quality and build pass.

## 0337 — Complete instruction reconciliation

### Pre-fix evidence

Live guidance still recommended an arbitrary “separate Git worktree” in the claim refusal (`workflow.ts`), same-worktree warning (`work/index.ts`), proposal errors (`proposals/git.ts`), the CLI command registry and generated reference, `docs/agent-exporters.md` and `docs/proposals.md`. The renderer negative guard rejected only the exact obsolete sentence.

### Correction

All live runtime messages, CLI registry/reference, live docs and committed dist now point to the coordinator `apk workspaces prepare`/canonical base/cwd/approval contract. The renderer test rejects imperative separate-worktree paraphrases in the policy and generated `AGENTS.md`, checks the registry source, and a docs consistency test scans the named live guidance files; historical ADRs/audits/progress remain untouched.

### Post-fix evidence

```text
$ node --import tsx --test src/core/templates/renderer.test.ts
tests 47, pass 47, fail 0
$ pnpm test:docs
tests 35, pass 35, fail 0
```

`apk sync` reports no drift. The neutral policy and adapters remain unchanged and thin.
