# v0.6.6 C6 hosted Quality qualification (task 0382, audit A14)

## Failing signals before the change

- On a 7 GB Linux host, `pnpm test:coverage` passed every test, then aborted with exit 134 while c8 merged about 3.5 GB of V8 coverage on the default Node heap. The 0378 canonical runs needed `NODE_OPTIONS=--max-old-space-size=6144`. With that heap, the synchronous merge peaked at 5.1 GB resident on `bfb438a`'s source.
- The release-candidate job from 0380 selected the pull request by the hard-coded head ref `feat/v066-lifecycle-integrity-completion`. Evaluated against fixture events, the committed condition before the change selected a same-repository pull request from that branch even with no release variable. Every later release would have needed a workflow edit.
- Canonical `pnpm quality:ci` took 19 to 21 minutes locally with the synchronous merge and the 6 GB heap (APK verify runs `verify-1797136654820-nao8vj`, `verify-1797139101441-5xaz9n`, `verify-1797141347277-c5zaee`), and both Quality jobs had a 20-minute timeout.

## Change

- `test:coverage` passes `--merge-async` to c8. Thresholds (lines 90, functions 95, branches 78, statements 90), reporters, include and exclude sets and the `pnpm test:source` test list are unchanged.
- The release-candidate job requires `vars.APK_RELEASE_CANDIDATE_BRANCH != ''` and a pull request head ref equal to it, in addition to the unchanged `pull_request` event and same-repository conditions. The job still sets `APK_QUALITY_HEAD_SHA` to the pull request head SHA, checks it out and asserts it.
- Both Quality jobs time out after 45 minutes. Steps, pins, permissions, concurrency and the main push trigger are unchanged.

## Coverage merge measurements

All three runs used the same source (`bfb438a`), the same host and the canonical command.

| Run | Heap | Exit | Peak resident size | Wall time | Lines | Functions | Branches |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Synchronous merge (previous command) | 6 GB override | 0 | 5,113,324 KB | 19:00 | 44,145 / 48,271 (91.45%) | 1,589 / 1,618 (98.20%) | 13,981 / 16,889 (82.78%) |
| `--merge-async`, run 1 | default | 0 | 506,856 KB | 18:59 | 44,143 / 48,271 (91.44%) | 1,589 / 1,618 (98.20%) | 14,010 / 16,923 (82.78%) |
| `--merge-async`, run 2 | default | 0 | not measured | about 19 min | 44,145 / 48,271 (91.45%) | 1,589 / 1,618 (98.20%) | 14,019 / 16,927 (82.82%) |

All 105 files appear in all three summaries.
Line, statement and function totals are identical, and covered lines differ by at most 2, which the two async runs also differ by.
Branch totals are not identical: the two async runs differ by 4 branches (16 file/metric entries), and the synchronous merge reports about 35 fewer branch ranges than either. That gap exceeds the observed run-to-run variance, so the incremental merge accounts V8 block ranges slightly differently from the synchronous merge: about 0.2% more branch ranges, with the branch percentage unchanged within variance (82.78% against 82.78% and 82.82%).
Thresholds pass with the same margin either way. The difference is recorded as a residual; it does not weaken any threshold.

## Job selection

`c6_job_selection.py` reads the committed release-candidate `if:` expression and evaluates it against fixture events. It implements only the expression subset the condition uses (context paths, string literals, `==`, `!=`, `&&`), with GitHub's case-insensitive string comparison and an empty string for a missing property such as an unset variable. It models the condition; it is not a hosted run.

| Fixture | Before | After |
| --- | --- | --- |
| Same-repository PR, head ref equals the variable | selected | selected |
| Same-repository PR from the former branch, variable unset | selected | not selected |
| Same-repository PR from the former branch, variable empty | selected | not selected |
| Same-repository PR with empty head ref, variable empty | not selected | not selected |
| Same-repository PR, other head ref | not selected | not selected |
| Fork PR with the same head ref | not selected | not selected |
| Push to `main` | not selected | not selected |

The ordinary `quality` job is unaffected: it still runs for every pull request and every push to `main` and checks `GITHUB_SHA`.

## Operator inputs and limitations

- The hosted run on the integrated candidate belongs to 0361. It needs the operator to set the repository variable `APK_RELEASE_CANDIDATE_BRANCH` to the candidate branch and to open the candidate pull request; clearing the variable afterwards disables the job.
- The first canonical run of the changed command inside `apk task verify`, on the default heap, passed in 25.9 minutes (`verify-1797146385673-5beb71`), slower than the direct 19-minute runs above; the cause was not isolated. The 45-minute timeout leaves a margin of about 1.7 times that run.
- Hosted runner duration and memory are not measured here.
- Raw logs, the three coverage summaries and the reproducer live in the corrective handoff package outside the repository.
