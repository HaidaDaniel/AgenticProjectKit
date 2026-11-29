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
