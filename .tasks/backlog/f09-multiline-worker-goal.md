# F09 — Worker package generation rejects a valid multiline task goal

Backlog-Id: efa2417a-436d-45da-8f4b-d64c37b62880
Status: idea
Priority: medium

## Motivation

A valid short Markdown task goal with a newline fails apk work --write-session with worker package.task.goal must be single-line.

## Why not now

Task-level commands allow verification and independent review. Worker package normalization is a separate issue.

## Promotion criteria

- criterion-1: Preserve the full task goal in context while satisfying the worker summary contract

## Proposed outcome

Short and long multiline task goals produce valid apk-worker-v1 packages.

## References

- 0373
- docs/audits/2026-12-12-v066-corrective-findings/f08-f09.md
