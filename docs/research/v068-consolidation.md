# Guarded verification through 0427

The [raw comparison](v068-consolidation.json) pairs the integration head
`de1c6cc` with the merge `4c856c4` on Linux, Node 26.15.0 and Git 2.43.0.
Both already batch merge reads and both use the same plan guard. This
isolates the comparison from the older [batching experiment](v068-verification-cost.md)
which measured 31.63% median savings against an unbatched reader. It
does not measure 0428, later packaging or an installed consumer.

## Outcomes

Ten synthetic pairs integrated. Two had linear histories. Eight included
a verified merged task with 1–48 guide files. Each side rejected all five
stale requests before launch. Each valid check ran once and resume launched
none. The separate eleventh pair stayed blocked twice on each side for
missing hosted proof and is excluded from timing summaries. Each matched
run had identical direct Git, ls-tree, rev-parse and other child counts.
The median was 968 direct Git children, including 90 ls-tree children.
No result survives a proof except the normal evidence records.

| Earlier local measure | Integration | Through 0427 | Result against original target |
| --- | ---: | ---: | --- |
| Median within-pair wall saving | reference | −10.20% | missed ≥10% |
| First plan p95 on eight merges | 750 ms | 1,027 ms | missed ≥20% decrease |
| Idle status p95 on ten cases | 679 ms | 762 ms | missed ≤10% increase |

Seven of ten took longer. The median paired increase was 950 ms. Compute
savings within each pair as 100 × (before − after) / before and take the
ordinary median. Nearest-rank p95 here is the maximum. The original
targets are local observations, outside the release criteria. Both arms
already contain the optimization. Retain it and flag the observed slowdown
for a controlled repeat before making performance claims. The alternating
batch order reduces some order effects, but short commands, concurrency,
observer overhead and unrelated host activity can dominate this sample.
Counts demonstrate retained batching. They cannot determine the cause of
a timing change or predict a production distribution.

## Repeat from a trusted APK checkout

Install frozen dependencies first. Both revisions have identical benchmark,
observer and lockfile bytes. Use a scratch copy two directory levels deep
so that relative repository discovery remains unchanged. Replace only the
comparison reference. The driver executes committed JavaScript and creates
disposable local fixtures. The original saved observations remain in Git.

```sh
mkdir -p tmp/apk
sed 's/5a5f50b46e94db6aa5f38dbb05233699d187fe14/de1c6cc239af8adb6b4e5e0f527ab945325b5954/' scripts/benchmarks/verification-workflow.mjs >tmp/apk/paired.mjs
cp scripts/benchmarks/verification-observer.mjs tmp/apk/
node tmp/apk/paired.mjs --compare 4c856c40ce81ef669d5da6fd5cf821997b959174 >tmp/apk/pairs.json
node --test --test-name-pattern 'recorded consolidation' scripts/benchmarks/verification-workflow.test.mjs
```

The test recomputes the committed figures, checks both SHAs, task order,
widths, batches of 1, 1, 2, 2, 4 and the held pair, launches, outcomes and
Git counts. Live timing is never a correctness threshold.
