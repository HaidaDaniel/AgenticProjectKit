# Regression map

Audited candidate SHA: `66bbdda5c8f66c8ae58cc91d6d8f6267a2b222f9`.

Use the original C1 test and “N1 recovery accepts only the sealed .git pointer after native registration removal” in src/core/tasks/task.test.ts. Use non-root disposable fixtures on Git 2.47.3 and 2.56.1, on disk and tmpfs. Compare original-pointer retry against negative controls: foreign/altered pointer, symbolic link, retained user bytes and unavailable/conflicting authority. Original C1 and N1 passed 4/4 on this matrix; a deliberate relative-pointer configuration is outside the qualified envelope. See guards logs for focused F02/F03/F08 tests.

[Detailed report](REPORT.md) · [Independent outputs](EVIDENCE.md).
