# v0.6.6 C5 worker package qualification (task 0381, audit A06)

## Defect

Since F09, `apk work` refused to issue an `apk-worker-v1` package when an acceptance criterion or verification entry was longer than 320 characters or contained a line break. The validator applied the single-line presentation envelope to authority-bearing constraints. 0379 fixed only the goal summary.
The worker therefore could not start on a valid task contract, and the only way round was to shorten or reword the contract.

## Failing signal before the fix

Build: the 0378 candidate `5031e16` (built CLI digest `f7c0a07335ca9ff19edba48cb6c6f7e98c2da6e8b5bd53aa6bbd1496060e950e`).

- In a disposable single-task repository, `apk work --write-session` refused three of five cases: an acceptance criterion longer than 320 characters ("must be at most 320 characters"), a multiline acceptance criterion ("must be single-line") and a verification command longer than 320 characters. A short criterion and a 320-character Unicode criterion issued.
- For every active and archived APK task (381 contracts), each copied alone into a disposable repository with `State: todo`, `Owner: none` and `Depends on: none` and all other sections byte for byte, `apk work --write-session` refused 38: 32 on acceptance criteria and 6 on verification entries.
- An in-memory scan of the same contracts with the package producer gave the same 38.

The root cause is proven by these failures and by the validator code: `parsePackage` validated the four constraint lists with `boundedList`, which enforces 320 characters and a single line per item.

## Change

`src/core/work/contract.ts` now validates the four constraint lists (`allowedFiles`, `forbiddenFiles`, `acceptanceCriteria`, `verification`) as authority content:

- items are carried exactly as the parsed task states them, multiline allowed, NUL included;
- non-strings, empty items and more than 1,024 items per list are refused;
- the combined length of all four lists is bounded by 100,000 UTF-16 code units (`WORKER_AUTHORITY_CHARACTERS`). This equals the task contract bound: verification refuses a material-contract snapshot longer than 100,000 characters, baselines holding one do not parse, and the four lists are part of that snapshot. Counting UTF-16 units rather than decoded UTF-8 bytes means replacement characters from invalid bytes cannot inflate the measure.

`startWork` in `src/core/work/index.ts` applies the same bound before claiming a task, so a contract over it is refused while the task is still `todo`. Contracts over the bound are accepted by the parser but cannot complete the lifecycle; for them `apk work` refuses with a named reason instead of issuing a package.

Presentation fields are unchanged: the title, goal summary, diagnostics, evidence expectations and handoff text keep the single-line 320-character envelope.
The producer still passes the parsed task values through; the derivation of the constraint lists now has one definition, shared by the producer and the pre-claim check.
No reader of the package depends on single-line constraints. The only reader is validation, the package and session files are JSON, and prompts render from the task contract.

## Results after the fix

Build: `dcbed2f` (dist digest `973691cdc264a674ba0fe1d139430c8bb225e64a22dab08c16934fb49c0b7826`, the SHA-256 of the sorted `sha256sum` list of `dist` files).
The first candidate, `c61c10b`, measured the same table. Independent review `review-1797140482864-caxbsr` requested changes to it: a new NUL refusal, a decoded-byte bound that loadable contracts could exceed after the task was claimed, and an inaccurate claim about where that bound applied. `dcbed2f` corrects all three.

| Check | Before (`5031e16`) | After (`dcbed2f`) |
| --- | --- | --- |
| Disposable reproducer, 5 cases | 3 refused | 0 refused; every issued criterion equals the parsed task |
| `apk work --write-session`, all 381 APK contracts | 38 refused | 0 refused |
| In-memory producer scan, 381 contracts | 38 refused | 0 refused |
| Largest package | 8,264 bytes (task 0075) among the 343 that issued | 8,264 bytes (task 0075) |
| Largest session directory | 20,543 bytes (task 0123) among the 343 that issued | 27,203 bytes (task 0125) |
| Package size of the 343 previously issuable contracts | baseline | identical for all 343 |

The new largest session belongs to a contract that could not issue before.

Regressions in `src/cli/cli.test.ts`:

- "C5 CLI work carries complete acceptance criteria and verification entries" issues packages through the CLI for short, long (2,000 and 1,000 characters), LF and CRLF multiline, boundary Unicode, 88,000 CJK characters (264,000 UTF-8 bytes) and NUL-containing items. It asserts that all four constraint lists equal `parseTaskMarkdown` output, that the persisted session package equals the issued package, and that the package parses again unchanged.
- "C5 CLI work carries structured verification entries and refuses an oversize contract before claiming" issues a package from JSON verification entries (a multiline command and a manual instruction) and checks that a contract over the bound is refused while the task stays `todo` with no owner.
- "C5 worker package validation keeps presentation bounds and bounds authority content" checks the exact character boundary, that NUL is accepted, the refusals for empty, non-array and 1,025-item lists, and that a multiline title, a 321-character goal and multiline evidence expectations are still refused.

With `acceptanceCriteria` reverted to the old `boundedList` validation, the first and third tests fail; without the pre-claim check, the second fails.
A contract whose acceptance criterion holds 90,000 invalid `0xFF` bytes, a reviewer counterexample, now issues a package.

## Limitations

- The disposable all-task run rewrites `State`, `Owner` and `Depends on` so that lifecycle state does not mask package issuance; it does not qualify `apk work` against the real lifecycle of archived tasks.
- Raw evidence (`c5-*` files and `BUILD-c5.txt`) is kept in the corrective handoff package outside the repository.
