# Regression map

Audited candidate SHA: `4220006b8f01af6e58ee9789cc44ec72243a1c4b`.

Use the exact tagged-in-source C1 test in src/core/tasks/task.test.ts: “C1 a failed native removal fences only its checkout and resumes from proof”. Run as a non-root account on disposable fixtures; compare Git 2.47.3 and 2.56.1 on a local disk and tmpfs. The original C1 failed on all four combinations. Verify the ordinary permission-error recovery branch and retain the failed log; do not repurpose real worktrees.

[Detailed report](REPORT.md) · [Independent outputs](EVIDENCE.md).
