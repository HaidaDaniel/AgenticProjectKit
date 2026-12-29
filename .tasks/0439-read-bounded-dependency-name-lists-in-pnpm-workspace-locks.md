# Task 0439 - Read bounded dependency name lists in pnpm workspace locks

State: doing
Owner: apk-consolidation
Mode: maintenance
Lane: maintenance
Scope: doctor,installation,documentation
Risk: high
Parallel: false
Depends on: 0435
Tags: provenance,public-api

## Goal

Restore truthful pnpm v9 lock observations for ordinary workspace metadata without accepting a partial parse or weakening installation provenance.

## Context files

- AGENTS.md
- docs/task-system.md
- docs/decisions.md
- docs/guides/installation-identity.md
- docs/cli-commands.md
- src/core/doctor/pnpm.ts
- src/core/doctor/installation.ts
- src/core/doctor/identity.ts
- src/core/doctor/doctor.test.ts

## Files allowed to edit

- src/core/doctor/pnpm.ts
- src/core/doctor/doctor.test.ts
- docs/guides/installation-identity.md
- docs/cli-commands.md
- docs/progress.md
- docs/decisions.md
- dist/**

## Files forbidden to edit

- package.json
- pnpm-lock.yaml
- .agentic/**
- .github/**
- docs/releases/**

## Steps

1. First reproduce the published reader refusal on a sanitized v9 workspace with both metadata list forms. Isolate each list and preserve the failing observation.
2. Allow only bounded, nonempty lists of plain package names on unrelated packages.*.bundledDependencies and snapshots.*.transitivePeerDependencies. Do not accept names as lock evidence. Parse and validate the entire document.
3. Test LF, CRLF, preface, scoped names, platform arrays, multiple siblings and duplicate keys. Deny mixed lists, invalid nesting, ambiguous scalars, aliases, missing integrity, split documents, additional APK entries and metadata on the APK record itself. Preserve the existing JSON protocol and mismatch precedence.
4. Rebuild tracked dist and compare the new CLI to the unchanged release against an independently verified real workspace lock. Document limits, commit, verify, request fresh independent review and gate. Do not change the previous release or other projects.

## Acceptance criteria

- Both supported metadata lists work alone and together. Lock identity requires the exact root importer, locator, package record, resolution, SRI and matching snapshot when present. No blanket sequence or general YAML support.
- A trusted external CLI must still distinguish a different launcher even with a valid lock. The updated installed candidate may report observed only when its bytes and launcher agree. Preserve admission as unknown.
- Retain limits and rejection of duplicate, ambiguous, unsupported and incomplete evidence including all prior regression controls. Preserve every release ref. Keep private consumer data out of published fixtures and documentation.

## Verification

- `{"id":"doctor","type":"automated","required":true,"environment":"local","profile":"report","command":"node --import tsx --test src/core/doctor/doctor.test.ts","evidenceRef":"docs/progress.md"}`
- `{"id":"cli","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node --import tsx --test --test-name-pattern 'doctor|installation identity' src/cli/cli.test.ts src/cli/command.test.ts"}`
- `{"id":"static","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm quality:static"}`
- `{"id":"contracts","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node dist/cli/index.js lint --json > /dev/null && git diff --check HEAD~1 HEAD"}`
- `{"id":"workspace","type":"manual","required":true,"environment":"live","profile":"trusted","instruction":"Compare the original tagged CLI and the rebuilt reader on an independently validated pnpm v9 workspace lock. Inspect the actual resolved commit, integrity and separate launcher and admission verdicts. Keep project-specific input private.","evidenceRef":"docs/progress.md"}`
- `{"id":"build-current","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"rm -rf dist && pnpm build && dist_status=$(git status --porcelain --untracked-files=all --ignored=matching -- dist) && test -z \"$dist_status\""}`

## Documentation updates

- docs/guides/installation-identity.md
- docs/cli-commands.md
- docs/progress.md
- docs/decisions.md

## Notes

- The operator requested this separate APK repair after the standalone pilot. Do not publish a tag, repin consumers, deploy or resume other upgrades. Verify the complete candidate with profile all and a 1800000 ms command timeout.
