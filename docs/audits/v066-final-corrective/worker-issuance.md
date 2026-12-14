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

## Exclusive activation and recovery replay

The [post-correction observations](worker-recovery.json) include SHA-256 digests of the tested JavaScript modules. The approved two-file scope change was applied at epoch `7ed664a69f1ee37261f0da3396a0dc7054103b2363c32a7bfd1606f543d2d45c`. Both preview copies had SHA-256 `b6f637df760a6f57e143a5a340f7751ec11cac0f7d156b83208acfeb2c6a74cc`. The registry retains the activation write and adds the exclusive link and private cleanup. Its scanner and assertions are unchanged. All four mutation tests passed.

The revised CLI passed the 23 Dots input cases with the same outcomes. All 385 contracts round-tripped again including the amended 0384 contract. The unchanged legacy session and pre-existing claim checks passed. The synthetic fault harness intercepted the filesystem calls of the built CLI in ten separate disposable repositories. It interrupted claim logging, candidate binding, package publication, work logging, staging open, partial staging write, file sync, link, response after link and cleanup. The first eight left zero visible markers. A same-owner retry activated one package. The last two left one complete marker. In all ten cases another explicit-role attempt detected the active run and each repository retained exactly one baseline.

Four high-risk review fixtures exercised interrupted private writes, link failure, response loss and cleanup failure with a one-run frontier allowance. Each produced one activation and one terminal result. The gate reported one frontier pass and one run charged in every case. A separate CLI regression injects a competing activation before transition and submits the result against the surviving run.

These are process-level fault injections in cooperating local repositories. They do not establish power-loss durability, integrity of manually edited files or automatic recovery of a pre-existing corrupt journal. Existing malformed activation markers are never assumed safe to overwrite.

## Independent review corrections

Review `review-1797177388429-njh3yp` requested changes on `ca0c5b9`. Its in-flight verification was cancelled. The registry may contain an agent named `none`, but this is the task format's no-owner sentinel. Both auto-claim paths now refuse this actor and check the existing material pin before reserving a released task. The resource selector distinguishes an omitted resource from an invalid empty ID. The duplicate check runs before reclaim when there is session history and after binding the candidate. Explicit release does not settle a worker run.

The [replay logs](worker-recovery.json) include the four counterexamples. Sentinel refusals and repeated empty resource IDs left zero baselines and zero activations. Changing a released contract left the original two baseline events intact for both commands. Two auto-claim retries after releasing a task with unfinished work retained one activation, two journal events and todo state. Deployment checks covered the original boundary inputs and all interruption and review-budget probes again on the corrected modules.

Review `review-1797177791157-yv02br` confirmed the first four corrections and found two 160-unit evidence boundaries on `4f0b485`. The in-flight verification was cancelled. The new replay includes positive controls at 160 and refuses the 161-unit dogfood task ID before claim and the 161-unit review model family before preparation or frontier spend. New review packages bind the family at issuance. Both review entrypoints read it from the package. Missing family stays absent, including on legacy runs. The corrected result parser also limits individual commit references to the evidence writer's 160-unit envelope.
