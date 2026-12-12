# Alternatives to defer

- **JSONL with exhaustive per-command scans as the long-term design** leaves
  archive fan-out and initial full parsing proportional to total history.
  Command-local snapshots still make sense as the first rollout.
- **One monolithic JSON index** serializes and parses the full mapping. Keep
  offsets as the simplest prototype, and adopt an on-disk backend only when
  growth and measured CLI cost warrant it.
- **Segment manifest as a replacement authority** adds atomic manifest
  publication, lineage mapping and rollback. Exact-byte deduplication benefits
  repeated snapshots, so segments remain an optional physical packing format.
- **SQLite as the only authoritative store** provides fast scoped reads but
  imports every history, complicates compatibility, and leaves Git deletion
  outside its transaction. SQLite remains a derived-index backend candidate.
- **Central daemon, global scheduler or cross-command verdict cache** add
  lifecycle ownership, availability or invalidation concerns. Use a short
  shared publication boundary and per-checkout admission.
