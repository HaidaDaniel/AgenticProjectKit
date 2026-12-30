# Repeated Git work in verification and status reads (v0.6.13)

Task 0470 measures duplicate Git children on the plan, verify, resume and
status paths and shares only immutable lookups inside one invocation.

## Baseline and candidate

The local paired probe used `node scripts/benchmarks/verification-workflow.mjs --probe`
on Linux with Node 26.15.0 and Git 2.43.0. It compared the integrated
pre-0470 tip `37aedb9d778c745a6be4370b5c2493e9e04b182b` with candidate
`a164024ebf59910eba4f6bf9fe7a9a67882be1e4` using the same baseline reference,
two batch scenarios (one stale, one held) and the observer's direct Git child
counts. All workflow assertions passed in both arms: claim, plan, stale
refusal, verify, resume plan, zero-launch resume, gate, done and integration
matched.

| Scenario | Arm | Git children | resolve | tree | other | Git ms | Wall ms |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| stale | baseline `37aedb9` | 1174 | 303 | 114 | 757 | 2237 | 5086 |
| stale | candidate `a164024` | 953 | 289 | 43 | 621 | 1802 | 4701 |
| held | baseline `37aedb9` | 376 | 177 | 0 | 199 | 723 | 2478 |
| held | candidate `a164024` | 380 | 171 | 0 | 209 | 715 | 2530 |

The stale workflow reduced direct Git children by 221 (18.8%), tree queries
by 71 (62.3%) and other Git children by 136 (18.0%). Wall time fell 7.6% in
that observation. The held scenario stayed effectively unchanged within noise
(+4 Git children, +1.1% wall). These are two local observations, not a
distribution or a production speedup claim.

## What is shared

`observedExecFile` keeps a bounded (512-entry) invocation-local map only while
`runWithPerfInvocation` establishes a scope. It reuses successful output only
for exact full-object Git lookups (`show <full-sha>:path`, `cat-file`,
`ls-tree`, `merge-base --is-ancestor`, and SHA-only `rev-list`) keyed by
executable, resolved cwd, exact arguments, relevant Git/locale/PATH
environment, encoding, maxBuffer and timeout. Failed lookups, mutable
observations (`rev-parse HEAD`, status, diffs, config, worktrees) and calls
outside the invocation scope are never cached; the map is discarded when the
scope ends. No persistent cache is created.

`verifyAdmittedTask` performs its before-command and after-command read phases
inside diagnostic snapshots and passes the snapshot through scope, subject and
attribution reads. Status and provenance share memoized workspace-status and
worktree-inventory reads, and provenance memoizes its Git line lookups.
Mutable admission observations, candidate revalidation, and verification
evidence freshness rules are unchanged. A valid resume still reuses current
check evidence without launching a proven command; changing the candidate
produces a new plan and cannot inherit the earlier pass.

## Limits

The probe exercises synthetic local repositories and the same command
workload in both arms. It does not measure hosted CI, network filesystems,
real consumer repositories, concurrent activity, or model time. Shared
lookups remain bounded to one invocation and one repository/object/options
key; a stale invocation cannot leak results into a later process.
