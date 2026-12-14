# Verification ledger

Node v22.22.1, pnpm 10.28.1, Git 2.43.0. The narrow contract requires static checks, the two task test modules, independent observation of both refusals and a clean packaged build. Each verification below ran under the 0387 owner. Review used the separate registered identity codex-0387-independent.

| Subject | Evidence | Disposition |
| --- | --- | --- |
| Initial tracked changes | [Scope only](logs/scope.log) | Commands skipped by design |
| 3bf92ff | [First attempt](logs/canonical.log) | Stopped by the developer when the explicit command output file under .agentic/verify appeared in scope. Mixed subject. The temporary output was moved out of the checked files. |
| 3bf92ff | [Second attempt](logs/verify2.log) | Stopped by the developer after independent review found the shifted-anchor defect. No completion credit from either stopped attempt. |
| 3bf92ff | [Review reproducer](logs/review-before-shift.log) | Changes requested, corrected in 2562db52 |
| 2562db52 | [Focused tests](logs/focused2.log) | 7 passed |
| 2562db52 | [Independent inspection](logs/inspect-2562db52.log) | Both expected refusal paths confirmed on cb6bec25, unchanged journals |
| 2562db52 | [Reconstructed public tree](logs/public-fixtures.log) | 7 source tests and 11 independent dist checks passed in an extracted tree without private authority |
| 2562db52 | [Exact tree replay](logs/trees.log) | Frozen, contract, first candidate, correction and release integration tree IDs matched |

Commands for the local candidate included the following.

```bash
node dist/cli/index.js task verify 0387 --owner codex-0387-attribution --command-timeout-ms 1800000
node dist/cli/index.js task gate 0387
```

Automated checks run from the committed card. The APK verifier captures their exit status and elapsed time. Its CLI summary omits nested successful test output. The manual report concerns the reproducibility and integrity of the correction only. A passing 0387 verification cannot authorize release.

On `2562db52af343162e575a80293c17c8f85a5b91c`, [verify-1797252068736-ykw9xw](logs/verify3.log) returned exit 1 because the required independent manual observation was unavailable through the automated runner. The static command, both task test modules in one command, and clean build/current-dist each passed. The owner [recorded the independent comparison](logs/manual.log) separately. The [pre-review Gate](logs/after-manual.log) selected all four current checks and refused the stale first review. The [new review prompt](logs/final-review.txt) identifies the exact new subject.

The new independent review by codex-0387-independent passed on run `review-1797252085919-2atcir`, evidence `evidence-1797252817123-r2a8xk`. [Live Gate](logs/live.log) passed. APK recorded [done](logs/done.log). The lifecycle-only commit `479f4eccd51535ca1dc669b8e5bc2f9cf4173565` changed just the state line. [Historical Gate](logs/historical.log) passed for the same correction candidate and evidence set. [Selected evidence fields](evidence-selection.json) include both review outcomes and SHA-256 of each original JSON line excluding LF. These are redacted projections. The original journal is local.

After 0387 completion the corrected CLI evaluated [Live Gate 0361](logs/after-close-gate.log) from the unchanged release checkout and returned [exit 1](logs/after-close-gate.exit). The 0361 state probe matched before and after. The 0361 and 0221 cards and both relevant baseline journals matched [pre-replay hashes](logs/pre-pins.txt). The approval and workspace reservation checks still matched. No 0387 merge was made into 0361.
