# v0.7.0 candidate — Accept bounded contributions from external agents without DEV access

Backlog-Id: 49038dbb-dc1d-43b5-839b-ec21977bfa40
Status: idea
Priority: high

## Motivation

The Translator Agent M4 contributor returned an isolated provider draft and four mock tests in a ZIP. It could not inspect local ENG-002 ownership or register work safely. Preserve the useful part of this workflow for dot, Grok, Hermes, OpenCode and other agents without sharing the primary checkout. Mock results do not establish real integration.

## Why not now

Capture the interface during v0.6.9 planning. Evaluate implementation with R12–R15 and R18 in v0.7.0. A scripted patch prototype does not establish remote acceptance, confinement or cost savings. Defer distributed ownership and fleet orchestration.

## Promotion criteria

- criterion-1: Compare a manual patch pilot with existing apk-worker-v1 and native delegation. Define what can be reused without exporting private session state.
- criterion-2: Replay an M4-like isolated module and tests against a moving parent contract. Exercise stale baseline, out-of-scope edits, conflicting ownership, duplicate submissions, cancellation and interrupted import.
- criterion-3: Require independent review of the proposed workflow and measure accepted results, rework, elapsed time, cost and quality before release planning.

## Proposed outcome

Separate researcher, contributor and maintainer capabilities. The primary keeps the canonical task, issues a bounded packet with unique contribution ID, repository, parent task, baseline SHA, contract fingerprint, permitted files, exclusions, expected checks and deliverables. An external contributor returns a patch, tests and provenance via contrib/<agent>/<id> or an offline artifact. No additional task, mutable primary lease or permanent worktree per attempt.

Provide list, inspect, preview and explicit import operations. Bind results to the packet and patch digest. Recheck current owner, amendments, paths and baseline before applying. Reject or request revision on drift, record acceptance once and preserve local work. Keep verification, independent review, gate and completion on the canonical side. Treat contributor reports as supporting material only.

Use the M4 provider as a pilot with launch and approval wiring excluded. Demonstrate continuation after handoff without the original chat. Evaluate automation separately after the manual path works.

## References

- .tasks/backlog/git-shared-knowledge.md
- .tasks/backlog/git-development-snapshot.md
- https://github.com/HaidaDaniel/AgenticProjectKit/blob/b6649b0e8fce7c52333457c31632bb54fb278f34/research/INDEX.md
- https://github.com/HaidaDaniel/AgenticProjectKit/blob/b6649b0e8fce7c52333457c31632bb54fb278f34/research/v0.7.0/static-dynamic-delegation/RESEARCH.md
- https://github.com/HaidaDaniel/AgenticProjectKit/blob/b6649b0e8fce7c52333457c31632bb54fb278f34/research/v0.7.0/experimental-qualification/RESEARCH.md
- docs/cli-commands.md
