# v0.6.6 architecture decisions and implementation roadmap

**Decision package for operator approval · Task 0374 · Input HEAD `d27b2ba91b8802015c1b15d0b5e370ee850560eb`**

Release v0.6.6 after one bounded correctness sprint. Keep APK a local-first
CLI and preserve its source-local histories. The sprint introduces complete
archive discovery, checkout-scoped writer admission, generation-bound cleanup,
durable recovery, and the smallest command-local reuse required to qualify the
supported envelope. F01, F02, F03 and the F06 compatibility boundary are
mandatory. F08 is already fixed and returns as a qualification regression.

Retain existing journals and immutable receipts as authority. Use one
command-local validated snapshot. A persistent, rebuildable sidecar remains an
option if complete reads miss the agreed targets. SQLite, segment packing,
archive pruning, relocation tooling and broad decomposition are outside the
recommended release scope.

Three future implementation contracts, plus existing 0361 for integrated
qualification, carry the mandatory work. The proposed task identifiers in this
package are labels until the operator accepts the package and actual APK task
IDs are allocated.

| Read | Decision covered |
| --- | --- |
| [Evidence synthesis](synthesis.md) | Agreements, corrections and open hypotheses across A/B/C |
| [Architecture proposals](architecture.md) | Authority, publication, recovery, compatibility and chosen seams |
| [Finding dispositions](disposition.md) | F01–F09, D01–D20 and R1–R9 |
| [Implementation roadmap](implementation.md) | Task briefs, dependency graph and migration |
| [Measurement plan](performance-targets.md) | Matched workloads, release checks and stretch targets |
| [Release and operator decision](release-decision.md) | Approval package, deferred work and 0361 amendment |

Decision proposals are indexed in [docs/decisions.md](../../decisions.md#adr-0143---proposed-source-local-authority-with-bounded-archive-reads).
Current release authority remains the [release hold](../../releases/v0.6.6-release-hold.md).
