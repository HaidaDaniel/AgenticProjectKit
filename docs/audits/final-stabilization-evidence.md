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

## 0338 — Finite invariant register and release-gate assurance

### Invariant register

| ID | Invariant | Primary operations | Readers/writers | Locks/order | Durable boundaries | Tests |
|---|---|---|---|---|---|---|
| I1 | One logical task has at most one valid mutable owner per common store | claim, recovery, release, block, cancel, done, prepare, adoption | reservation, task header, recovery journal | common task lock -> reservation -> local lock | reservation create/rebind/unlink; task write | concurrent claim/recovery, sibling fence, prepare |
| I2 | One logical task has at most one managed workspace | create, prepare, adopt, cleanup | canonical records, intents, registration | workspace lock -> common task lock | intent, record, marker | duplicate/concurrent create, adoption duplicate, prepare retry |
| I3 | No APK-owned workspace mutation escapes the canonical base | create, prepare, adopt, cleanup, intent reconciliation | canonical base, registration/admin, marker | workspace lock | intent, marker, record, worktree add/remove | admin/.git, symlink base, outside intent, preview/apply |
| I4 | Independent clones remain separate domains | all coordination | common store/commonId | per common store | reservations/locks/records | clone identity tests |
| I5 | Foreign records cannot authorize ownership/destruction | prepare resume, adoption, cleanup, inventory | canonical identity, registration, admin, marker | workspace+task locks | record/marker/removal | copied record, tampered marker, foreign owner |
| I6 | Every durable intermediate state is valid, recoverable, or safely held | claim, release, block, done, cancel, prepare, adoption | journals, task state, reservation | shared+local locks | every append/rename/unlink | fault hooks, SIGKILL, retry matrix |
| I7 | History cannot claim a transition that did not happen | release/block/claim readers, gate, provenance | task-baselines journal, task state | shared lock during writes | handoff/baseline append | handoff failure, trailing handoff, lineage |
| I8 | Terminal transitions cannot strand ownership reservations | done, cancel, release, block, recovery | task state, reservation, recovery journal | shared+local locks | state write, unlink, intent/committed | unreadable/replacement/re-orphan, SIGKILL done/canceled |
| I9 | Preview never authorizes apply without fresh validation | adoption, cleanup | record, registration, admin, marker, base | workspace+task locks | marker/record write, worktree remove | HEAD/base swap, revalidation tests |
| I10 | Agent-facing instructions match supported operations | policy, exporters, CLI registry/help, docs, dist | neutral policy, AGENTS/adapters, registry, docs | n/a (read-only) | generated files/build | renderer + docs semantic guards, sync |
| I11 | Cleanup preserves unretained evidence, dirty data and ambiguous Git state | cleanup | status, integration proof, task state | workspace lock | metadata removal/native removal | dirty/ignored/integration/locked tests |
| I12 | Release verification executes every required suite | test:source/test:docs/quality/release:check/CI | test inventory, discovery guard | n/a | package scripts/CI | discovery guard, mutation-boundary, release gate |

### Deterministic failure/fault matrix

| Original P1 | Reproduction | Corrective task | Regression evidence |
|---|---|---|---|
| separate-git-dir admin/.git accepted | native fixture, resolver returned admin | 0334 | admin/.git fail-closed test |
| symlinked base adoption/cleanup escape | outside sentinel worktree | 0334 | symlink adoption/cleanup refusal, sentinel unchanged |
| release/block handoff before state | forced task-write failure left clean lineage | 0335 | handoff-failure restore, trailing-handoff intervening |
| terminal SIGKILL strands reservation | real child SIGKILL after done/canceled | 0335 | real SIGKILL done/canceled recovery |
| prepare resume trusts copied record | record copied A -> B | 0336 | copied-record refusal, no target reservation |
| stale separate-worktree guidance | live runtime/CLI/docs/dist | 0337 | renderer/docs semantic paraphrase guard |

Additional failure rows: unreadable reservation, replacement reservation, re-orphan after committed, foreign interrupted intent, target state/baseline before rebind, block handoff failure, preview/apply base swap, outside intent, tampered marker, missing checkout.

### Task 0317 decision

**DEFER_SAFE — not a release blocker.** Cleanup's hold on unretained `.agentic` journals is the deliberate data-safety invariant. The supported operator path is to archive/copy the journals to a durable location, verify the copy, remove the originals from the checkout, then rerun cleanup; this was reproduced end-to-end. A narrow preview-first `workspaces cleanup --archive-journals <dir>` would remove the manual step, but full repository-scoped storage (0317) is only required for automatic archival plus queryable post-cleanup provenance. The residual is documented and does not prevent a supported lifecycle.

### Downstream-shaped validation

- Read-only identity/pin/worktree/legacy inspection for translator-agent, media-core and nuts-garden at `#v0.6.2`.
- nuts-garden legacy `nuts-garden-ux-sprint/.apk-workspaces/{0100,0101}` is reported `legacy-side-checkout` from primary and linked inventory and preserved.
- Disposable nuts-garden clone prepared real todo `0074`, claimed it and published the baseline; a synthetic full lifecycle prepared, verified, completed, integrated and cleaned up after journal archival.
- translator-agent prepare `0261` failed closed because committed `0507` is `review`; no mutation.
- All three downstream pins resolve to `b4df405` and cannot consume the candidate until a new immutable tag/SHA and `apk sync --write`.

### Performance

Measured at candidate `7293baa` (pre-0334) against v0.6.2 on the 32-worktree fixture; `status`/`provenance`/`gate` medians were neutral to slightly faster (e.g. status 740 vs 750 ms, status --json 740 vs 820 ms, gate 780 vs 800 ms). The ~79 MiB pathological fixture was faster with lower RSS. Real downstream medians were within roughly ±5%; nuts-garden lint was +31% but sub-second. No material regression.

### Remaining bounded limitations

- Generated policy and Git/worktree containment are cooperative, not OS-level sandboxing or filesystem isolation.
- Task Markdown visibility remains checkout-local (0314/0317); a linked checkout can show stale task state.
- Cleanup holds while unretained ignored journals exist; manual archival is the supported path (0317 deferred safely).
- Windows/macOS case/junction/rename behavior and power-loss durability were not exercised.
- Historical ADR-0101 wording is superseded by ADR-0124 but not rewritten (append-only history).
- The candidate is not a published release; package version remains 0.6.2.

### Release checklist (not executed)

- [x] Six original P1s corrected in Tasks 0334–0337.
- [x] Independent review passed for each corrective task.
- [x] Main-tree canonical release gate at `7c15d61` (1086/1086, coverage 90.80/81.74/98.05/90.80, sync clean).
- [x] Fresh clean-clone canonical release gate at `5923e5f` (1086/1086, coverage 90.81/81.75/98.05/90.81, sync clean).
- [ ] Decide whether to implement the narrow journal-archival command or keep the documented manual path.
- [ ] Bump version/changelog/release note to 0.6.3, run hosted CI, tag immutably, update downstream pins and regenerate instructions with `apk sync --write`.
- [ ] Do not push, tag, rewrite history or mutate downstream repositories until the operator authorizes publication.


## 0339 — Canonical source-suite health for the registry guard

### Pre-fix evidence

`src/core/templates/renderer.test.ts` read the registry via `new URL("../../cli/command-registry.ts", import.meta.url)`. Under the canonical `test-source.mjs` compiled runner the test executes from a temporary `dist/core/templates` tree, so the URL resolved to a non-existent `.ts` file and `pnpm test:source` failed 1/1086 while the tsx-only focused run passed.

### Correction

The registry source path now resolves from `process.cwd()` (`<repo>/src/cli/command-registry.ts`), matching the other source reads in the test; the semantic checks are unchanged. The evidence release-gate checklist was corrected to mark the gates unverified until rerun, and the performance measurement SHA is now explicit.

### Post-fix evidence

```text
$ node scripts/test-source.mjs src/core/templates/renderer.test.ts
tests 47, pass 47, fail 0
```

Full canonical source suite: `tests 1086, pass 1086, fail 0`. Main-tree canonical release gate at `7c15d61`: exit 0; coverage 90.80 % statements/lines, 81.74 % branches, 98.05 % functions; generated files in sync; audit warnings only; quality policy pass. The clean-clone gate was run at `5923e5f` (1086/1086, coverage 90.81/81.75/98.05/90.81, sync clean, quality pass). 0338 is blocked on task-scope lineage after the intervening 0339 corrective commit, but its invariant register and guard deliverable is committed at `40ab17a` and no correctness defect remains.
