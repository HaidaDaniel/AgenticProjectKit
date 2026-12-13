# Worker issuance experiments for 0384

[Raw development observations](worker-preflight.json) were collected after 0383 completion on the working implementation before atomic activation. They include a failing recovery counterexample. These observations cannot certify a final candidate.

## Input boundaries

The unmodified Dots script `worker-additional-boundaries.py` ran in disposable local Git repositories against the built CLI. All 23 cases produced a consistent task and activation count. Nineteen issued one active package. The 121-unit task identifier, 161-unit resource identifier, unsupported target and 100,001-unit material contract failed with the task still todo. The other seven previously failing dimensions issued successfully, including 1,025 items per authority list and the 321-character context path. Both 99,999 and 100,000 material units issued successfully.

The read-only inventory covered 384 tracked Markdown task contracts plus the local untracked 0285 task. It parsed each contract, selected level-three context, created and serialized a package, ran the consumer parser, compared the exact material snapshot and compared normalized checks after parsing the embedded snapshot. The 319 structured and 66 legacy contracts contained 1,819 checks. This inventory exercises pure projection and parsing. It does not claim or execute those tasks. Separate synthetic tests cover astral text, a 110,000-character Notes item, multiline checks, an optional APK operation and a required manual instruction.

## Ownership and sessions

The frozen CLI from Git object `13de98a` issued a synthetic package. The new CLI recorded a terminal result, read its historical state and issued the successor without changing the original metadata, package or activation hashes. A wrong owner and an unsupported target left an existing claim, reservation and baseline byte-identical. Three competing same-owner requests yielded one activation. The review interruption test injects a competing activation and verifies the retry names the original active run. It submits the result against that run.

## Failure injection

A disposable CLI harness interrupted the claim log, candidate binding, staging rename, work log, activation write, and response after a successful activation. Each command failed. With no activation, a same-owner explicit-role retry used the original baseline. A second retry found one active run. A lost response after activation required using that active run directly.

A seventh injection wrote only the start of the JSON object and failed. This created a visible malformed marker, zero usable sessions and one claim. Both retries failed during parsing. Treating that file as absent would conflate interrupted publication with corrupt existing authority. The proposed correction publishes complete bytes exclusively and leaves the final filename absent on an interrupted write. The [scope preview](worker-amendment-preview.txt) covers the mutation inventory and operator documentation.
