# Dots handoff · v0.6.6 · 66bbdda5

**Release hold remains in force.** The [Dots report](../review/REPORT.md) records **BLOCKED_WITH_EVIDENCE**. Dots already verified N1/C1, local CI and dist parity. This submission addresses the [remaining intake items](../review/INTAKE.md) for independent reassessment. See the [developer exchange procedure](EXCHANGE.md). No release work or change to 0361 was performed.

| Identity | Git commit |
| --- | --- |
| Frozen candidate, completion bookkeeping | [66bbdda5c8f66c8ae58cc91d6d8f6267a2b222f9](https://github.com/HaidaDaniel/AgenticProjectKit/commit/66bbdda5c8f66c8ae58cc91d6d8f6267a2b222f9) |
| 0386 implementation reviewed by APK | [7f4d9b158a6f15b738ab7784d18854f3084d268f](https://github.com/HaidaDaniel/AgenticProjectKit/commit/7f4d9b158a6f15b738ab7784d18854f3084d268f) |
| Previous Dots subject | [4220006b8f01af6e58ee9789cc44ec72243a1c4b](https://github.com/HaidaDaniel/AgenticProjectKit/commit/4220006b8f01af6e58ee9789cc44ec72243a1c4b) |

[Candidate and tree IDs](candidate.json) · [All corrective commits after 13de98a](commits.txt) · [Implementation diff](section10/replay/production.diff) · [Public manifest](SHA256SUMS)

Only the 0386 task and progress files changed after the implementation commit. The source and dist trees match. The release version in this path denotes the target. The frozen package version remains 0.6.5.

## Obtain and check the evidence

Fetch the evidence commit from this repository's `dots/audit` branch. Use the exact commit and manifest digest communicated with the handoff. From a checkout of that commit run the following commands.

```sh
cd audits/v0.6.6/66bbdda5/development
sha256sum SHA256SUMS
sha256sum -c SHA256SUMS
python3 verify.py
```

[verify.py](verify.py) checks the public files, both ZIP layers, differences from the original manifests, run bindings, four legacy lines, proposal dependencies and six amendment digests offline. The manifest excludes only itself. These exports are evidence for comparison. Never load them into APK journals.

### Public archive and redactions

**[developer-public.zip](developer-public.zip)** is a sanitized derivative with SHA-256 `1019f0cffc1945b3c75e78277cfdbfd9d22a4a3c3edb7f5c7f54bf21058bec37`.

The original private ZIP matched `8a0e078f4936feaeecce097f04b60a613f274025fb90310f9031326f4edf1e21` locally. All 90 payloads and the 218 payloads of the nested 4220006 ZIP matched their manifests. The ENOENT log disclosed the local username and checkout path. The derivative replaces ten occurrences of that path with `<repo>`, reduces the filesystem table to types and mounts, prefixes the historical README with a derivative notice and regenerates the internal manifest. **87 of 90 payloads are byte-identical**, including the entire nested ZIP. [Original manifest](provenance/original-developer.SHA256SUMS) · [Per-file old and new hashes](provenance/archive.json)

The [section 10 supplement](section10/README.md) is expanded here. Only its filesystem table was reduced and its manifest regenerated. Compare its [source manifest](provenance/original-section10.SHA256SUMS) with the [published one](section10/SHA256SUMS). The unchanged historical Dots excerpts inside that developer supplement concern 4220006. Their own nested manifest indexes the larger prior audit input. The current independent verdict belongs to Dots.

The public files permit verification of unchanged payloads against the recorded hashes. They cannot reproduce the private archive bytes, authenticate an unsigned original or prove what the ignored journals contained before intake. No full private journals, completion snapshots or raw V8 process dumps are included.

## Findings and results

**N1/C1, developer disposition — corrected in 0386.** Native Git can retire administration while leaving the original checkout pointer. Recovery now accepts a regular single-link pointer only when it exactly matches the sealed absolute path including LF and registration identity or absence is proven. Replacement and unexplained residue still block recovery. The [section 10 assessment](section10/README.md) supersedes the pending report statements in the ZIP. It records developer results, with no claim of fresh Dots approval.

* [Git 2.47.3 and 2.56.1 on ext4 and tmpfs](section10/replay/results.json) passed unchanged C1 and permanent N1 in all four cells on the frozen SHA. The forced pointer reproduced the failure on 4220006 in 4/4 cells. The unmodified failure reproduced locally only on tmpfs because ext4 also removed the pointer. The restored-permission probe reconstructs the sequence from the available TAP log.
* The frozen CLI preserved proof on EACCES and recovered after permissions were restored. Ordinary removal and sibling publication passed in 4/4 cells each. The 60 refusal checks and [77 writer controls](section10/checks/writers.jsonl) passed. See [individual logs](section10/replay/logs/), [C1 scripts](section10/replay/REPRODUCE.md) and [additional reproductions](section10/checks/REPRODUCE.md). Run fixture scripts in an isolated candidate checkout with the pinned dependencies. The earlier Git 2.43.0 and 2.53.0 controls are in the ZIP under `tests/`.
* For F01–F09, A01–A18, R1–R7 and Q1 see the [prior disposition at 4220006](https://github.com/HaidaDaniel/AgenticProjectKit/blob/4220006b8f01af6e58ee9789cc44ec72243a1c4b/docs/audits/v066-final-corrective/delta-review.md) and the identical report inside the nested ZIP. The earlier recovery conclusion is qualified by N1 above. Those earlier trials retain their original SHA.

### Canonical runs

| Subject and evidence | Observed outcome |
| --- | --- |
| 0386 on 7f4d9b1 · [verify-1797237170939-34uw4z](0386/verification-1/verify.log) · [quality](0386/verification-1/quality.log) | Stopped with SIGTERM after temporary fixtures under Git triggered a checkout root mismatch. |
| 0386 on 7f4d9b1 · [verify-1797237284271-vpzcfw](0386/verification-2/verify.log) · [quality](0386/verification-2/quality.log) | Stopped with SIGTERM after concurrent input changes caused diagnostic refusals. Neither cancelled run reached the rebuild. |
| 0386 on 7f4d9b1 · [verify-1797237416135-ii6ik4](0386/verification-3/verify.log) · [quality](0386/verification-3/quality.log) · [build](0386/verification-3/final-command.log) | Both automated checks passed with an external TMPDIR and a reported two-CPU limit. The combined terminal result remained fail pending manual qualification. [Manual receipt](0386/manual.log), [independent APK review](0386/review.log), [Live Gate](0386/live.log) and [Historical Gate](0386/historical.log) subsequently passed. [Run records](0386/runs.json) · [Completion and evidence](0386/receipts.json) |
| Frozen 66bbdda5 · [local pnpm quality:ci](section10/checks/quality-ci.log) · [verification](section10/checks/verification.json) · [rebuild](section10/checks/parity.log) | Exit 0. All 1,315 source tests and 38 documentation tests passed. Lines and statements 91.46%, functions 98.36%, branches 83.13%. All 124 tracked dist files matched Git and the clean rebuild. Hosted release qualification is pending. |

#### What the three captures establish

[Timestamped run metadata](0386/runs.json) gives UTC start and end events, durations, check commands and original journal line hashes. The three intervals on 2026-12-14 were 08:32:51–08:34:35, 08:34:44–08:36:46 and 08:36:56–09:01:00 UTC. All three retained quality logs show the same [script chain, coverage flags and 25 source test paths](0386/toolchain.json). Each APK verifier ran against 7f4d9b1. Its source and dist trees are identical to the frozen commit.

The [retained wrapper](0386/verify-wrapper.sh.txt) selects Node 22.22.1 and invokes `pnpm exec apk task verify 0386 --owner codex-0386-n1 --command-timeout-ms 5400000 --output-log "$log"`. The package pins pnpm 10.28.1. The wrapper was last modified just before run 3. It documents the final invocation and external TMPDIR setup. Its earlier versions and outer process arguments were not independently captured. The original handoff reports two CPUs for serial test files. The tracked Node command has no explicit serial flag. Actual CPU affinity, exact outer argv and per-file overlap cannot be recovered from these logs.

Both stops show SIGTERM after test failures at about 104 and 121 seconds. Exit code 1 is a compatibility value, with no observed process exit code. The sender and reason for the signal are unknown. The retained quality streams are polling copies taken every two seconds before APK reused the log path. A final fragment could be missing. All retained bytes are included after local path substitution, including the two empty final-command files. Original whitespace is preserved. The successful automated run has [coverage](0386/coverage.json) of 91.44% lines and statements, 98.36% functions and 83.04% branches. Neither stop is the separate ENOENT incident.

**Original 0385 ENOENT.** [Verifier output](0385/first-proc-verify.log) and [path-redacted quality log](0385/first-proc-quality.log) preserve the failed reused-PID case on 62a1487, including lstat of `/proc/32343`. The latter matches the [compressed prior export](evidence/first-proc-quality.log.gz) after decompression. [Raw and exported hashes](evidence/archive.json) bind that comparison. The unchanged revision passed on retry. Process exit during enumeration is plausible and recurrence remains possible. Diagnostic churn can also still cause refusals.

### Architecture

[Metrics and component membership](architecture/metrics.json) were recomputed directly from Git objects with TypeScript 6.0.3 using the [candidate measurement script](architecture/architecture-metrics.cjs). Run `node architecture/architecture-metrics.cjs "$REPO" 13de98a29b1f080f29f7db4ab7ebbb041490264f 4220006b8f01af6e58ee9789cc44ec72243a1c4b 66bbdda5c8f66c8ae58cc91d6d8f6267a2b222f9` here with REPO pointing to a clone containing those objects and locked dependencies.

| Revision | Production lines | Runtime edges including dynamic imports | Largest strongly connected component |
| --- | ---: | ---: | ---: |
| 13de98a | 48,273 | 384 | 26 |
| 4220006 | 48,934 | 391 | 29 |
| 66bbdda5 | 48,938 | 391 | 29 |

## Legacy records and 0361

The [original completion lines](evidence/original-completion-records.jsonl) matched the intake bytes and each occurred exactly once in the local primary journal. [Hashes with and without LF](evidence/legacy.json) and [task checks plus 16 referenced records](evidence/legacy-checks.json) document the comparison. All references resolved to passing evidence on their respective candidate IDs. Historical Gates [0354](0386/gates/0354.log), [0355](0386/gates/0355.log), [0356](0386/gates/0356.log) and [0362](0386/gates/0362.log) remain **blocked** because the completion-time policy snapshots are absent. Current tests cannot supply them.

[Six applied amendments](evidence/amendments.json) include exact epoch lines in [evidence](evidence/) and matching [previews](evidence/previews/). Only `7f3d7b66…` applied to 0361. The [earlier observation](evidence/0361.json) and [new read-only capture](evidence/0361-read-only.json) distinguish primary todo/unowned through 0374 from the existing managed checkout at `29b14b00fa74e2b1675bf8e4f22ddf46ea4b07ae`, doing under `codex-v066-release-preview` through 0379. Compare the [managed Markdown](evidence/0361-managed.md) and [primary Markdown](evidence/0361-primary.md) with the SHA-256 and Git blob IDs in the capture. The clean managed status, marker, shared reservation, claim and sole applied epoch were checked against the local originals without lifecycle operations. The capture retains public APK identifiers and hashes, omits machine paths and personal details, and cannot give an external reader live journal access.

The [updated 0361 proposal](0361.proposed.md) extends the [frozen draft](https://github.com/HaidaDaniel/AgenticProjectKit/blob/66bbdda5c8f66c8ae58cc91d6d8f6267a2b222f9/docs/audits/v066-final-corrective/0361.proposed.md) to 32 dependencies including direct 0386 and explicit N1/C1 acceptance. It is unapplied. Its file digest is neither an APK approval digest nor permission to start work.

## Remaining decisions

1. Obtain a new independent Dots verdict and explicit operator permission before beginning release work. Resolve the supported Linux recovery limits, including potentially indefinite fencing if guardian identity is lost, and whether the measured A18 paced workload at 0/24/100 archives suffices or a separate saturation target is required.
2. Independently confirm the four exact legacy records. Any narrow missing-snapshot exception requires explicit operator disposition, unchanged identities, no additional blocker and current regression evidence. Keep the historical results blocked.
3. Reconcile the managed lineage with its existing owner under separate authority. Require a fresh amendment preview and explicit approval of its exact digest before any epoch. Never reuse the historical approvals.
4. Require the release contract checks, hosted Quality on the exact release SHA, independent full-sprint review and separate operator release authorization. A changed SHA requires fresh qualification. Keep tag verification and post-tag consumer checks separate. No tag, production merge or downstream action is authorized by this exchange.
