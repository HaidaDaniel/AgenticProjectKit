# Measurement and qualification targets

These are proposed targets. Published baselines come from earlier revisions
and provide scale, while qualification compares the exact starting code and
candidate on paired fixtures. Report the reduction only if proof coverage,
receipts, visible task selection and expected verdicts match.

| Metric | Baseline and workload | Proposed target and feasibility |
| --- | --- | --- |
| Archive availability | F01 fails at 32 receipts and discards the list at 33. C also exercised 100 receipts and 8 live worktrees plus 24 receipts. | **Release:** complete at 31/32/33 and at 100 receipts plus 8 live worktrees in a fixture with at least 100 distinct memberships, 20,000 total records and at most 128 MiB of archived encoded data. Keep per-source, active-journal and pagination limits explicit. Historical Gate must resolve old and new tasks, and refuse equivalent conflicting or missing proofs. Independent budgets and bounded streaming make this plausible. An over-budget control must refuse explicitly. |
| Larger archives | No proof-inclusive CLI measurements at 1,000 receipts. C kernel measured at most 100 sources. | **Follow-up:** qualify 1,000 memberships with bounded pages and sublinear repeated payload lookup after validated inventory. Add a larger 5,000-source stress probe to discover limits, without a release claim or implicit budget increase. Inspect physical inventory and scoped payload counts separately. |
| Git subprocesses | A reported 267 for both self commands, 449 on Nuts Garden and 258 for Translator Agent status. C's 32-task/31-worktree status used 272. | **Release:** at least 20% fewer Git starts on both paired self status/attention, with full results. That is roughly 214 calls on A's self fixture. Reusing registrations and ref/object facts should remove repeated calls. **Follow-up:** aim for 50% on paired heavy histories, about 225 vs 449 where equivalent and measurable. |
| CLI wall time | A measured self status/attention 3.17/2.97 s and Nuts Garden status/attention 7.13/7.46 s. Its 211-task worktree fixture rose from 1.04 s at zero extra worktrees to 11.55 s at 31. | **Release:** paired heavy median does not regress by >10% and p95 by >20%, allowing for rerun on host noise. Target 20–30% lower heavy median after command-local reuse. **Follow-up:** aim for ≤5 s median on the matched heavy status/attention cases, contingent on Git profiling. |
| Archive peak RSS | A/F07 reports ~749 MB at 31 receipts with an identical ~3.47 MB evidence journal in each, versus ~95 MB at zero. C's small live-worktree fixture was ~106 MiB for status at 31. | **Release:** reduce peak RSS at least 25% on the paired F07 repeated-byte workload while preserving membership and checking conflicts. A streaming and reusable parsed view plausibly avoids simultaneous copies; include unique-record controls. **Follow-up:** aim for 50% on that same repeated workload, and report unique-history RSS separately. |
| Repeated journal work | A counted 15 self-status opens of the reconciliation journal and 32 in one heavy status; it did not count JSON parses. C's small-live status recorded about 70–72 JSON parses and did not model large histories. | **Release:** at most one discovery and one normalized parse per immutable journal version per read-only command attempt. Count actual parses per store and expect at least 25% fewer repeated parses on the selected archive workload. Incremental chunks, retries and final mutation revalidation are explicit separate counters. |
| Agent startup context | A estimated ~138k tokens / 552,438 bytes for Research A's 16-file pack. Typical contracts averaged 114 lines and ~9.8 context inputs. | **Follow-up:** reduce matched large-pack bytes and same-tokenizer tokens by 25% across implement/review roles. All applicable safeguards and exact candidate provenance must remain reachable and visible. Pinned role packs make this testable; no measured comprehension gain yet. |
| Recovery discoverability | A documents five distinct recovery entrypoints. There is no paired success/time baseline. | **Release:** each new cleanup intent state emits safe reason and exact read-only next command. A fixture checks all modeled states and unknown paths. **Follow-up:** establish baseline on stale claim, orphan reservation, verification, duplicate completion and workspace intent; aim for ≥90% first-choice correct read-only inspection and 30% fewer exploratory commands in matched trials. |

## Method

1. Use immutable disposable clones/fixtures or redacted read-only downstream
   copies. Pin code SHAs, data digests, Node, Git, pnpm, OS/filesystem, host
   and command. Use equivalent task IDs, worktree registration, receipt
   membership, Git graph and input histories. Record any variance rather than
   substituting a faster, incomplete path. Include 0/8/31/32/33 extra
   worktrees and 0/31/32/33/100 receipts with duplicate-heavy and distinct
   source controls. Ensure intended complete fixtures fit the declared byte
   and per-source bounds.
2. Compare status, attention, active/historical Gate, provenance, and
   read-only workspace inspection on matched datasets. Verify output fields
   and proof decisions after removing timestamps and explicitly new
   diagnostics. Run destructive cases only on disposable clones.
3. Use at least 20 measured invocations per comparable cold and warmed case,
   paired and alternating across builds. Report p50/p95, RSS in MiB, input
   bytes, discovery attempts, subprocesses, per-store parsing and retries.
   State how process versus filesystem cache was controlled. Count Git starts
   using the same instrumentation on both builds. Publish raw series and
   report incomplete outcomes separately. Historical A/C series had only
   three full-command samples and are descriptive, not percentile evidence.
4. Compare initial build, warm lookup, invalidation, rebuild and validation
   cost for any proposed sidecar. Count proof of negative key coverage and
   revalidation, not just offset/SQL retrieval. Report power-loss and OS
   claims only for separately qualified environments.
5. Measure generated context with the same tokenizer and a checklist of
   required instructions. For recovery, record first action, command count
   and reason selection with matched tasks; keep operator permission explicit.
   A target miss changes the follow-up plan or requires an operator scope
   decision. It never changes evidence validity or turns refusal into PASS.

[Research A baseline](../v066-internal/performance.md) ·
[Research C results and raw data](../v066-lifecycle/benchmark-results.md) ·
[Research C methodology](../v066-lifecycle/benchmark-methodology.md)
