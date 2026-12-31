# v0.6.13 independent review

Status: **passed** for stage `b4e935a5273d7cf61168d067526623e641ab8854`. No blocking finding is open, so 0493
may start.

- Reviewer: `claude-v0613-reviewer` (Claude Code, claude-opus-5-6). This agent
  wrote contracts 0487–0500 and implemented none of 0469–0498. It did implement
  0499 and 0500, so two separate reviewers cover those tasks, see below.
- Range: `58a6010` to `eae4adda76b7b1e18b0c74a8cd8183c50fa36fe5` on local `stage`.
- Method: read the production source and script changes for the listed tasks,
  checked them against the contracts, inspected gates and review records, and
  ran the counterexamples below on disposable fixtures. Test files were read
  selectively.

## Earlier review records

Final reviews for 0469–0480 came from `apk-self-review`, registered as
OpenCode with deepseek-v4.1-flash. The records opened for 0475–0480 carry
`assuranceLevel: independent` while their text says they are not independent.
They are self-reviews. Work labelled `apk-v0613` (codex/gpt-6) was continued in
OpenCode. Tasks 0485 and 0486 have no required review.

Tasks 0487–0491 were implemented by `opencode-v0613-impl` and reviewed by
`opencode-v0613-reviewer`. Both identities use the same platform and model.
That review found and closed real defects in 0488 and 0490. This document adds
a reviewer from a different model. Journals and completed cards were not changed.

## Blocking findings

| ID | Affects | Observation | Fix |
| --- | --- | --- | --- |
| F1 | 0471, 0472 | An archived done card with `Depends on: 0001 (see notes)` or `ext:9` makes `tasks --all` and `next-task` exit 1. v0.6.12 exits 0 on the same files. Contract 0471 required unchanged semantics for unannotated tasks. | 0494 |
| F2 | 0474, 0487 | With a readable APK pin and a configured task directory absent from the commit, `tasks compare` prints `complete`, `tasks=0`, no diagnostic and exits 0. A missing configuration also ends complete while the cards sit in another directory. | 0495 |
| F3 | 0475, 0488 | The recorded identity is only `agentic-project-kit@0.6.13:current-process`. A copy with a changed `dist` returns the same value, so receipts cannot separate two builds of one version. | 0496 |
| F4 | 0478, 0490 | In scenario 11 the package returns exit 0 and `local-checks-passed`, while the report says `refused-version-collision` and `refused`. The script compares two copies that it altered itself. | 0497 |
| F5 | 0478, 0490 | The scenario rollback check deletes the file it just created. No prior package reads the fixture after the target wrote to it. | 0497 |
| F6 | 0488 | `pnpm release:check` fails at `eae4add` on Node 22.24.0. Commit `8888810` added `resolved=<identity>` to shell check lines, and the test `CLI manual artifact recording keeps artifact and observer evidence references distinct` fails every time. The 0488 checks did not run the full suite. | 0496 |

Source changes for F1–F3 invalidate the measured dist hash, so 0498 repeats the
0479/0491 benchmark on the final dist.

## Full suite

`pnpm release:check` on `eae4add` with Node 22.24.0 and pnpm 12.31.0 exited 1.
F6 is the only failing test; coverage thresholds were met. Later steps of that
command did not run. The same test failed once at `707ffb1` with empty output
and then passed. That earlier failure had a different, still unknown cause.

## Smaller findings

- Receipt checks list tag refs as accepted, but the annotated tag `v0.6.12` is
  reported as missing. Included in 0496.
- Scenario 01 still passes when the ignore rules are complete, because a writer
  lock satisfies the same condition. Included in 0497.
- The benchmark used Node 26.15.0 instead of the release toolchain 22.24.0.
  Included in 0498.
- `sourceBlockers` in `inspectArchiveTasks` is never filled. This is dead code
  with no effect on results; no task was opened.

## Result per task

| Task | Result at `eae4add` | Basis |
| --- | --- | --- |
| 0469 | pass | Read scan, move, verification and rollback paths. 150 random Git fixtures with 1,179 references around 64 KiB chunk edges matched a separate byte search. Races and interrupted moves were checked by reading and existing tests only. |
| 0470 | pass | Lookup sharing is limited to one invocation and to commands addressed by full object IDs. Failures are not kept. Directory, arguments and Git environment are part of the key. |
| 0471 | changes requested | F1. A rejected outcome was recorded and completed correctly; a wrong or duplicate result was refused. |
| 0472 | changes requested | F1. Claim, prepare, work and next-task refused a qualified-only child of a rejected parent. The proof survived archiving, and an edited archived parent was refused. |
| 0473 | pass | The advisory is a warning and does not reach gate blockers. Read only; no separate fixture. |
| 0474 | changes requested | F2 |
| 0475 | changes requested | F3 and annotated tags |
| 0476 | pass | Read traversal, limits, state selection and diagnostics. No separate fixture. |
| 0477 | pass with 0489 | The original fallback to observed values is gone. |
| 0478 | changes requested | F4 and F5 |
| 0479 | pass with 0491 | Repeat after the source fixes through 0498. |
| 0480 | superseded | Candidate `360140a9465b2e504f81dff218666b647cae236c` contains the defects fixed later. 0493 replaces it. |
| 0485 | pass | The system configuration exception applies only when `GIT_CONFIG_NOSYSTEM` is set. |
| 0486 | pass | Test-only changes. The stricter doctor assertions still compare full messages. |
| 0487 | changes requested | F2. Custom, invalid and differing directories behave as documented. |
| 0488 | changes requested | F3, F6 and annotated tags. `HEAD`, branch and short commits resolve; a different identity string is refused. v0.6.12 reads the new records. |
| 0489 | pass | Each omitted expectation has its own rejection reason. |
| 0490 | changes requested | F4 and F5. The other scenarios report values taken from executed commands. The older readers accept the ordinary fixture and refuse the conditional one. |
| 0491 | pass | Counters come from the observer, and the tracked hash equals the current dist. |

## Second review: corrections 0494–0498

- Range: `fd6ab46` to `b309ba82aecb38b866204a7755615634f043b2ab` on local `stage`.
- Implementer: `opencode-v0613-impl`. This reviewer implemented none of it.
- Method: read all source and script changes and the 0497 tests, then repeated
  the first-round counterexamples and added new ones.

| Task | Finding | Result | Basis |
| --- | --- | --- | --- |
| 0494 | F1 | changes requested | The two original archived cards work. Two cases remain, see below. |
| 0495 | F2 | pass | An absent directory on either side, a missing configuration, a file and a symbolic link all give an incomplete result, a diagnostic and exit 1. |
| 0496 | F3, F6 | pass | A one-line dist change gives another identity and its receipt check is refused. The digest was reproduced separately with shell tools. Version-only evidence stays unverified. Annotated and nested tags resolve; a tag on a blob is refused. v0.6.12 reads the new records. |
| 0497 | F4, F5 | pass | The local matrix exits 0. Scenario 11 reports `local-checks-passed` separately from the refusal by the expected-hash check. v0.6.12 reads the card written by the target in 12 of 13 scenarios; scenario 13 records its refusal as a gap. Tests remove the defining condition of each scenario. |
| 0498 | benchmark | pass, repeat in 0499 | The repeat comparison matches the tracked report and dist `ecb00fe3fea87d7cc2f7e485d6e619d27451518e80214a072447de90c5ee0f1c`. The slower 420-card inventory was reproduced: median 326 ms against 287 ms for v0.6.12. |

`pnpm release:check` on `b309ba8` with Node 22.24.0 and pnpm 12.31.0 exited 0.
The tree stayed clean.

### F1 remains open

v0.6.12 runs `tasks --all` and `next-task` with exit 0 in both cases. `b309ba8`
exits 1 with `Invalid task file`.

1. A done, canceled or archived card with `Depends on: jira:ABC-12`. The parser
   treats any word after a colon as an outcome, although a terminal card has no
   requirement left to enforce. The 0494 review recorded this as advisory.
2. A todo or doing card with `0001 (see notes)`, `ext:9` or `a:b:c`. Step 2 of
   0494 requires the ordinary missing-dependency finding here.

Task 0499 covers both cases and repeats the benchmark for the changed dist.

## Third review: correction 0499 and its replacement 0500

The operator asked the reviewer above to fix the rest of F1. The same agent
session therefore registered `claude-v0613-impl` as implementer and does not
certify this change.

- Range: `5ccee8d090adc2c5c505f4795f40402c8fada0e0` to
  `18dcb83b6ce923660a2d44d447d2313c9ff4530a`.
- `claude-v0613-reviewer-0499` reviewed the code at
  `6ce37dec1d1b725b32cdde4f14f921f4e9422e4e` and passed it.
- `claude-v0613-reviewer-0500` reviewed the complete range and passed it.
- Both reviewers ran in fresh contexts without write access to the change, by
  instruction. They use the same model as the implementer, so this is weaker
  than a review by a different model.

| Task | Result | Basis |
| --- | --- | --- |
| 0499 | canceled | The operator approved a contract amendment that keeps the v0.6.12 claim behavior. The owner then edited files while the task was released, so the gate refused completion. Commit `6857c7a` wrongly says the task was completed; `53ca961` corrects it. |
| 0500 | pass | F1 is closed. Every reproduction card leaves `tasks --all` and `next-task` working with v0.6.12 contract hashes. Seven checks passed, including the full source suite and the benchmark comparison for dist `75c318a7b54262323fd0bd24d845b7daca4800211aa63242a7e92bcd4841bcfb`. |

Accepted limits, none blocking:

- A punctuated outcome typo on a hand-written non-numeric id, such as
  `T-1:qualfied.`, is read as an ordinary missing dependency. APK creates only
  numeric ids, lint reports an error and `next-task` skips the card.
- A closed card that repeats an annotated id is refused. A closed card with
  spaces around the colon before a valid outcome gets a new contract hash.
- `tasks --all` and `next-task` do not name the invalid card. `apk lint` does.
  The migration guide states this too broadly: `status` and `tasks compare`
  name it as well.

## Conclusion

Findings F1–F6 are closed by 0494–0498 and 0500. The freeze in 0493 must still
qualify the exact candidate, because `release:check` has not run on it yet.
