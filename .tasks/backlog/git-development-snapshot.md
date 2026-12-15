# v0.6.9 candidate — Publish an optional advisory snapshot of active development

Backlog-Id: cdeff597-7291-4df8-b6d8-351371a73037
Status: idea
Priority: medium

## Motivation

During Translator Agent M4 planning, published master d18d69db showed task 0682 while ENG-002 work on 0683 was reported locally. MediaCore main f711ce25 exposed 0097 while 0098–0102 were reported locally. A remote agent could not determine current work boundaries or verify the reported integration fix. These are historical observations, not current release claims.

## Why not now

Consider a manual snapshot after shared discovery in v0.6.9. Defer automatic refresh to v0.7.1 or later if useful. A snapshot cannot expose unpublished changes or coordinate independent writers.

## Promotion criteria

- criterion-1: Define the minimum safe exported fields, publisher authority, freshness policy and behavior for missing, old, divergent or unavailable snapshots.
- criterion-2: Simulate local-only changes and simultaneous readers across two clones. Confirm that no snapshot grants a claim, reserves IDs or proves a fix is published.
- criterion-3: Review a redacted example and decide whether a separate ref improves planning enough to justify maintenance.

## Proposed outcome

Allow the canonical checkout to publish a compact snapshot on an approved ref such as apk/status. Include repository, published baseline, generation time, active task IDs, approved owner labels, declared path boundaries, pending amendments and integration dependencies. Distinguish reported local work from reachable commits and checked evidence.

Show age, source and uncertainty when an agent reconnects. Never infer that an unlisted path or number is free. Recheck live ownership and amendments on DEV before accepting work. Exclude credentials, private journals, local paths and uncommitted content. Start with explicit publication and consider lifecycle-triggered updates later.

## References

- .tasks/backlog/git-shared-knowledge.md
- .tasks/backlog/external-agent-contributions.md
- https://github.com/HaidaDaniel/AgenticProjectKit/blob/b6649b0e8fce7c52333457c31632bb54fb278f34/research/CONSOLIDATED-IMPLEMENTATION-ROADMAP.md
- https://github.com/HaidaDaniel/translator-agent/commit/d18d69dba41072c9707c48ec02ed68a6a09e22b8
- https://github.com/HaidaDaniel/media-core/commit/f711ce258d774c66ee81189b178c53a08945b0f8
