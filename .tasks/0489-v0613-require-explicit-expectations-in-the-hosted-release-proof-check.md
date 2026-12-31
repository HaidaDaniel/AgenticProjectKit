# Task 0489 - v0.6.13 Require explicit expectations in the hosted release proof check

State: done
Owner: opencode-v0613-impl
Mode: maintenance
Lane: maintenance
Scope: release,qualification
Risk: high
Parallel: false
Depends on: none
Tags: v0613,corrective

## Goal

Refuse hosted proof when the expected SHA, branch or repository was not supplied, instead of deriving the expectation from the observed run.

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

1. Reproduce with a proof JSON that has observed headSha, repository, headRef evil and selector other but no expected values. Current output is accepted=true, hostedProof=true and exit 0.
2. Remove the fallbacks from expected SHA and repository to observed values. Add reasons for a missing expected SHA, branch and repository.
3. Compare the expected values with independently observed fields and keep the existing PR 17 cases passing.
4. Update the release example so it names the v0.6.13 candidate branch.

## Acceptance criteria

- Omitting any one of expected SHA, branch or repository rejects the proof with a specific reason.
- A selector or head ref for another branch is always rejected. The valid same-payload retry still passes.

## Verification

- `{"id":"regression-1","type":"automated","required":true,"environment":"local","profile":"report","command":"mkdir -p tmp/apk && t=tmp/apk/0489-1.tap && node --test --test-reporter=tap --test-name-pattern='^0613-0489' scripts/check-release-head.test.mjs >\"$t\" && grep -Eq '^ok [0-9]+ - 0613-0489[^#]*$' \"$t\"","evidenceRef":"docs/progress.md"}`
- `{"id":"selector","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node --test scripts/check-release-head.test.mjs"}`
- `{"id":"static","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"pnpm quality:static"}`
- `{"id":"contracts","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"node dist/cli/index.js lint --json >/dev/null && node dist/cli/index.js sync && git diff --check HEAD^ HEAD"}`

## Documentation updates

- docs/releases/intermediate.md
- docs/progress.md

## Notes

- Found by the 2026-12-31 review of stage 707ffb1af67acea130b96284e420d66770a77fbc. Corrective work for v0.6.13; keep the completed cards and their evidence unchanged.
- Require review by an agent that did not implement the change. Do not register the implementer under a second identity.
