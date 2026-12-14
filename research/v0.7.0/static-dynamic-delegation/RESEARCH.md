# R13 — Static/dynamic delegation and joined experiment

**Exact APK v0.6.6** `51019449393cf337a1e673926853df79176ae186`. **Joined mock E2E 5/5; real Qwen and crash-durable runner lifecycle PROTOTYPE_REQUIRED.** Default: explicit dispatch by primary for a bounded independent unit; an operator or primary can choose during work, with no automatic redistribution or owner change.

## Executed joined positive path

[Joint supervisor](joint_supervisor.py) creates a Git fixture, real APK init/register/create/claim, binds one existing parent Task to the exact snapshot and a sole allowed test path, then launches [OpenCode via scripted loopback transport](opencode_patch_transport.py) in scratch with fresh state and all tools unavailable in provider toolset. Sends only test-fixture contents plus packet. The actual OpenCode **2.5.1** native process returned a schema-light JSON test candidate, tied to task/base/attempt, while primary independently changed a note. Trusted supervisor materialized the single allowed file only inside disposable scratch, independently rejected wrong path/stale/forbidden changes and ran deterministic test in the [R15 restricted validator](../workspace-isolation/mock_worker.py). Accepted patch hash `ca874595aab0b749e375b1528b3081b77135f880a6ce639687ca201b28d88f40`; one Task/worktree; owner/card intact. The transport came from an **actual harness**, the response from Python SSE mock. OpenCode was not given a real untrusted model, hostile tool permissions or the R15 seccomp sandbox itself. Payload is an ordinary research artifact, neither official worker output nor Gate. This probe times ~2.37 s for one headless mock run; not useful model speed or token comparison.

Negative controls exercised on the same supervisor with trusted mock workers: writes beyond allowed scope fail, permitted test with failing assertion fails, changed input fails, timeout cancels. [Raw results](joint-results.jsonl). Local cancellation evidence only. Replay or run a second attempt is not implemented in this script; no claim that safety holds after arbitrarily killing the coordinator. Parent writes verified fixture file by exclusive create after deterministic accept, does not automatically commit, publish or update Task.

Reproduce from **disposable** Linux with same deps as R15: copy this directory's two Python scripts and `../workspace-isolation/mock_worker.py` into a scratch dir, then `python3 joint_supervisor.py /absolute/exact/apk/dist/cli/index.js /absolute/opencode-2.5.1-native`. R14 version hash/config; dummy mock key only. Do not attach production files, accounts or auth. Research code deliberately fixed-scope, not a reusable general launcher. Real bridge needs strict serialized schema, stream-size/time caps, actual worker process limits and signed/trusted receipt source. Audit no fixed-point inference or purchased tokens.

## Minimal next lifecycle

- Primary creates immutable packet and unique attempt within approved scope. Launch selected harness or deterministic executor in scratch; start enough before independent parent edits. Parent edit overlap with worker inputs ⇒ stale/rebase re-read and fresh acceptance. Mathematical scheduling inferred from timing alone is not evidence of useful parallelism.
- Explicit attempt chain: `planned → running → returned → validated → accepted/rejected`, cancellation `cancel-requested → confirmed-canceled/unknown`, never presume canceled because caller stopped. Only one accepted terminal result per delegation and exact base; compare-and-swap under trusted primary adoption, late duplicate stays quarantined. Non-zero/partial/timeout is never a valid artifact. Canonical Task status and existing verification untouched.
- Resume external session only if same sandbox, snapshot digest, harness/state-store identity, no overlapping active attempt and permission/cancellation state proven. R14 showed session token alone isn't identity. Else new bounded attempt. For first pilot permit one retry on proven infrastructure failure with same pinned inputs, charge both attempts, no hidden vendor switch. Escalation to primary or explicit operator/provider approval after that; worker can't spawn workers or extend packet.
- Deterministic runner executes pinned checks in containment and reports trusted exit/timestamps/hash to primary; model-free tests are not independent review. Verify on the integrated subject for canonical evidence.

| Choice | Benefit / decision |
|---|---|
| Static primary dispatch, accept or reject explicitly | Smallest useful scope, demonstrable with mock |
| Dynamic primary chooses worker mid-task | Useful when work independent and policy allowed; same protocol, add only after two real-pilot arms |
| Automatic routing/classifier/retry cascade | Can raise coordination tokens and retries; defer until R18 proves net gain |
| Durable generic runtime | Broker state potentially useful after evidence of recurring interruption; outside APK core at first |

Next R16 (onboarding); R18 must compare real arms outside this controlled fixture with caps and measured review cost.
