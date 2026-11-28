# P1 Corrective Sprint — Evidence Report

Date: 2026-11-28
Baseline: `main` / `origin/main` at `4b9025ca4809f433442de3f21d73bfcecda05e4f`
Release under test: `v0.6.2` (peeled `b4df405205e6ea66ae88c1093ea9bd6ae28080a0`)
Coordinator: `opencode-p1-corrective`

This report records the P1 corrective sprint. It is the durable evidence artifact for Tasks 0329-0332. The independent audit that motivated the sprint is at `/tmp/opencode/apk-audit-2026-11-28/REPORT.md` (disposable, unpublished).

## Scope

1. Restore canonical release-gate test discovery and the mutation-boundary guard (Task 0329).
2. Serialize recovery and claim ownership across linked checkouts (Task 0330).
3. Make managed workspace ownership usable from its own checkout (Task 0331).
4. Correct Tasks 0326-0328 contracts (Task 0332).

No `v0.6.2` tag, release, downstream repository, or task history is rewritten.

---

## Phase 1 — Release-gate integrity (Task 0329)

### Pre-fix observation (HEAD `4b9025c`, shipped `v0.6.2`)

`package.json` `test:source` selected 21 files. Four tracked test suites were never run by `pnpm test`, `pnpm quality`, `pnpm quality:ci`, `pnpm release:check`, or CI:

- `src/core/config/mutation-boundary.test.ts`
- `src/core/security/verdict-oracle.test.ts`
- `src/core/audit/lint.test.ts`
- `src/core/perf/index.test.ts`

Running the four directly:

```text
$ node --import tsx --test src/core/config/mutation-boundary.test.ts
# exit 1: missing file-level decisions for
#   src/core/tasks/claim-recovery.ts
#   src/core/tasks/reconciliation.ts
#   src/core/workspaces/adoption.ts
#   src/core/workspaces/reservations.ts

$ node scripts/test-source.mjs <four suites>
# tests 34, pass 33, fail 1 (mutation-boundary)
```

The pre-fix per-site inventory was also stale for `src/core/workspaces/index.ts`: `cleanupCreatedWorktree::mkdir` no longer existed, and `newWorkspaceId::mkdir`, `removeWorkspaceIntent::unlink`, `writeWorkspaceIntent::mkdir`, and `writeWorkspaceIntent::writeFile` were undiscovered by the matrix.

### Pre-fix suite inventory

| Suite | Selected before | Result before |
|---|---|---|
| `src/core/config/mutation-boundary.test.ts` | no | **fail** (4 missing file decisions) |
| `src/core/security/verdict-oracle.test.ts` | no | pass |
| `src/core/audit/lint.test.ts` | no | pass |
| `src/core/perf/index.test.ts` | no | pass |
| other 21 tracked suites | yes | pass |

### Correction

- Added all four suites to `package.json` `test:source`.
- Completed the mutation-boundary `MUTATION_DECISIONS` for the four mutation-owning modules with explicit trust-boundary reasons:
  - `claim-recovery.ts` — repository-contained (contained `.agentic` audit + validated common-store lock id).
  - `reconciliation.ts` — repository-contained (contained `.agentic` audit + validated common-store lock id).
  - `workspaces/adoption.ts` — external-owned (operator-proven managed worktree administration plus contained record store; rollback removes only the just-written marker).
  - `workspaces/reservations.ts` — repository-contained (exclusive reservation under the shared Git common directory with validated ids and containment).
- Completed the per-site matrix for all 18 new call sites and refreshed the stale `workspaces/index.ts` entries and the SHA-256 site fingerprint (`2087b0c0ef1159d176c12710511975809df497a97a067bb905939d36b2e15c36`).
- Added `scripts/check-test-discovery.test.mjs` and wired it into `test:docs` (and therefore `quality:static` and CI). It fails when a tracked `src/**/*.test.ts` is neither selected nor explicitly excluded, rejects duplicates and missing paths, requires the four safety suites explicitly, and self-tests that a newly added unselected suite is detected.
- No assertion or coverage threshold was weakened.

### Post-fix observation

```text
$ node --import tsx --test src/core/config/mutation-boundary.test.ts
# tests 4, pass 4, fail 0

$ node --test scripts/check-test-discovery.test.mjs
# tests 3, pass 3, fail 0

$ pnpm test:docs
# tests 34, pass 34, fail 0

$ node scripts/test-source.mjs <four suites>
# tests 34, pass 34, fail 0
```

### Post-fix suite inventory

All tracked `src/**/*.test.ts` suites are selected; the explicit exclusion list is empty. The canonical gate now runs 25 source suites plus the discovery guard.

---

## Phase 2 — Recovery and claim exclusivity (Task 0330)

_To be completed by Task 0330._

---

## Phase 3 — Workspace lifecycle handoff (Task 0331)

_To be completed by Task 0331._

---

## Phase 4 — Corrected Tasks 0326-0328 (Task 0332)

_To be completed by Task 0332._

---

## Phase 5 — Independent review

_To be completed after implementation._

---

## Phase 6 — Downstream compatibility

_To be completed after implementation._

---

## Phase 7 — Final verification

_To be completed after implementation._
