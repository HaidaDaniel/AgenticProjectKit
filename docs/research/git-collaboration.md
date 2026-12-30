# Manual Git sharing study

On 2026-12-30 two synthetic working repositories exchanged commits through
a local bare repository with Git 2.43.0. The fixture used two APK cards,
generated with the v0.6.10 candidate CLI before implementing discovery.
Each layout used two working checkouts and 607 bytes of Markdown, roughly
152 tokens at four bytes per token. These small, warm-cache timings
illustrate the tradeoff. They cannot establish performance at scale.

| Layout | Git calls per discovery | Median of nine runs | Concurrent edits to different collections rejected | Same-ref stale updates rejected |
| --- | --- | --- | --- | --- |
| One knowledge ref | 4 | 17.59 ms | 1 of 1 | 1 of 1 |
| Separate backlog and research refs | 6 | 23.67 ms | 0 of 1 | 1 of 1 |

To repeat the design comparison, initialize two disposable projects and
a bare file remote under scratch. Generate one backlog card for image
latency and a proposal referencing its ID with a cold sample of 17 ms.
Publish the pair on one ref, then repeat in fresh projects on two refs.
Fetch once from the second checkout. Disable Git transports and lazy
fetch. Starting only with the topic and approved refs, resolve each tip,
enumerate both directories using `ls-tree`, read the blobs, extract the
backlog ID and locate its evidence. Count Git calls and total content
bytes. Measure nine complete searches. The experiment measures low-level
Git discovery. The product reader performs additional checks.

Change the proposed outcome at the publisher without refreshing the
second checkout. Its offline result still showed the old view. Correct
the sample to 19 ms at the second checkout and publish normally. For
the shared ref, preserve the rejected correction, fetch, check the new
parent and reapply the correction on a fresh branch. In both layouts
the final view retained the new outcome and corrected sample. A stale
same-ref write failed in both. Prefer one optional ref for atomic
discovery of related records with a designated publisher. Reconsider a
split when independent publication conflicts justify the extra reads.

## Manual status experiment

In each layout a maintainer selected task ID and state from a record
that also contained private owner, draft, environment and local path
fields. A public team label and relative area were supplied separately.
Before publication both readers lacked a status ref. After publication
two simultaneous readers obtained identical committed summaries without
the private values or an unpublished task. The fixture compared a
three-day-old timestamp with a one-day limit and confirmed unrelated
history with a local orphan commit. This supports a separate, manually
curated status ref with explicit age and ancestry checks. A snapshot
cannot describe unreported local changes or assign work.

The initial known-path probe was excluded from the table because its
reader already knew both filenames. The revised offline topic-only
experiment received independent design review. No real consumer,
production branch or adapter participated. Product tests and release
qualification are separate.
