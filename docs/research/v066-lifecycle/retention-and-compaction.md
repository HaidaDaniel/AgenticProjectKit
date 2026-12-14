# Retention and compaction

Receipt digests identify immutable snapshot bytes. Logical source identity and
generation describe where those bytes were admitted. Two identical byte
objects can share a physical blob while retaining both memberships. Restore
and compaction use the original source descriptors to preserve independent
chains and produce the same conflict results.

Initially retain all admitted receipts and deduplicate only verified identical
bytes. A future retention proof must trace pinned completion evidence,
claim/epoch predecessors, recoveries, decisions and conflicts. Marking a
newer receipt as the latest cannot justify removing an earlier proof root.
Test partial publication and missing-object recovery before considering any
sweep. Without a reachability proof, preserve the old objects and membership.
