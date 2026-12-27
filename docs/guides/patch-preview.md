# Review one proposed test change locally

This v0.7.0 branch includes a manual experiment for an existing APK task.
The owner picks one test, keeps a copy of the issued packet and inspects a
possible replacement. The script prints the change. Only the owner can
decide whether to edit the checkout and proceed with normal verification.

## Try the example

From this branch with dependencies installed, run the isolated test case.

```sh
node --test scripts/patch-preview.test.mjs
```

It builds a temporary Git project under `tmp/apk/`, claims a real fixture
task and uses a literal response. It checks the review output, unchanged
journals and files, invalid inputs and stale replies. No model is needed.

## Inspect a proposal

Run the script from the root of a trusted Git project. Use its absolute
path if the project is separate from this branch. The script reads this
branch's built APK modules. The npm package does not include the pilot.
Use an active `doing` task with a current Git claim and a registered owner.
Choose a small non-sensitive test that already matches HEAD and the index.

The example uses task `0042`, owner `agent-a` and file `src/unit.test.ts`.
Substitute the actual values. Keep the original packet and attempt ID
under the owner's control. Anyone with the packet can read the entire test.

```sh
tool="$PWD/scripts/patch-preview.mjs"
mkdir -p tmp/apk
node "$tool" packet 0042 agent-a src/unit.test.ts >tmp/apk/packet.json
attempt=$(node -p 'require("./tmp/apk/packet.json").attemptId')
```

A response is a compact UTF-8 JSON object produced by `JSON.stringify`
with exactly two string fields, `attemptId` and `replacement`. The replacement
is the full new file. This local example appends a comment to the proposal.

```sh
node -e '
  const packet = require("./tmp/apk/packet.json")
  console.log(JSON.stringify({
    attemptId: packet.attemptId,
    replacement: packet.source + "\n// Example for review\n"
  }))
' >tmp/apk/proposal.json
node "$tool" inspect 0042 agent-a src/unit.test.ts "$attempt" <tmp/apk/proposal.json
```

Always supply the original local attempt ID to `inspect`. Taking it from
the response would discard the independent comparison. An exit code of
zero with `review-required` means the input is ready to read. The report
shows a one-based starting line and the exact removed and inserted text,
including newlines. Edits spanning several regions appear as one range.
The SHA-256 covers the entire proposed UTF-8 file. A refusal exits with
code 1. Start over with a new packet after any change or timeout.

## Limits and authority

- Only non-executable, single-link regular files matching `*.test.ts`,
  `*.test.js` or `*.test.mjs` below `src/`, `test/` or `tests/` are eligible.
  Directory names use ASCII letters, digits, underscores and hyphens.
  File names can also contain dots. The current task must allow the path.
- Source and replacement are each limited to 16 KiB. The response including
  JSON escapes is limited to 40 KiB. Empty text, control sequences and
  unchanged proposals are rejected. Supply a complete file on stdin.
- Each attempt lasts 15 minutes on the local clock. Its identifier binds
  the owner, checkout, claim, contract, candidate, HEAD, path and source.
  It correlates two observations. It provides no authentication, exclusive
  lease or persistent replay tracking. Repeated inspection is read-only.
- The script runs in a trusted checkout with local Git and APK. It offers
  no sandbox or protection against hostile concurrent filesystem changes.
  It never launches a worker, contacts a model, applies a proposal, executes
  proposed code or writes APK evidence. No production model or savings
  claims follow from these fixture tests.
- Treat every replacement as untrusted. Review the entire change before
  any edit or execution. Reject it by discarding it, or manually make the
  reviewed change, compare the resulting diff, commit and follow ordinary
  APK verification, review and gate requirements. A preview grants no
  authority to approve work or close a task.
