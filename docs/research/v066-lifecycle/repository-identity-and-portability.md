# Repository identity and portability

F05 reproduces path-bound admission. Keep the recorded legacy identity
available as import provenance even if a later format uses a stable logical
ID. Use a distinct instance identity to scope local writes and prevent a fork
or duplicate restore from automatically acquiring mutation rights.

An explicit export would capture source digests and membership, exact
evidence bytes, relevant Git objects and proof references. Import would
validate containment and conflicts, record the origin and receiver binding,
then rebuild derived state. Replacement of an existing binding, interrupted
restore, duplicate logical IDs, and unrelated forks sharing Git ancestry need
fixture coverage. Until that exists, treat relocation as a declared
compatibility boundary.
