# Downstream validation — v0.6.2 candidate

Date: 2026-11-28. Candidate inspected read-only at `2f48487` (v0.6.1-53); later release-audit fixes are code-only and do not change the downstream observations. All candidate CLI runs used `/tmp` snapshots. No downstream repository was modified.

## Nuts Garden

| Item | Result |
| --- | --- |
| Installed APK | 0.6.0 |
| Observed | ~20 registered worktrees plus independent Git roots; todo 43, done 79, blocked 10, canceled 2 |
| 0071/0116 ambiguity | Reproduced. Canonical released both to todo; candidate `claim 0117`/`release` behave correctly. 0071 retains historical evidence; 0116 has none. |
| 0129 failed evidence/epoch | Reproduced in `nuts-garden-raw-kernel`: failed/not-run records plus two epochs; candidate gate passes on the latest epoch and ignores superseded failed evidence. Canonical reports linked records cannot become current there. |
| 0117–0128 historical | Reproduced as unstarted todo tasks with no baselines/evidence; candidate correctly refuses a zero-diff completion. |
| Stale claims | Six independent roots still hold `0071 doing`; candidate refuses a conflicting claim in a sibling root and does not auto-clear independent roots. |
| Upgrade | 0.6.0 → candidate needed for `task recover` and linked-worktree diagnostics. |
| Limitation | Only the b2b root was CLI-exercised; other roots inspected by task files only. |

## Translator Agent

| Item | Result |
| --- | --- |
| Installed APK | 0.6.1 |
| Observed | 11 worktrees; review 1 (0507), todo 19, done 114, blocked 13 |
| Cross-checkout isolation | Reproduced. Primary has no local 0507 baseline; linked `translator-agent-qa` holds a release baseline. Candidate reports `linkedClaims:1` and keeps the primary gate unclaimed; no leakage. |
| 0507 merge-base limitation | Reproduced. A merge commit in the bounded range fails closed with “cannot establish a unique bounded merge base”; old 0.6.1 produces the same diagnostic. |
| Long-lived tasks | 0527–0531 are todo despite feature/fix commits; missing evidence is consistent with checkout-local journals in removed worktrees (inferred). |
| Upgrade | 0.6.1 already isolates cross-checkout state; candidate adds diagnostics and final fixes. 0507 still requires an operator waiver or a separately scoped successor. |

## Media Core

| Item | Result |
| --- | --- |
| Installed APK | 0.6.0 |
| Observed | Single worktree `58f1031`; 79 done, 1 canceled, no active claims/reservations |
| 0080 | Candidate `task gate 0080` passes; evidence current. |
| 0079 | Candidate gate blocked because later 0080 work is outside 0079 scope and evidence is stale; old 0.6.0 output is identical. This is a done-task preview, not a live failure. |
| Upgrade | Not required for these outcomes; upgrade for newer lifecycle diagnostics. |

## Classification

- Observed/reproduced: cross-worktree diagnostics, 0129 epoch behavior, 0117–0128 refusal, 0507 merge-base failure, 0080/0079 gate behavior.
- Inferred: missing long-lived evidence in Translator is due to removed checkout-local journals.
- Not verified: authenticity of historical operator decisions; live process absence at remote claim time; native Windows execution; production fixes on real downstream checkouts.

No production repository was upgraded or modified. Recommended upgrade commands are in the v0.6.2 release note.
