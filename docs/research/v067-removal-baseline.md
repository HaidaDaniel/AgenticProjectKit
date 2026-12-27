# Workspace cleanup under a pending removal

Task 0409 · R02 and R03 · 2026-12-27 · Linux development measurements

## Decision

Investigate the delay to a second cleanup separately from writer availability.
In all five release-locked trials the pending cleanup of A blocked removal of
an otherwise eligible B. In the same interval all five agent registrations
from the primary checkout succeeded. The next experiment needs to establish
whether a completed native operation can be proved after a restart.
Keep the current cleanup checks in place.

## Reproduction

Run `node scripts/benchmarks/workspace-removal.mjs --sample` from a full
checkout. The default invocation runs one independent assertion trial.
The [probe](../../scripts/benchmarks/workspace-removal.mjs) requires an
unprivileged Linux user, Git, tar, Node, Corepack with pnpm 10.28.1 cached
and a populated offline store for the release production dependencies.
The sample used Linux 6.8.0-155-generic x86_64, ext4, Node 26.15.0 and Git 2.43.0.
It extracted the CLI, package manifest and lockfile from
`51019449393cf337a1e673926853df79176ae186` (v0.6.6).
Frozen installation resolved Handlebars 4.7.9. No network, model or live
consumer is needed. Each subprocess has a 60-second timeout.
Use the standard Linux pnpm store under `$XDG_DATA_HOME/pnpm/store`
(default `~/.local/share/pnpm/store`). The probe uses a temporary home
and explicit install directories. User package settings are excluded.

Each trial creates a new repository and two managed workspaces with distinct
tasks and branches. The owning checkout cancels its synthetic task, commits
the card and fast-forwards the primary. Both cleanup previews must report an
integrated, active workspace before fault injection.

1. Make a tracked directory in A unwritable. Confirm permission denial,
   trigger a real Git removal failure and check A's preserved intent,
   receipt reference and recorded native attempt.
2. Request removal of B. Require the specific `native-interrupted` refusal.
   Register a new agent in the primary and read it back. Check that A's
   intent bytes remain identical, and B retains its HEAD, clean status
   and tracked file.
3. Restore permissions. Resume A, then retry B. Both commands must remove
   their own target, retire the intent and leave only the primary registered.

## Results with release dependencies

| CLI operation (ms) | 1 | 2 | 3 | 4 | 5 | Median | p95 |
|---|---:|---:|---:|---:|---:|---:|---:|
| A native error | 1489 | 1027 | 2364 | 2491 | 1334 | 1489 | 2491 |
| B refusal | 451 | 370 | 784 | 315 | 492 | 451 | 784 |
| Primary registration | 243 | 239 | 359 | 205 | 386 | 243 | 386 |
| A recovery | 649 | 1605 | 1379 | 1215 | 1343 | 1343 | 1605 |
| B retry | 1221 | 2585 | 2005 | 1413 | 2310 | 2005 | 2585 |

All five A failures were induced. There were five B refusals, five successful
registrations and five successful recoveries of each workspace. Times cover
individual CLI subprocesses including startup, rounded to milliseconds.
Setup, preview and extra assertions are excluded. With five observations
nearest-rank p95 is the maximum. The refusal latency gives no estimate of
the time an operator would spend waiting to retry.

## Development controls

| CLI operation (ms) | 1 | 2 | 3 | 4 | 5 | Median | p95 |
|---|---:|---:|---:|---:|---:|---:|---:|
| A native error | 806 | 700 | 937 | 1311 | 735 | 806 | 1311 |
| B refusal | 270 | 255 | 349 | 365 | 268 | 270 | 365 |
| Primary registration | 173 | 174 | 243 | 199 | 176 | 176 | 243 |
| A recovery | 624 | 536 | 1567 | 819 | 571 | 624 | 1567 |
| B retry | 841 | 773 | 1059 | 847 | 773 | 841 | 1059 |

The first five-run series used the same CLI with Handlebars 4.7.10 from the
enclosing checkout. All outcomes matched. Keep this series separate because
dependency resolution and host load can affect timings. An earlier setup
attempt to cancel from the primary after ownership transfer failed before
injection. A package-manager check also caught parent workspace discovery.
The probe now cancels in the owning workspace and installs with
`--ignore-workspace`. Neither setup attempt reached a measurement window.

The tables precede two setup fixes from review. The probe now checks each
scratch path component before creating children and isolates pnpm from
user settings. Separate local controls rejected symlinks at both levels
and completed one release-locked trial with a redirected user configuration
without writing to the configured sibling. Setup is outside the timed CLI
operations.

These synthetic, sequential trials characterize one failure class. They do
not measure field frequency, simultaneous writers, a passing task gate,
reboot recovery or improvement against a candidate. There was no holdout
or tuning against production data. For comparisons use new fixtures, the
same workload, toolchain, storage and timing boundaries, and report all
failed attempts. Keep a separate workload for validation.

## VM qualification still required

Use an isolated disposable Linux guest with a persistent test disk, no
shared checkout or credentials, and synthetic tasks only. Record kernel,
filesystem, mount options, virtual disk caching, boot identity and exact
build. Run the release control and any approved prototype on separate fresh
fixtures. Never interrupt the host.

1. Observe each boundary independently. Include the seal, preservation,
   authorization to start Git, native exit before outcome publication,
   temporary outcome write, file sync, rename, directory sync and settlement.
   Mark unavailable boundaries explicitly for the old build.
2. For each reachable boundary separate process loss, clean guest reboot
   and abrupt guest power loss. Retain the disk across each restart.
   Record confirmed injection phase and surviving evidence outside the guest.
3. Revalidate the exact workspace generation, Git registration, receipt,
   reservation and outcome before any settlement. Retry twice. A verified
   terminal outcome may justify settlement only. An unknown outcome, altered
   identity, conflicting source or corrupt receipt must keep the hold.
   Count unexpected deletion, signalling, duplicate Git removal or release
   as a failure. Keep writer, source-conflict, ownership and residue controls.
4. Measure held cases per 100 interruptions by phase, recovery latency from
   guest readiness, independent publications and successful B removals.
   Report failure counts and p50/p95 separately. Require zero unsafe actions
   before considering a change. No automatic recovery is qualified here.
