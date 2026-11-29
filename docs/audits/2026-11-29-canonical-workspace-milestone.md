# APK — Canonical Multi-Agent Workspace Governance Milestone Report

Date: 2026-11-29
Candidate: `7293baab3c93905dafb1fa9e3c68bb2e0b0a8b06` (`v0.6.2-51-g7293baa`)
Release boundary: v0.6.2 peeled `b4df405205e6ea66ae88c1093ea9bd6ae28080a0`; tag unchanged.
Coordinator: `opencode-p1-corrective`

**Final verdict: `BLOCKED_BY_UNRESOLVED_CORRECTNESS_DEFECTS`**

The implementation and both canonical release gates pass, but the independent integrated audit found multiple confirmed P1 correctness defects that are not resolved by Tasks 0326–0333. Readiness is therefore not claimed.

---

## 1. Final repository identities

| Item | Value |
|---|---|
| Local `main` HEAD | `7293baab3c93905dafb1fa9e3c68bb2e0b0a8b06` |
| `origin/main` | `4b9025ca4809f433442de3f21d73bfcecda05e4f` (not pushed) |
| v0.6.2 tag / peel | `bedff6e5b8b83794e8614b0dca1c0ca674adc2ed` / `b4df405205e6ea66ae88c1093ea9bd6ae28080a0` |
| Package version | `0.6.2` (candidate not version-bumped) |
| Working tree | only the pre-existing untracked `.tasks/0285-*`, `docs/adoption-report.md`, `docs/reviews/` |
| Tasks 0326–0333 | all `done` |
| Commits after v0.6.2 | 51 |

No tag, release, force-push, history rewrite, or downstream modification was performed.

---

## 2. Completed tasks and commit map

| Task | Claim/bookkeeping | Implementation and fixes | Completion |
|---|---|---|---|
| 0326 canonical base | `babc18a` | `e65a6c9`, `c8c849f`, `c71e629`, `fa46b58` | `52b68e0` |
| 0327 coordinator prepare | `0e75938` | `6c9086c`, `d446c8f`, `85c48e9`, `690a5dd` | `621a74a` |
| 0328 agent policy | `3da053c` | `b5f2d5e` | `c2ea388` |
| 0333 claim/terminal atomicity | `e15a5e1` | `e78260d`, `f45c36f`, `b9d473b`, `a201878` | `7293baa` |
| 0329–0332 prior sprint | — | `bbd504e`, `aec39a2`…`2709614`, `3c287f7`…`85f3c5e` | `6e7c447` |

`0333` was created as a narrow corrective task after the residual reassessment confirmed WS-6 and WS-7. It was reviewed and gated; its remaining P3 (sibling test not in the task's narrow verification pattern) is covered by the full suite and final release gate.

---

## 3. Implemented coordinator command and usage

```
apk workspaces prepare --task <task-id> --owner <agent-id> \
  [--branch <name>] [--name <dir>] [--baseline <ref>] [--json]
```

Example:

```bash
pnpm exec apk agent register --id worker-a --platform linux --model local
pnpm exec apk workspaces prepare --task 0327 --owner worker-a --json
# -> { workspace: {...}, checkoutPath: "<primary>/.apk-workspaces/prepare-0327", claimed: true }
cd "<primary>/.apk-workspaces/prepare-0327"
```

Pipeline: canonical workspace lock → shared task coordination lock → validate unclaimed todo task and pinned contract → refuse committed mutable occupancy → reserve → pinned `git worktree add` → atomic reservation rebind → target claim + baseline → marker/record → intent clear. `coordinationHeld` prevents nested shared-lock acquisition. Same-owner interruptions resume; foreign records/intents fail closed.

Existing commands: `workspaces create` (already-claimed task handoff), `adopt`, `cleanup`, `inventory`, `status`, plus `task recover/reconcile`, `claim/release/review/block/cancel/done/epoch`.

---

## 4. Canonical workspace layout

| Path | Purpose |
|---|---|
| `<primary>/.apk-workspaces/<name>` | canonical managed worktrees |
| `<primary>/.agentic/workspaces/<workspace-id>.json` | canonical workspace records |
| `<primary>/.agentic/workspaces/intents/<id>.json` | durable creation/prepare intents |
| `<git-common-dir>/apk-reservations/<task-id>.json` | shared task/branch reservations |
| `<git-common-dir>/apk-task-locks/<task-id>.lock` | shared per-task coordination lock |
| `<git-common-dir>/apk-workspace-locks/workspace.lock` | common-scope workspace mutation lock |
| `<assigned-cwd>/tmp/apk/` | task-specific scratch (not evidence) |

Repository identity: `repository:${sha256(normalizePathCase(realpath(canonical primary checkout)))}`, with accepted legacy lexical aliases for existing primary records.

---

## 5. Lifecycle invariants claimed and tested

- One canonical primary checkout per shared Git common store; bare and separate-git-dir layouts fail closed; the first porcelain entry is never assumed primary.
- One managed workspace per task across the common store; concurrent create/prepare converge on one.
- Owner and checkout fencing: a different owner/checkout cannot transition; a sibling cannot steal or force-release a live reservation.
- Shared lock order: workspace lock first, then shared task lock, then reservation/local lock; no nested shared-lock acquisition.
- Created/prepared workspaces can claim, epoch, review, release and complete their own task; the creator is fenced out after handoff.
- Claim baselines never outlive an unpublished claim; terminal transitions release the reservation, with an owner-and-checkout-fenced fallback.
- Legacy side-checkout workspaces are reported read-only as `legacy-side-checkout`, never migrated or deleted automatically.
- Generated policy is advisory; it is not OS-level sandboxing or filesystem isolation.

---

## 6. Residual defect disposition (independent reassessment)

| ID | Defect | Disposition |
|---|---|---|
| WS-8 | missing-workspace cleanup left a branch reservation | **Fixed by 0326**; regression passes from linked checkout |
| WS-6 | failed claim left an authoritative orphan baseline | **Fixed by 0333**; state-first baseline with rollback and focused test |
| WS-7 | terminal transition could strand a reservation | **Partially fixed**: run-log/unlink failures are now detected and force-released within the checkout fence, but a real SIGKILL between state publication and unlink still leaves an unrecoverable terminal reservation (P1 below) |
| — | separate-git-dir with admin dir named `.git` | **P1 open**: resolver accepts the admin directory as canonical |
| — | symlinked `.apk-workspaces` base | **P1 open**: adoption/cleanup can resolve outside the repository |
| — | orphan release/block handoff before state publish | **P1 open**: lineage can be falsely `clean` |
| — | prepare existing-record resume identity | **P1 open**: a copied record can bind another repo's worktree |
| — | stale separate-worktree guidance in CLI/workflow/docs | **P1 open**: old wording remains in agent-facing surfaces |
| — | adoption force-release/re-acquire crash window | **P2 open** |
| — | epoch can absorb unproven release-gap commits | **P2 documented residual** |
| — | status `safeToCleanup` vs cleanup terminal/journal proof | **P2 open** |
| — | legacy records invisible to `workspaces status` | **P3 open** |
| 0317/0318 | durable lifecycle store / pre-claim attribution | **Deferred**; 0317 is still the root of the cleanup/retention hold |
| 0319/0322 | missing bounds/baseline-merge regression tests | **P2 evidence gap** |
| — | cross-worktree task Markdown visibility | **P2 open** (0314/0317 limitation) |

---

## 7. Downstream dogfooding

Read-only and disposable-copy validation against the local candidate:

- `translator-agent` (`#v0.6.2`, `d833f651`, 18 worktrees): inventory/status/tasks compatible with v0.6.2; prepare `0261` failed closed because committed task `0507` is `review`; no mutation.
- `media-core` (`#v0.6.2`, `9acf48c1`, 2 worktrees): inventory/status/tasks compatible; no legacy workspace.
- `nuts-garden` (`#v0.6.2`, `36f14a2c`, 30 worktrees): legacy `nuts-garden-ux-sprint/.apk-workspaces/{0100,0101}` preserved and reported `legacy-side-checkout`; primary and linked inventory agree on the legacy set; disposable clone prepared real todo `0074`, claimed it and published the baseline.
- Synthetic full lifecycle: prepare → claim → verify → done → merge → cleanup. Cleanup held on APK's own ignored journals (`.agentic/evidence.jsonl`, baselines, runs) until they were archived; then the exact worktree and canonical record were removed and the branch preserved. This is the documented retention hold (0317).
- Scenarios exercised: distinct tasks in one repo, concurrent prepare, same-task concurrent prepare, interruption hooks, uncommitted primary occupancy, observation from primary/linked/workspace, legacy preservation, generated-adapter inspection. Scenarios not fully exercised on real downstream repos: independent review/integration handoff (G) and a full cleanup on a real downstream task (H).
- **Pin boundary:** the candidate is `7293baa` but package version is still `0.6.2`; all three downstream repos pin `#v0.6.2` and cannot consume the candidate without a new tag/SHA and `apk sync --write` (which also fixes their stale `AGENTS.md`).

---

## 8. Independent final audit findings

Five independent read-only subagents audited the integrated candidate. Confirmed P1s:

1. **Topology:** `git init --separate-git-dir "$D/admin/.git"` is accepted as canonical; the resolver returns `$D/admin` and ignores the real `$D/work` checkout; create then writes into `$D/admin`.
2. **Containment:** a symlinked `.apk-workspaces` base allows adoption and cleanup of an external worktree outside the repository.
3. **Ownership:** `release`/`block` handoff is appended before task state publication; a crash leaves an orphan handoff that makes lineage `clean` and can absorb an unproven release-gap commit.
4. **Ownership crash:** a real SIGKILL between publishing `canceled`/`done` and unlinking the reservation leaves a terminal task with an unrecoverable reservation; `task recover` refuses terminal states.
5. **Prepare:** the existing-record resume path does not validate `repositoryId`, worktree registration, marker or base containment; a copied record can bind another repo's worktree.
6. **Policy:** the old vague separate-worktree guidance remains live in `src/cli/command-registry.ts`, generated `docs/cli-commands.md`, `src/core/tasks/workflow.ts` (claim refusal), `src/core/work/index.ts`, `docs/agent-exporters.md` and `docs/proposals.md`; the renderer negative guard rejects only the exact old sentence, not paraphrases.

Confirmed P2s include: adoption force-release/re-acquire crash window; epoch laundering of unproven release-gap work; `status` advertising cleanup that `cleanup` refuses; legacy records invisible to status; mutation-boundary being an inventory rather than a containment proof; test discovery permitting exclusion of renderer/sync; shallow adapter-duplication guard; obsolete-adapter lint only advisory; downstream `apk lint` failing on stale `AGENTS.md` after a repin.

No P0 data-loss or cross-repository corruption defect was confirmed.

---

## 9. Exact-SHA release verification

At `7293baab3c93905dafb1fa9e3c68bb2e0b0a8b06`:

```text
$ NODE_OPTIONS=--max-old-space-size=4096 pnpm release:check
EXIT=0
tests 1071, pass 1071, fail 0
All files | 90.98 % Stmts | 81.97 % Branch | 98.03 % Funcs | 90.98 % Lines
Generated files are in sync.
Audit: warnings; Quality policy: pass
```

Fresh clean clone at the same SHA (`/tmp/opencode/final-v063-clean`):

```text
$ pnpm install --frozen-lockfile
EXIT=0
$ NODE_OPTIONS=--max-old-space-size=4096 pnpm release:check
EXIT=0
tests 1071, pass 1071, fail 0
All files | 90.97 % Stmts | 81.93 % Branch | 98.03 % Funcs | 90.97 % Lines
Generated files are in sync.
Audit: warnings; Quality policy: pass
```

Tools: Node v24.22.3, pnpm 10.28.1, Git 2.43.0. The audit was warnings-only (`.env.example` info); no tracked dist drift. The release gate is green but does not cover the P1s above.

---

## 10. Performance comparison

From the independent downstream/performance audit (3 repetitions; baseline v0.6.2 `b4df405`, candidate `7293baa`):

| 32 worktrees | v0.6.2 median/p95 | candidate median/p95 |
|---|---:|---:|
| `status --detail` | 750 / 860 ms | 740 / 740 ms |
| `status --json` | 820 / 850 ms | 740 / 750 ms |
| `task provenance` | 650 / 660 ms | 640 / 680 ms |
| `task gate` | 800 / 840 ms | 780 / 790 ms |

Pathological ~79 MiB fixture: candidate was faster and used less RSS (`status` 1.92 s/367 MiB vs 2.71 s/390 MiB; `provenance` 1.97 s/478 MiB vs 2.46 s/551 MiB; `gate` 3.34 s/539 MiB vs 3.44 s/889 MiB). Real downstream medians were within roughly ±5%; `nuts-garden` lint was 793 ms vs 605 ms (+31%, still sub-second). No material overhead regression.

---

## 11. Limitations and boundaries

- Generated instructions and APK/Git/worktree containment are cooperative, not OS-level sandboxing or filesystem isolation. APK does not prevent arbitrary external writes or prevent sibling clones; it observes and refuses to manage them.
- Task Markdown is checkout-local; cross-worktree task visibility remains limited (0314/0317).
- Cleanup intentionally holds when ignored lifecycle journals are unretained; 0317 remains the durable-store follow-up.
- Windows/macOS case/junction/rename behavior and power-loss durability were not exercised.
- The candidate is not a published release; package version is still `0.6.2` and downstream pins cannot consume it.
- The terminal crash window is not power-loss safe; a real SIGKILL between state and reservation unlink still strands a terminal reservation.

---

## 12. Release publication checklist (not executed)

- [x] Tasks 0326–0333 done with candidate-bound verification and independent review.
- [x] Main-tree `pnpm release:check` at candidate SHA.
- [x] Fresh clean-clone `pnpm release:check` at the same SHA.
- [ ] Resolve the six P1 audit findings (topology, symlinked base, orphan handoff, terminal crash recovery, prepare record identity, stale policy wording).
- [ ] Add the missing focused regressions and harden the policy/mutation/test-discovery guards.
- [ ] Decide the terminal crash recovery contract (terminal orphan reservation recovery or an atomic terminal protocol).
- [ ] Bump version/changelog/release note to `0.6.3`, run hosted CI, tag immutably, and update downstream pins plus `apk sync --write`.
- [ ] Do not rewrite v0.6.2; do not push or tag until the P1s are resolved.

---

## 13. Remaining architectural backlog

Suggested bounded corrective tasks (not created in this milestone):

1. Canonical topology hardening: reject separate-git-dir where the invoking checkout is not registered; prove symlinked-base containment in adoption/cleanup.
2. Terminal crash recovery: allow an explicit operator recovery of a terminal task's orphan reservation, or redesign terminal state/reservation publication.
3. Release/block handoff atomicity: state-first handoff with rollback.
4. Prepare record identity: validate `repositoryId`, registration, marker and containment before resume.
5. Policy cleanup: remove stale separate-worktree wording from CLI/workflow/docs and add paraphrase-negative guards.
6. Adoption atomic rebind (replace force-release/re-acquire with the reservation rebind primitive).
7. Cross-worktree task visibility and 0317 durable lifecycle storage.
8. 0319 bounds and 0322 baseline-merge regression tests; mutation-boundary containment proof rather than inventory only.

---

## Final decision

**`BLOCKED_BY_UNRESOLVED_CORRECTNESS_DEFECTS`**

The canonical base, coordinator prepare, policy, workspace handoff, WS-6, and WS-8 work is implemented and both release gates are green, but the independent integrated audit confirmed six P1 correctness defects (plus unresolved P2s). APK v0.6.3 must not be published until those P1s are corrected and independently re-audited. The next implementation order remains 0326-derived follow-ups before a new release candidate; do not tag, publish, or repin downstream repositories yet.
