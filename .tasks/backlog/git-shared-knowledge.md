# v0.6.9 candidate — Share backlog and research across Git branches and agent sessions

Backlog-Id: 88c92779-1379-4ca5-bd3b-6c7dbbfb9b4e
Status: idea
Priority: high

## Motivation

An agent can record a problem in one branch while the next agent starts in another checkout with no chat history. Existing backlog and proposal documents survive, but the new agent may never discover them. A fresh agent should find the problem, prior experiments, dissent, open questions and decisions using the repository alone.

## Why not now

Keep v0.6.7 availability and v0.6.8 throughput focused. Consider this the first collaboration slice for v0.6.9. R16 and R17 are research, not release commitments. Schedule follow-up research, a scoped implementation plan and independent review before promotion.

## Promotion criteria

- criterion-1: Compare a single apk/knowledge branch with separate apk/backlog and apk/research branches in two disposable clones. Measure discovery time, context cost, concurrent conflicts and worktree count. Check offline and stale results.
- criterion-2: Choose explicit onboarding, publication permissions and a supported Git transport. Demonstrate that a second agent with no prior chat can find the exact subject and evidence, then contribute a correction without overwriting a concurrent publication.
- criterion-3: Independently review the plan, backward compatibility, bounded reads and operator control over acceptance and promotion.

## Proposed outcome

Reuse .tasks/backlog and docs/proposals with stable opaque IDs. Let an agent start with a problem, impact and desired outcome, link several investigations and record contradictory findings. Also support research first. Preserve manual proposal decisions and backlog promotion. No numeric task allocation for knowledge capture.

Offer an opt-in Git configuration with recommended refs. Support existing dots/audit, optional agents/<id> streams for recurring authors and short research/<topic> branches for large experiments. Compare a shared publisher against scoped writers. Keep small investigations with their problem. Do not provision branches or worktrees per attempt. Keep code on the normal development branches.

On reconnect, resolve configured refs to exact commits. Search by topic, component, path or task and expose a bounded index, relevant summaries, then full evidence on demand. Include source revision, provenance, freshness and superseded decisions. Avoid automatic global scans in normal task commands. No mandatory database, provider or chat memory.

Validate permitted paths and expected tips. Preserve prior results on conflicts, fetch and re-evaluate, never force-push or merge publication branches wholesale. A branch name confers no identity or ownership. Keep the default local workflow unchanged.

## References

- https://github.com/HaidaDaniel/AgenticProjectKit/blob/b6649b0e8fce7c52333457c31632bb54fb278f34/research/CONSOLIDATED-IMPLEMENTATION-ROADMAP.md
- https://github.com/HaidaDaniel/AgenticProjectKit/blob/b6649b0e8fce7c52333457c31632bb54fb278f34/research/v0.7.0/agent-onboarding/RESEARCH.md
- https://github.com/HaidaDaniel/AgenticProjectKit/blob/b6649b0e8fce7c52333457c31632bb54fb278f34/research/v0.7.0/agent-branches/RESEARCH.md
- docs/task-system.md
- .tasks/backlog/git-development-snapshot.md
- .tasks/backlog/external-agent-contributions.md
