# Research D handoff

Research A isolates repeated Git discovery, parse costs and module coupling.
Research B rules out a mandatory external runtime and asks for source-local
proof plus global authority coverage. Research C reproduces concrete
availability, publication and conflict failures and compares storage kernels.

- Treat F02 and F03 as pre-release correctness work. Exercise a writer on the
  selected checkout and an overlapping conflicting writer in a third checkout.
- Resolve F01 before supporting long-lived repositories; a bounded release
  requires a documented operating envelope and an operator decision. Use
  F04/F07 evidence to size the envelope and distinguish scan cost from
  destructive-path correctness.
- Seek a release decision on F05 portability scope and F06 mixed-version
  mutation policy. Safe refusals and missing negative test coverage must remain
  visible.
- Prototype the command-local snapshot first. Introduce indexed immutable
  sources if measured CLI improvements justify another state artifact.
  Validate parity on corrupted, stale, absent and conflicting metadata.
- Choose a publication synchronization primitive only after two-process
  regression tests demonstrate bounded unrelated checkout progress, safe lock
  order, idempotent recovery and a stable cross-source generation.
- Hold physical packing, pruning, and export/restore for distinct decisions
  after proof equivalence. Use the decision matrix and staged rollback plan.

Open evidence includes exact old-version behavior on other writer paths,
power-loss durability, platform and filesystem behavior, complete Gate
latency with index validation, and packaging costs of a SQLite backend.
