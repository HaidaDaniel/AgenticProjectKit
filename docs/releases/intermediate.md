# Standalone qualification and intermediate Git releases

Accepted policy under ADR-0149. This is a release requirement for every stable and intermediate APK build. The harness and intermediate tooling are planned in 0400–0401. No intermediate build is qualified by this document.

## Release identity

| Git tag | Literal package version | Planned scope |
| --- | --- | --- |
| `v0.6.6a` | `0.6.6+a` | W1 review admission and W2 current handoff and JSON gate |
| `v0.6.6b` | `0.6.6+b` | W4 optional self-review and typed findings |
| `v0.6.6c` | `0.6.6+c` | W5 resource observations and failure classification |
| `v0.6.6d` | `0.6.6+d` | W6 report-only risk |

Keep the numeric stable release marker, default install instructions and roadmap starting at v0.6.7 independent. Track intermediate candidates and validated builds in the [index](index.md#intermediate-git-builds). Use explicit pairs and exact Git refs. Build metadata has equal SemVer precedence. Never use ranges, sorting, package version alone or patch/minor/major bump helpers to choose these builds. Keep published tags immutable. A replacement needs a new agreed identity and approval.

## Candidate and validation records

Track each planned build as an explicit tag/package pair in the intermediate
index table: the exact Git tag `vX.Y.Z<letter>`, literal package version
`X.Y.Z+<letter>` with a letter `a` through `d`, note
`docs/releases/vX.Y.Z<letter>.md`, and state `candidate`, `validated`, or
`failed`. The package/candidate claim in `package.json` and the index must use
the same literal version, and that intermediate version must have a matching
index row. The candidate note uses the tag label as its heading
(`# Agentic Project Kit vX.Y.Z<letter>`).

Build metadata has equal SemVer precedence. Never select, order, promote, or
validate a build by comparing build suffixes, package version alone, ranges,
or bump helpers; only explicit pairs and qualification records establish
identity. The numeric stable sentinel, stable release table and default
install guidance remain numeric. A candidate row cannot carry validation
proof and must use `—`. A validated or failed row requires the candidate commit
SHA to equal the peeled commit SHA, a distinct annotated tag object SHA, and an
existing separate post-tag proof record that names the build and is not the
release index, any release note, or another canonical summary document. Missing
or inconsistent proof rejects premature validation. An earlier numeric
candidate fails against the numeric stable sentinel, while the normal next
stable numeric candidate remains valid. Explicit premature publication,
availability, validation, stable-promotion, or latest-release claims are
rejected in each candidate or failed intermediate note until its matching row
is validated; post-validation availability statements remain allowed for a
validated row. The documentation checker uses bounded text checks for common
explicit claim forms and is not a general natural-language proof; ambiguous or
indirect prose still requires release review.

## Recovery from a failed qualification

A failed build never becomes validated and never changes the stable sentinel,
default install examples, or roadmap baseline. Freeze rollout and keep the
prior qualified build available. Preserve the published immutable tag and its
objects, record the failure evidence in the post-tag proof, and mark its index
row `failed` rather than rewriting or deleting it. Do not reuse or move that
tag and never auto-update consumers. A replacement needs a new agreed
tag/build identity with its own review and separate operator confirmation
under the publication procedure below.

## Required standalone matrix

Run against a clean installed distribution with no coordinator, client daemon, hosted project service or sibling repository. Use disposable local Git projects, including a fresh project and an adopted copy. Isolate Git discovery, caches, home and store from the host. Record commands, exits, exact revisions, toolchains and redacted evidence. Missing or skipped required results hold release.

| Exercise | Required observation |
| --- | --- |
| Install and provenance | Fresh pnpm store, frozen reinstall from the resulting lock, exact source resolution and integrity, installed manifest, all shipped dist hashes and all three CLI aliases agree. Exercise supported Node and pnpm combinations and record unsupported floors. |
| Bootstrap | Init, adoption preview with no writes, apply, generated instructions, sync twice, lint, doctor and status work. Self-adoption on a disposable APK copy leaves source, lock and distribution intact. |
| Local operation | Disable network access after installation. A human and a single registered worker can each complete a permitted task via CLI with native verification and owner gate. Use local checks. No external scheduling, subscription or optional service is required. |
| Independent review | Separate identities exercise rejection, current fix handoff, new candidate verification, fresh pass and owner completion. Reject ambiguous completed reviews without new verdicts. Preserve advisory notes. Missing proof, stale evidence and technical failure never earn a pass. |
| Contracts | Replay old and current worker packages and results in both directions. Check help, default gate text, exits 0 and 1, versioned JSON when supported, blocked roles, omission markers and documented refusals. Treat null next role as no assignment. Never infer completion from it. |
| Upgrade and recovery | Upgrade the previous stable and preceding intermediate when available. Check existing tasks, journals, identities, historical gate and completion evidence without bulk conversion. Check rollback reading on copies and document unavailable features. Keep one writer version across participating checkouts. |

Use [W2 qualification](orchestration-pin.md) and [prior publication evidence](../delivery/workflow-v0.6.6-post-release.md) as examples. A downstream integration run cannot replace this matrix. A missing external pilot is not a dependency of the installed CLI.

## Publication procedure

1. Freeze the candidate and release note. Preserve release:check, coverage, build parity, drift checks and the hosted exact-candidate job. Confirm its checked-out SHA on the designated same-repository PR. A skipped job or merge-only result is insufficient. Requalify after any candidate change.
2. Run the matrix by SHA. Record post-commit results against that SHA outside the frozen tree. Require independent expert review, native gate and integration retaining the candidate. Keep lifecycle commits separate.
3. For **each** intermediate tag request separate operator confirmation naming the tag and full candidate SHA. Stop before creation or push without it. A campaign approval, successful check, previous tag permission or push access cannot grant this authority.
4. Check refs and publish only the approved annotated tag. Verify remote tag object and peeled SHA. Repeat the matrix using the actual published ref, including cold install. Preserve the exact lock resolution, SHA-512, installed distribution identity and migration evidence in a separate post-tag record.
5. Validate the intermediate index only after successful checks. Require independent review and owner gate on that record before downstream adoption. On failure freeze rollout, preserve the tag, report evidence and keep the prior qualified build. Never auto-update consumers.
