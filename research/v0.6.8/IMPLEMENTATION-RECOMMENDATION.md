# APK v0.6.8 — Измеримый выигрыш в пропускной способности

**PROPOSED** on exact published baseline `51019449393cf337a1e673926853df79176ae186`. [v0.6.7 availability research](../v0.6.7/IMPLEMENTATION-RECOMMENDATION.md) remains a separate baseline. No production changes or task promotion. This is not a performance claim about code that does not exist yet.

## Что подтверждено

- [R09](performance-scaling/RESEARCH.md): sparse baseline status **383→639ms**, **52→83 Git starts** at 1→32 registrations. Four parallel read-only status commands at 32 finished as a 911ms batch vs 630ms for one; not four active writers. Node snapshot metadata scales; known repeated costly historical proof is not yet quantified. Published actual release attempt occupied ~21 minutes before refusing publication on common config drift; exactly this class of ordering mistake is the first target.
- [R08](history-compaction/RESEARCH.md): published fixed-pad heavy fixtures show rising latency at many receipts with equal Git starts; actual bottleneck localization and parity still required. Independently verified damaged archive refusal **1/1**. Retain immutable bytes.
- [R10](verification-reuse/RESEARCH.md): `verify --resume` already has legitimate same-owner current local reuse; tests **3/3**, including changed candidate and newer fail. Never synthesize success from the earlier unpublished result or substitute a local check for exact hosted CI.
- [R11](workflow-overhead/RESEARCH.md): historical scope/release setup costs are traceable, admin-token and active-human totals aren't. Separate waiting from work and required decisions from confusing presentation. No representative end-to-end improvement has been measured yet.

## Minimum product scope and sequence

| Order / proposed implementation brief | Benefit and dependency | Accept before proceeding |
|---|---|---|
| 1. Fixture and **phase/critical-path ledger** | Low-risk measurement substrate for R09/R11; count Git/FS/parse/proof/check attempts and full claim→safe integration wall, including operator and CI wait, 1/2/4 active agents. | Review selected fields for cleanup/authority and public hygiene. Calendar gaps not counted as labor; collect same milestones for baseline/candidate. |
| 2. **Verification preflight and diagnostics of genuinely missing observations** | Highest practical benefit at low-medium cost: avoid launching expensive verification into known unstable Git setup or known unselectable exact CI. Reuse existing R10 resume and source-bound evidence, not a cache. | No tool creates approvals or relaxes publication witness; distinguish independently required checks and known/unknown cfg. |
| 3. **One bounded optimizer, only if measured** | Choose disposable immutable Git-object batching if current repeated Git starts dominate, or R08 invocation-local normalization if frequent receipt work dominates. Not both by default. | Complete-source parity on fail-closed controls; pair warmed/git cold, sparse and heavy fixtures. ≥20% p95 gain on the chosen hot path; do not infer overall throughput. |
| 4. **Paired end-to-end qualification** | Checks whether faster steps actually reduce time-to-integration rather than moving costs to review or waiting. | Proposed ≥10% median paired lead-time improvement or demonstrable material prevented reruns with documented incidence; ≤+10% idle p95; identical required proof outcomes and operator permissions. |

At least 10 paired representative engineering tasks plus a release-style simulation; log p50/p95, blocked minutes, verified completions per hour, per-run Git/FS/candidate proof counts, local/hosted check wall separately, human time/tokens with missingness recorded. For preflight, test unchanged and mutated Git config, upstream set late, skipped exact CI, pending external observations, newer failure and scoped reconciliation. Require zero stale PASS, no wrong check reuse and no lost distinct operator decisions. Additional R07 neutral host guard in earlier frozen research remains open and is not silently waived.

## Deferred and operator decisions

- No remote/cache reuse across SHA/owner/incompatible environment, authority pruning, receipt retention change, full Git DB or test skipping without declared inputs. Revisit only if actual time in the critical path and proof/toolchain invalidation can be measured.
- Agree which release and downstream traces may be sampled, exact workflow/quality margins, maximum preflight overhead (suggest p95 ≤2s on prepared checkout), and when support/latency improvement justifies adding a maintained sidecar. Decide whether spend is measured as primary tokens only or fully loaded model + review cost; record both wherever possible. No private downstream data in public evidence.
- If new overhead makes ordinary tasks slower while only helping a rare edge case, use opt-in explicitly and state the narrower benefit. If no measured throughput improvement, ship no speculative performance feature on this rationale.

**Next** R12: bounded work within existing task and worker contracts, then R15/R14 for isolation and portable adapters before dynamic routing. Question to test in v0.7.0: can Codex keep working while a constrained OpenCode/Qwen worker returns a reviewed, accepted or rejected patch, with no second formal task or live worktree per small operation? Deterministic checks remain separately recorded, and real environment/permissions boundaries must be demonstrated.
