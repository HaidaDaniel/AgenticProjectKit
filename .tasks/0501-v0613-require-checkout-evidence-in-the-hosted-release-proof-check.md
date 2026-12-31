# Task 0501 - v0.6.13 Require checkout evidence in the hosted release proof check

State: done
Owner: claude-v0613-impl
Mode: maintenance
Lane: maintenance
Scope: release,qualification
Risk: high
Parallel: false
Depends on: 0489,0500
Tags: v0613,corrective

## Goal

Accept a hosted release proof only when both jobs show their run, event and actual checkout, and the clean checkout matches the expected merge payload.

## Context files

- AGENTS.md
- docs/releases/intermediate.md
- scripts/check-release-head.mjs
- scripts/check-release-head.test.mjs

## Files allowed to edit

- scripts/check-release-head.mjs
- scripts/check-release-head.test.mjs
- docs/releases/intermediate.md
- docs/progress.md

## Files forbidden to edit

- .agentic/**
- .tasks/**
- pnpm-lock.yaml
- package.json
- .github/**
- src/**
- dist/**

## Steps

1. Reproduce at b4e935a5273d7cf61168d067526623e641ab8854 with a valid proof whose jobs are all from attempt 1. Remove checkoutSha from the clean-checkout job, then instead set run.mergeSha and the clean checkout to a commit other than expected.mergeSha. Both print accepted=true and exit 0.
2. Require expected.mergeSha and an observed run.mergeSha as full commits, never substitute one for the other, and reject when they differ.
3. Require the checkout SHA of both jobs on every attempt. The headSha of a job record is not checkout evidence.
4. Require a run id and a pull_request event on both jobs. Keep the PR 17 cases and the valid retry unchanged.
5. Describe the required fields in docs/releases/intermediate.md.

## Acceptance criteria

- Omitting or changing any one of the expected merge SHA, observed merge SHA, job checkout SHA, job run id or job event rejects the proof with a specific reason.
- A valid first attempt and a valid same-payload retry pass. The tool stays read-only and dist does not change.

## Verification

- `{"id":"regression-1","type":"automated","required":true,"environment":"local","profile":"report","command":"mkdir -p tmp/apk && t=tmp/apk/0501-1.tap && node --test --test-reporter=tap --test-name-pattern='^0613-0501' scripts/check-release-head.test.mjs >\"$t\" && grep -Eq '^ok [0-9]+ - 0613-0501[^#]*$' \"$t\"","evidenceRef":"docs/progress.md"}`
- `{"id":"selector","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node --test scripts/check-release-head.test.mjs"}`
- `{"id":"static","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm quality:static"}`
- `{"id":"contracts","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node dist/cli/index.js lint --json >/dev/null && node dist/cli/index.js sync && git diff --check HEAD^ HEAD"}`

## Documentation updates

- docs/releases/intermediate.md
- docs/progress.md

## Notes

- Found by the audit of the 0492 review record. Tasks 0477 and 0489 and their evidence stay unchanged.
- Require review by an agent that did not implement the change.
