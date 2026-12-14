# Research decisions (not accepted ADRs)

- **R01:** propose a read-only capacity/cleanup triage projection over existing workspace inventory, cleanup assessment and scoped recovery. Preserve exact mutation admission and explicit apply. The two ceilings (32 operating, 128 recovery) are different. No automatic deletion, global prune, per-task shadow universes or increased operating limit in the first slice.
- **Order:** R04 → R06 → R05. The projection ceiling and legacy ownership ambiguity are distinct; a design for supersession cannot settle the latter by construction.
- **Publication:** append topic-level evidence inside `research/` in `dots/audit`, with planned index/roadmap updates in the same fast-forward commit; previous audit and evidence trees stay unchanged.
