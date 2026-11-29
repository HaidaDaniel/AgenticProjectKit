# APK — Final Workspace Correctness Stabilization Report

Date: 2026-11-29
Code candidate: `5923e5f9ccfb5061f80e06435beebd371004a819`
Final documentation commit: this report's commit
Release boundary: v0.6.2 peeled `b4df405205e6ea66ae88c1093ea9bd6ae28080a0` (unchanged)
Coordinator: `opencode-p1-corrective`

## 1. Final Git state

| Item | Value |
|---|---|
| Local `main` before this report | `5923e5f9ccfb5061f80e06435beebd371004a819` |
| `origin/main` | `de518cdae68766c8f9f7a9beba59ba11fb12b044` (pushed at the start of the sprint) |
| v0.6.2 tag / peel | `bedff6e5...` / `b4df405205e6ea66ae88c1093ea9bd6ae28080a0` |
| Tasks 0334–0337, 0339 | `done` |
| Task 0338 | `blocked` on task-scope lineage; invariant-register/guard deliverable committed at `40ab17a` |
| Working tree | only pre-existing untracked `.tasks/0285-*`, `docs/adoption-report.md`, `docs/reviews/` |
| Package version | `0.6.2` (not bumped) |

No final push, tag, release, history rewrite, or downstream mutation was performed.

## 2. Corrective task and commit map

| Task | Purpose | Key commits |
|---|---|---|
| 0334 | Canonical topology + workspace base containment | `6626509`, `ffacf25`, `562a070` |
| 0335 | State-first handoff + terminal reservation recovery | `5f5fb8d`, `fe285ec`, `43f4eae`, `a398fdd`, `e0bebc0` |
| 0336 | Prepare resume identity proof | `a245080`, `8eb024c`, `690bdd8` |
| 0337 | Live instruction reconciliation + semantic guard | `bac6441`, `768f296`, `c3aaa2b`, `1ff4fea` |
| 0338 | Invariant register + discovery hardening (blocked) | `40ab17a`, `3dca3be` |
| 0339 | Compiled-runner registry guard repair | `7c15d61`, `dd5ff9d`, `5923e5f` |

## 3. Six original P1 dispositions

| P1 | Status | Evidence |
|---|---|---|
| separate-git-dir admin/.git accepted | **Fixed** (0334) | admin/.git fails closed; no admin mutation |
| symlinked base adoption/cleanup escape | **Fixed** (0334) | outside sentinel and registration unchanged; all operations use the contained-base gate |
| release/block handoff before state | **Fixed** (0335) | state-first with rollback; trailing handoff on unexpected state is intervening |
| SIGKILL leaves terminal reservation | **Fixed** (0335) | release-only fenced recovery; real SIGKILL done/canceled tests |
| prepare resume trusts copied record | **Fixed** (0336) | independent repo/registration/admin/marker/task-state validation before reserve/rebind |
| stale separate-worktree guidance | **Fixed** (0337) | live runtime/CLI/docs/dist reconciled; semantic paraphrase guard |

Newly discovered P1 during final review: compiled-runner registry guard path (`0338` review) — **fixed by 0339**.

## 4. Invariant register and test matrix

The finite I1–I12 register, the deterministic failure/fault matrix, and the mapping of all six P1s to corrective tasks/tests are in `docs/audits/final-stabilization-evidence.md` (sections 0338 and 0334–0337). No general-purpose formal framework was introduced.

## 5. Independent review findings

- 0334: pass after the containment re-review; P3s only (reservation side effect before out-of-base refusal, pre-lock adoption snapshot, stale evidence note).
- 0335: pass after four reviews; P3s only (replacement test exercises owner branch only, legacy identity wildcards).
- 0336: pass after ordering fix; P3s only (ordering test outside declared pattern, indirect edge cases).
- 0337: pass after guard/evidence fixes; P3s only (broad approval-line exemption, checkout/worktree-add noun families, historical ADR-0101 not marked superseded).
- 0338: blocked on scope lineage after the 0339 corrective commit; its invariant-register/guard deliverable was independently reviewed and is committed.
- 0339: pass after recording full-suite and release-gate evidence.

## 6. Newly discovered defects and disposition

- **P1 compiled-runner registry path** — fixed in 0339; canonical suite 1086/1086.
- **P2 terminal recovery edge cases** (duplicate intent, release-before-committed, replacement reservation, re-orphan, unreadable reservation) — fixed in 0335; tests added.
- **P2 prepare target validation after rebind** — fixed in 0336.
- **P3 semantic-guard coverage** — broadened in 0337; remaining passive/noun-family gaps are documented and do not affect live sources.

## 7. Task 0317 decision

**DEFER_SAFE — not a release blocker.** Cleanup's hold on unretained `.agentic` journals is the deliberate data-safety invariant. The supported operator path (archive/copy journals to a durable location, verify, remove originals, rerun cleanup) was reproduced end-to-end. A narrow preview-first archival command would improve usability; full repository-scoped storage is only required for automatic archival plus queryable post-cleanup provenance.

## 8. Complete clean-clone verification

At `5923e5f`, fresh `git clone --no-hardlinks` and `pnpm install --frozen-lockfile`:

```text
$ NODE_OPTIONS=--max-old-space-size=4096 pnpm release:check
EXIT=0
tests 1086, pass 1086, fail 0
All files | 90.81 % Stmts | 81.75 % Branch | 98.05 % Funcs | 90.81 % Lines
Generated files are in sync.
Audit: warnings; Quality policy: pass
```

Main-tree gate at `7c15d61`: exit 0, 1086/1086, coverage 90.80/81.74/98.05/90.80, sync clean. Tools: Node v24.22.3, pnpm 10.28.1, Git 2.43.0.

## 9. Remaining bounded operational limitations

- Generated instructions and Git/worktree containment are cooperative, not OS-level sandboxing or filesystem isolation.
- Task Markdown visibility remains checkout-local (0314/0317); a linked checkout can show stale task state.
- Cleanup holds while unretained ignored journals exist; manual archival is the supported path (0317 deferred safely).
- Windows/macOS case/junction/rename behavior and power-loss durability were not exercised.
- Historical ADR-0101 wording is superseded by ADR-0124 but not rewritten (append-only history).
- Task 0338 is blocked on scope lineage metadata, not a correctness defect; its deliverable is committed.
- The candidate is not a published release; package version remains `0.6.2`.

## 10. Release checklist

- [x] Six original P1s corrected and independently reviewed.
- [x] Invariant register and fault matrix created.
- [x] Main-tree canonical release gate at `7c15d61`.
- [x] Fresh clean-clone canonical release gate at `5923e5f`.
- [x] Discovery, mutation-boundary, renderer, docs and sync guards green.
- [ ] Operator decision on the narrow journal-archival command vs documented manual path.
- [ ] Version/changelog/release note bump to `0.6.3`, hosted CI, immutable tag, downstream pin update and `apk sync --write`.
- [ ] Do not push, tag, release, or mutate downstream repositories until the operator authorizes publication.

## Final decision

**`READY_FOR_V0_6_3_PUBLICATION`**

All six confirmed integrated-audit P1s are corrected and independently re-reviewed; the full canonical source suite and both release gates pass at the exact candidate SHA; the invariant register and fault matrix are in place. The remaining items are bounded operational limitations (0317 retention, checkout-local visibility, cooperative-not-OS isolation) and the blocked assurance task 0338's bookkeeping, not unresolved correctness defects.
