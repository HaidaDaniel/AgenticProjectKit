# Migration and rollback

1. Establish fixture parity for live and historical Gate, including independent
   chains, legacy records, conflicting IDs, incomplete catalogs, and identical
   evidence bytes after cleanup. Capture exact source membership and preserve
   every pre-existing ID.
2. Introduce command-local snapshots and batched native inventory behind the
   existing APIs. Compare all verdicts in shadow mode. Revert reader selection
   if stable-generation decisions diverge.
3. Coordinate supported writers and removal, with version preflight and
   crash recovery before enabling destructive effects. Keep recovery for
   already-published intents during rollback. A removed checkout requires
   receipt-based recovery and explicit restoration, since reverting a binary
   cannot undo Git removal.
4. Build the sidecar from admitted source generations, verify the same
   accept/refuse outcomes and run deletion/corruption/rebuild tests. Publish
   it atomically. Disable and rebuild the sidecar on error. Use a complete
   authoritative scan or explicit unavailability when the scan exceeds bounds.
5. Consider physical packing only after parity and retention tests prove
   historical completions still replay. Keep old bytes and manifests during
   cutover. Pruning requires a separate decision and export/restore proof.

Legacy histories remain readable through their existing decoders and identity
rules. New readers keep their prior evidence freshness, contract snapshots
and compatibility search bounds. New protocol mutations require a version
boundary. Mixed-version operation after publishing intents needs an explicit
compatibility policy and observed behavior of the supported binaries.
