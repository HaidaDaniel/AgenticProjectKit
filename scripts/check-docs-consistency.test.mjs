import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import test from "node:test";
import { promisify } from "node:util";
import { checkDocumentationConsistency } from "./check-docs-consistency.mjs";
import reporter from "./test-reporter.mjs";

test("fresh source runner refuses missing or escaping test paths", async () => {
  const exec = promisify(execFile);
  for (const args of [[], ["src/../outside.test.ts"], ["dist/cli/cli.test.js"]]) {
    await assert.rejects(
      exec(process.execPath, ["scripts/test-source.mjs", ...args]),
      (error) => error.code === 1 && /Specify repository src/.test(error.stderr),
    );
  }
});

test("quality and release composition execute each full source suite once", async () => {
  const { scripts } = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8"));
  function calls(script, target, ancestors = []) {
    assert.ok(!ancestors.includes(script), `recursive quality script ${script}`);
    if (script === target) return 1;
    return [...(scripts[script] ?? "").matchAll(/\bpnpm(?: run)? ([\w:-]+)/g)]
      .reduce((sum, match) => sum + calls(match[1], target, [...ancestors, script]), 0);
  }
  for (const script of ["quality", "quality:ci", "release:check"]) {
    assert.equal(calls(script, "test:source"), 1, script);
    assert.equal(calls(script, "test:docs"), 1, script);
  }
  assert.equal(calls("release:check", "build"), 1);
  assert.equal(calls("quality:ci", "test:coverage"), 1);
  const workflow = await readFile(new URL("../.github/workflows/quality.yml", import.meta.url), "utf8");
  assert.equal([...workflow.matchAll(/^\s+run: pnpm (quality|test:coverage|release:check|build)\s*$/gm)].length, 1);
  assert.match(workflow, /run: pnpm release:check/);
});

test("hosted parity rejects failed Git status even with empty stdout", async () => {
  const workflow = await readFile(new URL("../.github/workflows/quality.yml", import.meta.url), "utf8");
  const root = await mkdtemp(join(tmpdir(), "apk-parity-"));
  const exec = promisify(execFile);
  try {
    await exec("git", ["init", "-q"], { cwd: root });
    for (const [step, checks] of [
      ["Verify committed dist is current", ["--porcelain"]],
      ["Reject tracked drift from checks", ["--short", "--porcelain"]],
    ]) {
      const script = workflow.split(`- name: ${step}\n`)[1].split("run: |\n")[1].split("\n\n")[0];
      // Execute the actual step with Git failing at one status call at a time.
      const run = (failAt) => exec("bash", ["-eo", "pipefail", "-c", `
        git() {
          if [[ "$1" == status && "$2" == "$FAIL_AT" ]]; then
            echo "injected status failure" >&2
            return 73
          fi
          command git "$@"
        }
        ${script}
      `], { cwd: root, env: { ...process.env, FAIL_AT: failAt } });
      await run("");
      for (const check of checks) {
        await assert.rejects(run(check), (error) => error.code !== 0 && /injected status failure/.test(error.stderr));
      }
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("pre-push propagates Git status errors and detects drift after checks", async () => {
  const hook = await readFile(new URL("../.husky/pre-push", import.meta.url), "utf8");
  const root = await mkdtemp(join(tmpdir(), "apk-hook-"));
  const exec = promisify(execFile);
  try {
    await exec("git", ["init", "-q"], { cwd: root });
    const run = (mode) => exec("sh", ["-c", `
      git() {
        case "$MODE:$*" in
          initial:"status --porcelain --untracked-files=all"|dist:"status --porcelain --untracked-files=all --ignored=matching -- dist"|short:"status --short --untracked-files=all")
            echo "injected status failure" >&2
            return 73 ;;
        esac
        command git "$@"
      }
      pnpm() { if [ "$MODE" = drift ]; then touch changed; fi; }
      ${hook}
    `], { cwd: root, env: { ...process.env, MODE: mode } });
    await run("clean");
    for (const mode of ["initial", "dist", "short"]) {
      await assert.rejects(run(mode), (error) => error.code !== 0 && /injected status failure/.test(error.stderr));
    }
    await assert.rejects(run("drift"), (error) => /working-tree drift/.test(error.stdout));
    await mkdir(join(root, "dist"));
    await writeFile(join(root, "dist", "extra.js"), "");
    await assert.rejects(run("dirty"), (error) => /dist\/extra\.js/.test(error.stdout));
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("source suite selects both CLI layers once and preserves process-boundary scenarios", async () => {
  const { scripts } = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8"));
  for (const path of ["src/cli/command.test.ts", "src/cli/cli.test.ts"]) {
    assert.equal(scripts["test:source"].split(/\s+/).filter((entry) => entry === path).length, 1, path);
  }
  const cli = await readFile(new URL("../src/cli/cli.test.ts", import.meta.url), "utf8");
  for (const name of [
    "real CLI dispatch reaches every public command handler",
    "real CLI preserves empty help, short help, and unknown-command exit streams",
    "committed CLI help and init output match their source surfaces",
    "CLI work coordinates implementation, review, fixer, and gate roles",
    "CLI concurrent worker results append one terminal result",
    "CLI language inspect, set, and reset use developer-local storage",
  ]) {
    assert.ok(cli.includes(`test(${JSON.stringify(name)},`), name);
  }
  const commands = await readFile(new URL("../src/cli/command.test.ts", import.meta.url), "utf8");
  assert.match(commands, /await dispatchPublicCommand\(command, rest\)/);
  assert.doesNotMatch(commands, /\brunCli\(/);
});

test("planning instructions keep backlog cards separate from numeric task IDs", async () => {
  for (const file of ["docs/agent-exporters.md", "docs/task-system.md"]) {
    const content = await readFile(new URL(`../${file}`, import.meta.url), "utf8");
    assert.doesNotMatch(content, /backlog changes use fresh task IDs/i, file);
    assert.match(content, /Backlog-Id/, file);
    assert.match(content, /fresh canonical task IDs/, file);
  }
  const projectGrill = await readFile(
    new URL("../src/core/templates/skills/apk-project-grill/SKILL.md.hbs", import.meta.url),
    "utf8",
  );
  assert.match(projectGrill, /backlog card/i);
  assert.doesNotMatch(projectGrill, /backlog changes use fresh task IDs/i);
});

test("planning instructions distinguish document proposals from tasks and canonical truth", async () => {
  for (const file of ["docs/agent-exporters.md", "docs/task-system.md", "docs/proposals.md"]) {
    const content = await readFile(new URL(`../${file}`, import.meta.url), "utf8");
    assert.match(content, /document proposal/i, file);
    assert.match(content, /not a task|not an executable task|without creating/i, file);
  }
  const author = await readFile(
    new URL("../src/core/templates/skills/apk-task-author/SKILL.md.hbs", import.meta.url),
    "utf8",
  );
  assert.match(author, /apk proposal add/);
  assert.match(author, /accepted proposal is still not an implemented feature/i);
});

test("compact test reporter preserves failures, diagnostics, and captured output", async () => {
  async function* events() {
    yield { type: "test:pass", data: { name: "quiet passing test" } };
    yield { type: "test:fail", data: { name: "broken boundary", details: { error: new Error("expected refusal") } } };
    yield { type: "test:diagnostic", data: { message: "fail 1" } };
    yield { type: "test:stderr", data: { message: "child process diagnostic\n" } };
  }
  let output = "";
  for await (const chunk of reporter(events())) output += chunk;
  assert.doesNotMatch(output, /quiet passing test/);
  assert.match(output, /FAIL broken boundary/);
  assert.match(output, /expected refusal/);
  assert.match(output, /fail 1/);
  assert.match(output, /child process diagnostic/);
});

const { register } = await import("tsx/esm/api");
register();
const { renderCliReferenceSection } = await import("../src/cli/command-registry.ts");
const cliReference = renderCliReferenceSection();

function nextTaskId() {
  return String(1000 + (randomBytes(2).readUInt16BE(0) % 8999));
}

async function write(root, path, content) {
  const absolute = join(root, path);
  await mkdir(join(absolute, ".."), { recursive: true });
  await writeFile(absolute, content);
}

async function fixture(t, taskRows = [{ id: nextTaskId(), state: "done" }], {
  version = "0.4.7",
  validatedVersion = version,
  intermediateRows = [],
  extraFiles = {},
} = {}) {
  const root = await mkdtemp(join(tmpdir(), "apk-doc-check-"));
  t.after(() => rm(root, { recursive: true, force: true }));

  const install = `pnpm add -D agentic-project-kit@git+https://example.invalid/apk.git#v${validatedVersion}`;
  const roadmapRows = taskRows.map(({ id, state }) => {
    const filename = `${id}-sample.md`;
    return `| Readiness | ${id} | ${state} | [${id}](../.tasks/${filename}) |`;
  });

  await write(root, "package.json", `${JSON.stringify({
    name: "agentic-project-kit",
    version,
    repository: { type: "git", url: "git+https://example.invalid/apk.git" },
    scripts: { quality: "pnpm typecheck && pnpm lint && pnpm test && node scripts/check-docs-consistency.mjs" },
  }, null, 2)}\n`);
  await write(root, ".github/workflows/quality.yml", "jobs:\n  quality:\n    steps:\n      - name: Run fast quality\n        run: pnpm quality\n");
  await write(root, "README.md", [
    "# Agentic Project Kit",
    "",
    "Install the validated release.",
    "",
    `The current validated installable release is [v${validatedVersion}](docs/releases/v${validatedVersion}.md).`,
    "",
    "```bash",
    install,
    "```",
    "",
    "[Documentation](docs/index.md)",
    "",
    "## Install APK in another repository",
  ].join("\n"));
  await write(root, "docs/getting-started.md", [
    "# Getting Started",
    "",
    "Install the validated release.",
    "",
    "```bash",
    install,
    "```",
    "",
    "The historical v0.1.0 walkthrough remains recorded history.",
    "",
    "[Documentation](index.md)",
  ].join("\n"));
  await write(root, "CHANGELOG.md", `# Changelog\n\n[v${validatedVersion}](docs/releases/v${validatedVersion}.md) is the latest validated installable release.\n`);
  await write(root, "docs/index.md", `# Documentation\n\n[Latest Release: v${validatedVersion}](releases/v${validatedVersion}.md)\n`);
  await write(root, "docs/roadmap.md", [
    "# Roadmap",
    "",
    ` [v${validatedVersion}](releases/v${validatedVersion}.md) is the latest validated installable release.`,
    "",
    "### Task state rows",
    "",
    "| Workstream | Task | State | Contract |",
    "| --- | --- | --- | --- |",
    ...roadmapRows,
  ].join("\n"));
  await write(root, "docs/progress.md", `# Progress\n\nThe latest validated, installable release is [v${validatedVersion}](releases/v${validatedVersion}.md).\n`);
  await write(root, "docs/scope.md", `# Scope\n\nThe latest validated installable release is [v${validatedVersion}](releases/v${validatedVersion}.md).\n`);
  await write(root, "docs/product/maturity-and-compatibility.md", [
    "# Maturity",
    "",
    `The latest validated, installable release at this policy snapshot is \`v${validatedVersion}\`.`,
    "",
    `| Package release | \`v${validatedVersion}\` is the latest validated Git-tag release. |`,
    "",
    "[Install guidance](../../README.md#install-apk-in-another-repository)",
  ].join("\n"));
  await write(root, "docs/releases/index.md", [
    `<!-- APK_VALIDATED_RELEASE: v${validatedVersion} -->`,
    "",
    `The current package/candidate version is \`${version}\`.`,
    `The latest validated tagged release is [v${validatedVersion}](v${validatedVersion}.md).`,
    "",
    "## Versioned release records",
    "",
    "| Tag | Note |",
    "| --- | --- |",
    "| `v0.1.0` | [historical note](v0.1.0.md) |",
    `| \`v${validatedVersion}\` | [v${validatedVersion} release note](v${validatedVersion}.md) |`,
    "",
    "## Intermediate Git builds",
    "",
    "No validated intermediate release yet. Record candidate and validated states separately here.",
    "",
    "| Tag | Package version | State | Note | Candidate SHA | Annotated tag object | Peeled SHA | Post-tag proof |",
    "| --- | --- | --- | --- | --- | --- | --- | --- |",
    ...intermediateRows,
  ].join("\n"));
  await write(root, `docs/releases/v${validatedVersion}.md`, `# Agentic Project Kit v${validatedVersion}\n`);
  if (version !== validatedVersion) {
    const intermediate = version.match(/^(\d+\.\d+\.\d+)\+([a-d])$/);
    const noteBase = intermediate ? `v${intermediate[1]}${intermediate[2]}` : `v${version}`;
    await write(root, `docs/releases/${noteBase}.md`, `# Agentic Project Kit ${noteBase}\n\nCandidate notes before tag publication.\n`);
  }
  for (const [path, content] of Object.entries(extraFiles)) await write(root, path, content);
  await write(root, "docs/releases/v0.1.0.md", "# Obsolete release data\n\n[Unresolved historical link](missing.md#old-anchor)\n");
  await write(root, "docs/cli-commands.md", [
    "# CLI Commands",
    "",
    cliReference,
    "",
    "```sh",
    "pnpm exec apkit task create --context \"AGENTS.md,docs/task-system.md\" --allowed docs/note.md",
    "```",
  ].join("\n"));
  await write(root, "AGENTS.md", "# Agent instructions\n");
  await write(root, "docs/task-system.md", "# Task system\n");
  for (const { id, state } of taskRows) {
    await write(root, `.tasks/${id}-sample.md`, `# Task ${id} - Sample\n\nState: ${state}\nOwner: none\n`);
  }

  return { root, version, validatedVersion, install, taskRows };
}

function intermediateRow({
  numeric = "0.6.6",
  letter = "a",
  tag = `v${numeric}${letter}`,
  packageVersion = `${numeric}+${letter}`,
  state = "candidate",
  noteTarget = `v${numeric}${letter}.md`,
  candidateSha = "—",
  tagObject = "—",
  peeledSha = "—",
  proof = "—",
} = {}) {
  const code = (value) => (value === "—" || value === "" ? "—" : `\`${value}\``);
  return `| \`${tag}\` | \`${packageVersion}\` | ${state} | [note](${noteTarget}) | ${code(candidateSha)} | ${code(tagObject)} | ${code(peeledSha)} | ${proof} |`;
}

const VALIDATED_SHAS = {
  a: "a".repeat(40),
  b: "b".repeat(40),
  c: "c".repeat(40),
  d: "d".repeat(40),
};
const TAG_OBJECT_SHA = "e".repeat(40);

test("released state passes with reordered rows; historical release content is exempt", async (t) => {
  const first = { id: nextTaskId(), state: "done" };
  let secondId = nextTaskId();
  while (secondId === first.id) secondId = nextTaskId();
  const second = { id: secondId, state: "doing" };
  const repo = await fixture(t, [first, second]);
  const roadmapPath = join(repo.root, "docs/roadmap.md");
  const source = await readFile(roadmapPath, "utf8");
  const rows = source.split("\n");
  const rowIndexes = rows.flatMap((line, index) => line.startsWith("| Readiness |") ? [index] : []);
  [rows[rowIndexes[0]], rows[rowIndexes[1]]] = [rows[rowIndexes[1]], rows[rowIndexes[0]]];
  await write(repo.root, "docs/roadmap.md", rows.join("\n"));

  const issues = await checkDocumentationConsistency(repo.root, cliReference);
  assert.deepEqual(issues, []);
});

test("the release index package/candidate identity must match package metadata", async (t) => {
  const repo = await fixture(t);
  const packageData = JSON.parse(await readFile(join(repo.root, "package.json"), "utf8"));
  packageData.version = "0.5.0";
  await write(repo.root, "package.json", `${JSON.stringify(packageData, null, 2)}\n`);

  const issues = await checkDocumentationConsistency(repo.root, cliReference);
  assert.ok(issues.some((issue) => issue.startsWith("docs/releases/index.md:") && issue.includes("current package/candidate version must match package.json version v0.5.0")));
  assert.ok(issues.some((issue) => issue.includes("package candidate release note does not exist: docs/releases/v0.5.0.md")));
});

test("a pre-tag candidate may advance while stable docs stay on the last validated release", async (t) => {
  const repo = await fixture(t, undefined, { version: "0.5.0", validatedVersion: "0.4.7" });

  const issues = await checkDocumentationConsistency(repo.root, cliReference);
  assert.deepEqual(issues, []);
});

test("a missing candidate note fails with an actionable diagnostic", async (t) => {
  const repo = await fixture(t, undefined, { version: "0.5.0", validatedVersion: "0.4.7" });
  await rm(join(repo.root, "docs/releases/v0.5.0.md"));

  const issues = await checkDocumentationConsistency(repo.root, cliReference);
  assert.ok(issues.some((issue) => issue.includes("package candidate release note does not exist: docs/releases/v0.5.0.md")));
});

test("a candidate note must use the package candidate heading", async (t) => {
  const repo = await fixture(t, undefined, { version: "0.5.0", validatedVersion: "0.4.7" });
  await write(repo.root, "docs/releases/v0.5.0.md", "# Agentic Project Kit v0.4.7\n");

  const issues = await checkDocumentationConsistency(repo.root, cliReference);
  assert.ok(issues.some((issue) => issue.includes("candidate release note heading must name v0.5.0")));
});

test("the README quickstart install remains pinned to the validated release", async (t) => {
  const repo = await fixture(t, undefined, { version: "0.5.0", validatedVersion: "0.4.7" });
  await write(repo.root, "README.md", (await readFile(join(repo.root, "README.md"), "utf8")).replace(repo.install, repo.install.replace("v0.4.7", "v0.4.6")));

  const issues = await checkDocumentationConsistency(repo.root, cliReference);
  assert.ok(issues.some((issue) => issue.startsWith("README.md:") && issue.includes("quickstart install command")));
});

test("the getting-started install remains pinned to the validated release", async (t) => {
  const repo = await fixture(t, undefined, { version: "0.5.0", validatedVersion: "0.4.7" });
  const path = join(repo.root, "docs/getting-started.md");
  const source = await readFile(path, "utf8");
  await write(repo.root, "docs/getting-started.md", source.replace(repo.install, repo.install.replace("v0.4.7", "v0.4.6")));

  const issues = await checkDocumentationConsistency(repo.root, cliReference);
  assert.ok(issues.some((issue) => issue.startsWith("docs/getting-started.md:") && issue.includes("getting-started install command")));
});

test("historical getting-started walkthrough versions remain exempt", async (t) => {
  const repo = await fixture(t, undefined, { version: "0.5.0", validatedVersion: "0.4.7" });
  const path = join(repo.root, "docs/getting-started.md");
  const source = await readFile(path, "utf8");
  await write(repo.root, "docs/getting-started.md", `${source}\nThe v0.3.1 walkthrough used an older tag and hash.\n`);

  assert.deepEqual(await checkDocumentationConsistency(repo.root, cliReference), []);
});

test("a package candidate below the validated release fails", async (t) => {
  const repo = await fixture(t, undefined, { version: "0.4.7", validatedVersion: "0.5.0" });

  const issues = await checkDocumentationConsistency(repo.root, cliReference);
  assert.ok(issues.some((issue) => issue.includes("package version 0.4.7 is below the latest validated release v0.5.0")));
});

test("the validated release sentinel rejects malformed and duplicate values", async (t) => {
  const malformed = await fixture(t);
  const malformedIndex = await readFile(join(malformed.root, "docs/releases/index.md"), "utf8");
  await write(malformed.root, "docs/releases/index.md", malformedIndex.replace("<!-- APK_VALIDATED_RELEASE: v0.4.7 -->", "<!-- APK_VALIDATED_RELEASE: v00.4.7 -->"));
  let issues = await checkDocumentationConsistency(malformed.root, cliReference);
  assert.ok(issues.some((issue) => issue.includes("validated-release sentinel version must be a numeric major.minor.patch")));

  const duplicate = await fixture(t);
  const duplicateIndex = await readFile(join(duplicate.root, "docs/releases/index.md"), "utf8");
  await write(duplicate.root, "docs/releases/index.md", `${duplicateIndex}\n<!-- APK_VALIDATED_RELEASE: v0.4.7 -->\n`);
  issues = await checkDocumentationConsistency(duplicate.root, cliReference);
  assert.ok(issues.some((issue) => issue.includes("validated-release sentinel must appear exactly once; found 2")));

  const missing = await fixture(t);
  const missingIndex = await readFile(join(missing.root, "docs/releases/index.md"), "utf8");
  await write(missing.root, "docs/releases/index.md", missingIndex.replace("<!-- APK_VALIDATED_RELEASE: v0.4.7 -->\n", ""));
  issues = await checkDocumentationConsistency(missing.root, cliReference);
  assert.ok(issues.some((issue) => issue.includes("validated-release sentinel must appear exactly once; missing")));
});

test("a candidate note cannot claim its unpublished version as the latest validated tag", async (t) => {
  const repo = await fixture(t, undefined, { version: "0.5.0", validatedVersion: "0.4.7" });
  const notePath = join(repo.root, "docs/releases/v0.5.0.md");
  const note = await readFile(notePath, "utf8");
  await write(repo.root, "docs/releases/v0.5.0.md", `${note}\nThe latest validated tagged release = v0.5.0.\n`);

  const issues = await checkDocumentationConsistency(repo.root, cliReference);
  assert.ok(issues.some((issue) => issue.includes("candidate note claims latest validated tagged release v0.5.0; canonical validated release is v0.4.7")));
});

test("a candidate note cannot directly claim that its release is already published or available", async (t) => {
  for (const claim of [
    "The v0.5.0 release is available now.",
    "v0.5.0 has been published.",
    "v0.5.0 has shipped.",
    "The release v0.5.0 is now available.",
  ]) {
    const repo = await fixture(t, undefined, { version: "0.5.0", validatedVersion: "0.4.7" });
    const notePath = join(repo.root, "docs/releases/v0.5.0.md");
    const note = await readFile(notePath, "utf8");
    await write(repo.root, "docs/releases/v0.5.0.md", `${note}\n${claim}\n`);

    const issues = await checkDocumentationConsistency(repo.root, cliReference);
    assert.ok(issues.some((issue) => issue.includes("candidate note claims release v0.5.0 is already published or available; qualify the statement until validation (canonical validated release is v0.4.7)")), claim);
  }
});

test("a candidate note may describe future or not-yet-published availability", async (t) => {
  const repo = await fixture(t, undefined, { version: "0.5.0", validatedVersion: "0.4.7" });
  const notePath = join(repo.root, "docs/releases/v0.5.0.md");
  const note = await readFile(notePath, "utf8");
  await write(repo.root, "docs/releases/v0.5.0.md", `${note}\nThe v0.5.0 release will be available after publication. The v0.5.0 release is not yet published. It will ship after validation.\n`);

  const issues = await checkDocumentationConsistency(repo.root, cliReference);
  assert.deepEqual(issues, []);
});

test("candidate publication predicates preserve conditional and separate stable-release prose", async (t) => {
  for (const prose of [
    "Once v0.5.0 is published, consumers can install its tag.",
    "When the v0.5.0 release is available, use that version.",
    "If the release v0.5.0 has shipped, consumers can upgrade.",
    "After v0.5.0 has been published, use the immutable tag.",
    "The release v0.5.0 is not yet published; v0.4.7 is available now.",
  ]) {
    const repo = await fixture(t, undefined, { version: "0.5.0", validatedVersion: "0.4.7" });
    await write(repo.root, "docs/releases/v0.5.0.md", `# Agentic Project Kit v0.5.0\n\n${prose}\n`);
    assert.deepEqual(await checkDocumentationConsistency(repo.root, cliReference), [], prose);
  }
});

test("candidate version markup cannot bypass affirmative publication or validation checks", async (t) => {
  for (const version of ["`v0.5.0`", "[v0.5.0](v0.5.0.md)", "[`v0.5.0`](v0.5.0.md)", "0.5.0", "`0.5.0`", "[0.5.0](v0.5.0.md)", "[`0.5.0`](v0.5.0.md)"]) {
    for (const claim of [
      `The latest validated tagged release is ${version}.`,
      `The ${version} release is available now.`,
      `${version} has shipped.`,
    ]) {
      const repo = await fixture(t, undefined, { version: "0.5.0", validatedVersion: "0.4.7" });
      await write(repo.root, "docs/releases/v0.5.0.md", `# Agentic Project Kit v0.5.0\n\n${claim}\n`);
      const issues = await checkDocumentationConsistency(repo.root, cliReference);
      assert.ok(issues.some((issue) => issue.startsWith("docs/releases/v0.5.0.md:3:") && issue.includes("candidate note claims")), claim);
    }

    const repo = await fixture(t, undefined, { version: "0.5.0", validatedVersion: "0.4.7" });
    await write(repo.root, "docs/releases/v0.5.0.md", `# Agentic Project Kit v0.5.0\n\nOnce ${version} is published, consumers can upgrade. The latest validated tagged release is [v0.4.7](v0.4.7.md).\n`);
    assert.deepEqual(await checkDocumentationConsistency(repo.root, cliReference), [], version);
  }
});

test("a conditional publication subject may wrap across Markdown lines", async (t) => {
  for (const prose of ["Once\nv0.5.0 is published, use its tag.", "When the\n[0.5.0](v0.5.0.md) release is available, consumers can upgrade."]) {
    const repo = await fixture(t, undefined, { version: "0.5.0", validatedVersion: "0.4.7" });
    await write(repo.root, "docs/releases/v0.5.0.md", `# Agentic Project Kit v0.5.0\n\n${prose}\n`);
    assert.deepEqual(await checkDocumentationConsistency(repo.root, cliReference), [], prose);
  }
});

test("a post-publication promotion with matching package and validated versions passes", async (t) => {
  const repo = await fixture(t, undefined, { version: "0.5.0", validatedVersion: "0.5.0" });

  const issues = await checkDocumentationConsistency(repo.root, cliReference);
  assert.deepEqual(issues, []);
});

test("a missing README anchor referenced by the maturity policy is reported", async (t) => {
  const repo = await fixture(t);
  const file = join(repo.root, "docs/product/maturity-and-compatibility.md");
  const source = await readFile(file, "utf8");
  await write(repo.root, "docs/product/maturity-and-compatibility.md", source.replace("#install-apk-in-another-repository", "#using-it-in-other-repositories"));

  const issues = await checkDocumentationConsistency(repo.root, cliReference);
  assert.ok(issues.some((issue) => issue.includes("README.md: #using-it-in-other-repositories")));
});

test("missing relative targets and missing documented context paths are actionable", async (t) => {
  const repo = await fixture(t);
  await write(repo.root, "docs/index.md", `# Documentation\n\n[Missing](missing.md)\n[Latest Release: v${repo.version}](releases/v${repo.version}.md)\n`);
  const readme = await readFile(join(repo.root, "README.md"), "utf8");
  await write(repo.root, "README.md", `${readme}\n[Missing section](#missing-section)\n`);
  const cliPath = join(repo.root, "docs/cli-commands.md");
  const source = await readFile(cliPath, "utf8");
  await write(repo.root, "docs/cli-commands.md", source.replace("docs/task-system.md", "docs/missing-context.md"));

  const issues = await checkDocumentationConsistency(repo.root, cliReference);
  assert.ok(issues.some((issue) => issue.includes("relative link target does not exist: missing.md")));
  assert.ok(issues.some((issue) => issue.includes("Markdown anchor does not exist in README.md: #missing-section")));
  assert.ok(issues.some((issue) => issue.includes("documented --context path does not exist: docs/missing-context.md")));
});

test("completed task rows cannot be labeled planned or todo", async (t) => {
  const task = { id: nextTaskId(), state: "done" };
  const repo = await fixture(t, [task]);
  const file = join(repo.root, "docs/roadmap.md");
  const source = await readFile(file, "utf8");
  await write(repo.root, "docs/roadmap.md", source.replace(`| Readiness | ${task.id} | done |`, `| Readiness | ${task.id} | planned |`));

  const issues = await checkDocumentationConsistency(repo.root, cliReference);
  assert.ok(issues.some((issue) => issue.includes(`completed task ${task.id} is labeled 'planned'`)));
});

test("CLI reference drift is compared with the imported command registry output", async (t) => {
  const repo = await fixture(t);
  const file = join(repo.root, "docs/cli-commands.md");
  const source = await readFile(file, "utf8");
  await write(repo.root, "docs/cli-commands.md", source.replace(cliReference, cliReference.replace("register an agent in the repository-local registry.", "register a stale agent in the repository-local registry.")));

  const issues = await checkDocumentationConsistency(repo.root, cliReference);
  assert.ok(issues.some((issue) => issue.includes("CLI reference is stale; regenerate it from src/cli/command-registry.ts")));
});

test("SECURITY.md remains optional until present, then in-scope links are checked", async (t) => {
  const repo = await fixture(t);
  const readmePath = join(repo.root, "README.md");
  const readme = await readFile(readmePath, "utf8");
  await write(repo.root, "README.md", `${readme}\n[Security policy](SECURITY.md#reporting)\n`);

  assert.deepEqual(await checkDocumentationConsistency(repo.root, cliReference), []);
  await write(repo.root, "SECURITY.md", "# Security policy\n");
  let issues = await checkDocumentationConsistency(repo.root, cliReference);
  assert.ok(issues.some((issue) => issue.includes("SECURITY.md: #reporting")));

  await write(repo.root, "SECURITY.md", "# Security policy\n\n## Reporting\n");
  issues = await checkDocumentationConsistency(repo.root, cliReference);
  assert.deepEqual(issues, []);
});

test("malformed task metadata is reported without guessing", async (t) => {
  const task = { id: nextTaskId(), state: "done" };
  const repo = await fixture(t, [task]);
  await write(repo.root, `.tasks/${task.id}-sample.md`, `# Task ${task.id} - Sample\n\nOwner: none\n`);

  const issues = await checkDocumentationConsistency(repo.root, cliReference);
  assert.ok(issues.some((issue) => issue.includes("task State metadata is missing")));
  assert.ok(issues.some((issue) => issue.includes(`task ${task.id} is listed but no matching task file was discovered`)));
});

test("documentation checker accepts five-digit task ids", async (t) => {
  const task = { id: "10000", state: "done" };
  const repo = await fixture(t, [task]);
  assert.deepEqual(await checkDocumentationConsistency(repo.root, cliReference), []);
});

test("progress audit links must resolve from tracked files only", async () => {
  const root = process.cwd();
  const exec = promisify(execFile);
  const progress = await readFile(join(root, "docs/progress.md"), "utf8");
  const targets = [...progress.matchAll(/\]\(([^)]+)\)/g)]
    .map((match) => match[1].split("#")[0])
    .filter((target) => target.startsWith("audits/"));
  assert.ok(targets.length > 0, "progress must contain audit links to validate");
  for (const target of targets) {
    const trackedPath = join("docs", target);
    let tracked = true;
    try {
      await exec("git", ["ls-files", "--error-unmatch", "--", trackedPath], { cwd: root });
    } catch {
      tracked = false;
    }
    assert.ok(tracked, `linked document ${trackedPath} must exist in the tracked Git tree even if it exists locally as untracked`);
  }
});

test("live workspace guidance does not recommend arbitrary separate worktrees", async () => {
  const files = [
    "AGENTS.md",
    "docs/agent-exporters.md",
    "docs/proposals.md",
    "docs/cli-commands.md",
    "docs/task-system.md",
    "docs/architecture.md",
    "src/cli/command-registry.ts",
    "src/core/tasks/workflow.ts",
    "src/core/work/index.ts",
    "src/core/proposals/git.ts",
  ];
  const forbidden = [
    /\b(?:sibling|independent)\b[^\n]{0,60}\b(worktrees?|clones?|cop(?:y|ies))\b/i,
    /\bseparate\b(?!-git-dir|\s+git\s+dir)[^\n]{0,60}\b(worktrees?|clones?|cop(?:y|ies))\b/i,
    /\bparallel\s+(?:git\s+)?(worktrees?|clones?|cop(?:y|ies))\b/i,
  ];
  for (const file of files) {
    const text = await readFile(new URL(`../${file}`, import.meta.url), "utf8");
    for (const line of text.split("\n")) {
      if (/approval|do not|never|deprecated|historical/i.test(line)) continue;
      for (const pattern of forbidden) assert.doesNotMatch(line, pattern, `${file}: ${line}`);
    }
  }
});

test("intermediate pairs a through d pass as candidates and validated builds", async (t) => {
  for (const letter of ["a", "b", "c", "d"]) {
    const noteBase = `v0.6.6${letter}`;
    const candidate = await fixture(t, undefined, {
      version: `0.6.6+${letter}`,
      validatedVersion: "0.6.6",
      intermediateRows: [intermediateRow({ letter })],
    });
    assert.deepEqual(await checkDocumentationConsistency(candidate.root, cliReference), [], `candidate ${letter}`);

    const candidateSha = VALIDATED_SHAS[letter];
    const proofPath = `docs/delivery/workflow-${noteBase}-post-release.md`;
    const validated = await fixture(t, undefined, {
      version: `0.6.6+${letter}`,
      validatedVersion: "0.6.6",
      intermediateRows: [intermediateRow({
        letter,
        state: "validated",
        candidateSha,
        tagObject: TAG_OBJECT_SHA,
        peeledSha: candidateSha,
        proof: `[post-tag validation](../delivery/workflow-${noteBase}-post-release.md)`,
      })],
      extraFiles: { [proofPath]: `# Post-tag validation ${noteBase}\n` },
    });
    assert.deepEqual(await checkDocumentationConsistency(validated.root, cliReference), [], `validated ${letter}`);
  }

  const coexistence = await fixture(t, undefined, {
    version: "0.6.6+b",
    validatedVersion: "0.6.6",
    intermediateRows: [
      intermediateRow({
        letter: "a",
        state: "validated",
        candidateSha: VALIDATED_SHAS.a,
        tagObject: TAG_OBJECT_SHA,
        peeledSha: VALIDATED_SHAS.a,
        proof: "[post-tag validation](../delivery/workflow-v0.6.6a-post-release.md)",
      }),
      intermediateRow({ letter: "b" }),
    ],
    extraFiles: {
      "docs/releases/v0.6.6a.md": "# Agentic Project Kit v0.6.6a\n",
      "docs/delivery/workflow-v0.6.6a-post-release.md": "# Post-tag validation v0.6.6a\n",
    },
  });
  assert.deepEqual(await checkDocumentationConsistency(coexistence.root, cliReference), []);
});

test("invalid intermediate build letters and malformed package versions are rejected", async (t) => {
  for (const badVersion of ["0.6.6+e", "0.6.6+A", "0.6.6+ab", "0.6.6+1", "0.6.6a", "00.6.6+a"]) {
    const repo = await fixture(t, undefined, { version: badVersion, validatedVersion: "0.6.6" });
    const issues = await checkDocumentationConsistency(repo.root, cliReference);
    assert.ok(issues.some((issue) => issue.startsWith("package.json:") && /version must/.test(issue)), badVersion);
  }

  const invalidRow = await fixture(t, undefined, {
    validatedVersion: "0.6.6",
    intermediateRows: [intermediateRow({ letter: "e" })],
  });
  const rowIssues = await checkDocumentationConsistency(invalidRow.root, cliReference);
  assert.ok(rowIssues.some((issue) => issue.startsWith("docs/releases/index.md:") && issue.includes("unsupported build letter 'e'")));

  const plusTag = await fixture(t, undefined, {
    validatedVersion: "0.6.6",
    intermediateRows: [intermediateRow({ tag: "v0.6.6+a" })],
  });
  const plusIssues = await checkDocumentationConsistency(plusTag.root, cliReference);
  assert.ok(plusIssues.some((issue) => issue.includes("intermediate Git tag 'v0.6.6+a' must not contain '+'")));
});

test("intermediate tag, build, note and heading mapping mismatches are rejected", async (t) => {
  const mismatched = await fixture(t, undefined, {
    version: "0.6.6+a",
    validatedVersion: "0.6.6",
    intermediateRows: [intermediateRow({ letter: "a", packageVersion: "0.6.6+b" })],
  });
  let issues = await checkDocumentationConsistency(mismatched.root, cliReference);
  assert.ok(issues.some((issue) => issue.includes("intermediate tag 'v0.6.6a' does not match package version '0.6.6+b'; expected '0.6.6+a'")));
  assert.ok(issues.some((issue) => issue.includes("package intermediate version 0.6.6+a is not recorded in the intermediate index with tag v0.6.6a")));

  const wrongNote = await fixture(t, undefined, {
    version: "0.6.6+a",
    validatedVersion: "0.6.6",
    intermediateRows: [intermediateRow({ letter: "a", noteTarget: "v0.6.6b.md" })],
  });
  issues = await checkDocumentationConsistency(wrongNote.root, cliReference);
  assert.ok(issues.some((issue) => issue.includes("intermediate note link 'v0.6.6b.md' must target 'v0.6.6a.md'")));
  assert.ok(issues.some((issue) => issue.includes("relative link target does not exist: v0.6.6b.md")));

  const wrongHeading = await fixture(t, undefined, {
    version: "0.6.6+a",
    validatedVersion: "0.6.6",
    intermediateRows: [intermediateRow({ letter: "a" })],
  });
  await write(wrongHeading.root, "docs/releases/v0.6.6a.md", "# Agentic Project Kit v0.6.6b\n");
  issues = await checkDocumentationConsistency(wrongHeading.root, cliReference);
  assert.ok(issues.some((issue) => issue.includes("intermediate v0.6.6a release note heading must name v0.6.6a")));
});

test("duplicate intermediate rows and missing notes are rejected", async (t) => {
  const duplicate = await fixture(t, undefined, {
    version: "0.6.6+a",
    validatedVersion: "0.6.6",
    intermediateRows: [intermediateRow({ letter: "a" }), intermediateRow({ letter: "a" })],
  });
  let issues = await checkDocumentationConsistency(duplicate.root, cliReference);
  assert.ok(issues.some((issue) => issue.includes("duplicate intermediate tag v0.6.6a")));
  assert.ok(issues.some((issue) => issue.includes("duplicate intermediate package version 0.6.6+a")));

  const missingNote = await fixture(t, undefined, {
    version: "0.6.6+a",
    validatedVersion: "0.6.6",
    intermediateRows: [intermediateRow({ letter: "a" })],
  });
  await rm(join(missingNote.root, "docs/releases/v0.6.6a.md"));
  issues = await checkDocumentationConsistency(missingNote.root, cliReference);
  assert.ok(issues.some((issue) => issue.includes("intermediate v0.6.6a release note does not exist: docs/releases/v0.6.6a.md")));
  assert.ok(issues.some((issue) => issue.includes("package candidate release note does not exist: docs/releases/v0.6.6a.md")));
});

test("accidental stable promotion of an intermediate build is rejected", async (t) => {
  for (const sentinel of ["v0.6.6a", "v0.6.6+a"]) {
    const repo = await fixture(t, undefined, { version: "0.6.6", validatedVersion: "0.6.6" });
    const indexPath = join(repo.root, "docs/releases/index.md");
    const index = await readFile(indexPath, "utf8");
    await write(repo.root, "docs/releases/index.md", index.replace("<!-- APK_VALIDATED_RELEASE: v0.6.6 -->", `<!-- APK_VALIDATED_RELEASE: ${sentinel} -->`));
    const issues = await checkDocumentationConsistency(repo.root, cliReference);
    assert.ok(issues.some((issue) => issue.includes("validated-release sentinel must remain a numeric stable release vX.Y.Z")), sentinel);
  }

  const stableTable = await fixture(t, undefined, { version: "0.6.6", validatedVersion: "0.6.6" });
  const tablePath = join(stableTable.root, "docs/releases/index.md");
  const tableIndex = await readFile(tablePath, "utf8");
  await write(stableTable.root, "docs/releases/index.md", tableIndex.replace(
    "| `v0.1.0` | [historical note](v0.1.0.md) |",
    "| `v0.1.0` | [historical note](v0.1.0.md) |\n| `v0.6.6a` | [note](v0.6.6a.md) |",
  ));
  let issues = await checkDocumentationConsistency(stableTable.root, cliReference);
  assert.ok(issues.some((issue) => issue.includes("stable release table must list only numeric stable tags; record 'v0.6.6a' in the intermediate index")));

  const install = await fixture(t, undefined, { version: "0.6.6", validatedVersion: "0.6.6" });
  const readmePath = join(install.root, "README.md");
  const readme = await readFile(readmePath, "utf8");
  await write(install.root, "README.md", readme.replace("#v0.6.6", "#v0.6.6a"));
  issues = await checkDocumentationConsistency(install.root, cliReference);
  assert.ok(issues.some((issue) => issue.startsWith("README.md:") && issue.includes("quickstart install command")));

  const claims = await fixture(t, undefined, {
    version: "0.6.6+a",
    validatedVersion: "0.6.6",
    intermediateRows: [intermediateRow({ letter: "a" })],
  });
  await write(claims.root, "docs/releases/v0.6.6a.md", [
    "# Agentic Project Kit v0.6.6a",
    "",
    "The latest validated tagged release is v0.6.6a.",
    "The v0.6.6a release is available now.",
    "The 0.6.6+a release is available now.",
    "",
  ].join("\n"));
  issues = await checkDocumentationConsistency(claims.root, cliReference);
  assert.ok(issues.some((issue) => issue.includes("candidate note claims latest validated tagged release v0.6.6a; canonical validated release is v0.6.6")));
  assert.ok(issues.some((issue) => issue.includes("candidate note claims release v0.6.6a is already published or available; qualify the statement until validation (canonical validated release is v0.6.6)")));
});

test("earlier numeric intermediate candidates fail and the next stable candidate passes", async (t) => {
  const earlier = await fixture(t, undefined, {
    version: "0.6.5+a",
    validatedVersion: "0.6.6",
    intermediateRows: [intermediateRow({ numeric: "0.6.5", letter: "a" })],
  });
  let issues = await checkDocumentationConsistency(earlier.root, cliReference);
  assert.ok(issues.some((issue) => issue.includes("package version 0.6.5+a is below the latest validated release v0.6.6")));

  const nextStable = await fixture(t, undefined, { version: "0.6.7", validatedVersion: "0.6.6" });
  issues = await checkDocumentationConsistency(nextStable.root, cliReference);
  assert.deepEqual(issues, []);
});

test("build metadata never orders intermediate builds or grants an unlisted pair", async (t) => {
  const higherUnlisted = await fixture(t, undefined, {
    version: "0.6.6+b",
    validatedVersion: "0.6.6",
    intermediateRows: [intermediateRow({ letter: "a" })],
    extraFiles: {
      "docs/releases/v0.6.6a.md": "# Agentic Project Kit v0.6.6a\n",
    },
  });
  let issues = await checkDocumentationConsistency(higherUnlisted.root, cliReference);
  assert.ok(issues.some((issue) => issue.includes("package intermediate version 0.6.6+b is not recorded in the intermediate index with tag v0.6.6b")));

  const lowerUnlisted = await fixture(t, undefined, {
    version: "0.6.6+a",
    validatedVersion: "0.6.6",
    intermediateRows: [intermediateRow({ letter: "b" })],
    extraFiles: {
      "docs/releases/v0.6.6b.md": "# Agentic Project Kit v0.6.6b\n",
    },
  });
  issues = await checkDocumentationConsistency(lowerUnlisted.root, cliReference);
  assert.ok(issues.some((issue) => issue.includes("package intermediate version 0.6.6+a is not recorded in the intermediate index with tag v0.6.6a")));
});

test("premature intermediate validation and incomplete proof are rejected", async (t) => {
  const missingProof = await fixture(t, undefined, {
    version: "0.6.6+a",
    validatedVersion: "0.6.6",
    intermediateRows: [intermediateRow({ letter: "a", state: "validated" })],
  });
  let issues = await checkDocumentationConsistency(missingProof.root, cliReference);
  for (const message of [
    "validated intermediate v0.6.6a requires a candidate SHA",
    "validated intermediate v0.6.6a requires an annotated tag object",
    "validated intermediate v0.6.6a requires a peeled SHA",
    "validated intermediate v0.6.6a requires a post-tag proof link",
  ]) {
    assert.ok(issues.some((issue) => issue.includes(message)), message);
  }

  const prematureCandidate = await fixture(t, undefined, {
    version: "0.6.6+a",
    validatedVersion: "0.6.6",
    intermediateRows: [intermediateRow({ letter: "a", candidateSha: VALIDATED_SHAS.a })],
  });
  issues = await checkDocumentationConsistency(prematureCandidate.root, cliReference);
  assert.ok(issues.some((issue) => issue.includes("candidate intermediate v0.6.6a must not record validation proof before validation")));

  const inconsistent = await fixture(t, undefined, {
    version: "0.6.6+a",
    validatedVersion: "0.6.6",
    intermediateRows: [intermediateRow({
      letter: "a",
      state: "validated",
      candidateSha: VALIDATED_SHAS.a,
      tagObject: VALIDATED_SHAS.b,
      peeledSha: VALIDATED_SHAS.b,
      proof: "[post-tag validation](../delivery/missing.md)",
    })],
  });
  issues = await checkDocumentationConsistency(inconsistent.root, cliReference);
  assert.ok(issues.some((issue) => issue.includes("validated intermediate v0.6.6a peeled SHA must equal its candidate SHA")));
  assert.ok(issues.some((issue) => issue.includes("validated intermediate v0.6.6a annotated tag object must differ from its peeled commit SHA")));
  assert.ok(issues.some((issue) => issue.includes("post-tag proof target does not exist: ../delivery/missing.md")));

  const failed = await fixture(t, undefined, { version: "0.6.6", validatedVersion: "0.6.6" });
  const failedRow = intermediateRow({
    letter: "a",
    state: "failed",
    candidateSha: VALIDATED_SHAS.a,
    tagObject: TAG_OBJECT_SHA,
    peeledSha: VALIDATED_SHAS.a,
    proof: "[post-tag validation](../delivery/workflow-v0.6.6a-post-release.md)",
  });
  const failedIndex = await readFile(join(failed.root, "docs/releases/index.md"), "utf8");
  await write(failed.root, "docs/releases/index.md", failedIndex.replace(
    "| --- | --- | --- | --- | --- | --- | --- | --- |\n",
    `| --- | --- | --- | --- | --- | --- | --- | --- |\n${failedRow}\n`,
  ));
  await write(failed.root, "docs/releases/v0.6.6a.md", "# Agentic Project Kit v0.6.6a\n");
  await write(failed.root, "docs/delivery/workflow-v0.6.6a-post-release.md", "# Failed qualification evidence v0.6.6a\n");
  issues = await checkDocumentationConsistency(failed.root, cliReference);
  assert.deepEqual(issues, []);

  const failedPackage = await fixture(t, undefined, {
    version: "0.6.6+a",
    validatedVersion: "0.6.6",
    intermediateRows: [intermediateRow({
      letter: "a",
      state: "failed",
      candidateSha: VALIDATED_SHAS.a,
      tagObject: TAG_OBJECT_SHA,
      peeledSha: VALIDATED_SHAS.a,
      proof: "[post-tag validation](../delivery/workflow-v0.6.6a-post-release.md)",
    })],
    extraFiles: {
      "docs/delivery/workflow-v0.6.6a-post-release.md": "# Failed qualification evidence v0.6.6a\n",
    },
  });
  issues = await checkDocumentationConsistency(failedPackage.root, cliReference);
  assert.ok(issues.some((issue) => issue.includes("package intermediate version 0.6.6+a is marked failed in the intermediate index")));
});

test("linked intermediate tags and proof records are validated", async (t) => {
  const linkedTable = await fixture(t, undefined, { version: "0.6.6", validatedVersion: "0.6.6" });
  const linkedPath = join(linkedTable.root, "docs/releases/index.md");
  const linkedIndex = await readFile(linkedPath, "utf8");
  await write(linkedTable.root, "docs/releases/index.md", linkedIndex.replace(
    "| `v0.1.0` | [historical note](v0.1.0.md) |",
    "| `v0.1.0` | [historical note](v0.1.0.md) |\n| [v0.6.6a](v0.6.6a.md) | [note](v0.6.6a.md) |",
  ));
  let issues = await checkDocumentationConsistency(linkedTable.root, cliReference);
  assert.ok(issues.some((issue) => issue.includes("stable release table must list only numeric stable tags; record 'v0.6.6a' in the intermediate index")));

  for (const layout of [
    {
      from: "| `v0.1.0` | [historical note](v0.1.0.md) |",
      to: "| `v0.1.0` | [historical note](v0.1.0.md) |\nv0.6.6a | [note](v0.6.6a.md)",
      expected: "stable release table must list only numeric stable tags; record 'v0.6.6a' in the intermediate index",
    },
    {
      from: "| Tag | Note |",
      to: "| v0.6.6a | [note](v0.6.6a.md) |",
      expected: "stable release table header must start with Tag",
    },
  ]) {
    const repo = await fixture(t, undefined, { version: "0.6.6", validatedVersion: "0.6.6" });
    const path = join(repo.root, "docs/releases/index.md");
    const index = await readFile(path, "utf8");
    await write(repo.root, "docs/releases/index.md", index.replace(layout.from, layout.to));
    issues = await checkDocumentationConsistency(repo.root, cliReference);
    assert.ok(issues.some((issue) => issue.includes(layout.expected)), layout.to);
  }

  for (const layout of [
    {
      row: "v0.6.6e | 0.6.6+e | candidate | [note](v0.6.6e.md) | — | — | — | —",
      expected: "unsupported build letter 'e'",
    },
    {
      row: "v0.6.6a | 0.6.6+a | validated | [note](v0.6.6a.md) | — | — | — | —",
      expected: "validated intermediate v0.6.6a requires a candidate SHA",
    },
    {
      row: "\n| `v0.6.6e` | `0.6.6+e` | candidate | [note](v0.6.6e.md) | — | — | — | —",
      expected: "unsupported build letter 'e'",
    },
  ]) {
    const repo = await fixture(t, undefined, { version: "0.6.6", validatedVersion: "0.6.6" });
    const path = join(repo.root, "docs/releases/index.md");
    const index = await readFile(path, "utf8");
    await write(repo.root, "docs/releases/index.md", index.replace(
      "| --- | --- | --- | --- | --- | --- | --- | --- |",
      `| --- | --- | --- | --- | --- | --- | --- | --- |\n${layout.row}`,
    ));
    issues = await checkDocumentationConsistency(repo.root, cliReference);
    assert.ok(issues.some((issue) => issue.includes(layout.expected)), layout.row);
  }

  const missingStableHeading = await fixture(t, undefined, { version: "0.6.6", validatedVersion: "0.6.6" });
  const missingHeadingPath = join(missingStableHeading.root, "docs/releases/index.md");
  const missingHeadingIndex = await readFile(missingHeadingPath, "utf8");
  await write(missingStableHeading.root, "docs/releases/index.md", missingHeadingIndex.replace(
    "## Versioned release records",
    "## Release history",
  ));
  issues = await checkDocumentationConsistency(missingStableHeading.root, cliReference);
  assert.ok(issues.some((issue) => issue.includes("missing the structured '## Versioned release records' section")));

  for (const decorated of [
    "| **`v0.6.6a`** | [note](v0.6.6a.md) |",
    "| [**v0.6.6a**](v0.6.6a.md) | [note](v0.6.6a.md) |",
  ]) {
    const repo = await fixture(t, undefined, { version: "0.6.6", validatedVersion: "0.6.6" });
    const path = join(repo.root, "docs/releases/index.md");
    const index = await readFile(path, "utf8");
    await write(repo.root, "docs/releases/index.md", index.replace(
      "| `v0.1.0` | [historical note](v0.1.0.md) |",
      `| \`v0.1.0\` | [historical note](v0.1.0.md) |\n${decorated}`,
    ));
    issues = await checkDocumentationConsistency(repo.root, cliReference);
    assert.ok(issues.some((issue) => issue.includes("stable release table must list only numeric stable tags; record 'v0.6.6a' in the intermediate index")), decorated);
  }

  const selfProof = await fixture(t, undefined, {
    version: "0.6.6+a",
    validatedVersion: "0.6.6",
    intermediateRows: [intermediateRow({
      letter: "a",
      state: "validated",
      candidateSha: VALIDATED_SHAS.a,
      tagObject: TAG_OBJECT_SHA,
      peeledSha: VALIDATED_SHAS.a,
      proof: "[proof](index.md)",
    })],
  });
  issues = await checkDocumentationConsistency(selfProof.root, cliReference);
  assert.ok(issues.some((issue) => issue.includes("post-tag proof must be a separate qualification record, not a canonical summary document: index.md")));

  const summaryProof = await fixture(t, undefined, {
    version: "0.6.6+a",
    validatedVersion: "0.6.6",
    intermediateRows: [intermediateRow({
      letter: "a",
      state: "validated",
      candidateSha: VALIDATED_SHAS.a,
      tagObject: TAG_OBJECT_SHA,
      peeledSha: VALIDATED_SHAS.a,
      proof: "[proof](../progress.md)",
    })],
    extraFiles: { "docs/progress.md": "# Progress\n\nThe v0.6.6a build exists.\n" },
  });
  issues = await checkDocumentationConsistency(summaryProof.root, cliReference);
  assert.ok(issues.some((issue) => issue.includes("post-tag proof must be a separate qualification record, not a canonical summary document: ../progress.md")));

  const unrelatedProof = await fixture(t, undefined, {
    version: "0.6.6+a",
    validatedVersion: "0.6.6",
    intermediateRows: [intermediateRow({
      letter: "a",
      state: "validated",
      candidateSha: VALIDATED_SHAS.a,
      tagObject: TAG_OBJECT_SHA,
      peeledSha: VALIDATED_SHAS.a,
      proof: "[proof](../delivery/unrelated.md)",
    })],
    extraFiles: { "docs/delivery/unrelated.md": "# Notes\n\nUnrelated release notes.\n" },
  });
  issues = await checkDocumentationConsistency(unrelatedProof.root, cliReference);
  assert.ok(issues.some((issue) => issue.includes("post-tag proof record must name the build v0.6.6a or 0.6.6+a: ../delivery/unrelated.md")));

  const otherNote = await fixture(t, undefined, {
    version: "0.6.6+a",
    validatedVersion: "0.6.6",
    intermediateRows: [intermediateRow({
      letter: "a",
      state: "validated",
      candidateSha: VALIDATED_SHAS.a,
      tagObject: TAG_OBJECT_SHA,
      peeledSha: VALIDATED_SHAS.a,
      proof: "[proof](v0.6.6b.md)",
    })],
    extraFiles: { "docs/releases/v0.6.6b.md": "# Agentic Project Kit v0.6.6b\n\nReferences v0.6.6a.\n" },
  });
  issues = await checkDocumentationConsistency(otherNote.root, cliReference);
  assert.ok(issues.some((issue) => issue.includes("post-tag proof must be a separate qualification record, not another release note: v0.6.6b.md")));

  for (const content of [
    "Post-tag validation passed for v0.6.6a.\n",
    "Qualified 0.6.6+a.\n",
    "Qualified v0.6.6a.\"\n",
    "Qualified v0.6.6a.)\n",
    "Qualified **v0.6.6a.**\n",
    "Qualified _v0.6.6a_.\n",
  ]) {
    const sentenceEnd = await fixture(t, undefined, {
      version: "0.6.6+a",
      validatedVersion: "0.6.6",
      intermediateRows: [intermediateRow({
        letter: "a",
        state: "validated",
        candidateSha: VALIDATED_SHAS.a,
        tagObject: TAG_OBJECT_SHA,
        peeledSha: VALIDATED_SHAS.a,
        proof: "[post-tag validation](../delivery/workflow-v0.6.6a-post-release.md)",
      })],
      extraFiles: { "docs/delivery/workflow-v0.6.6a-post-release.md": content },
    });
    issues = await checkDocumentationConsistency(sentenceEnd.root, cliReference);
    assert.deepEqual(issues, [], content);
  }

  for (const [proofCell, proofContent] of [
    [
      "[post-tag validation](../delivery/workflow-v0.6.6a-post-release.md#qualification)",
      "# Post-tag validation v0.6.6a\n\n## Qualification\n",
    ],
    [
      "[post-tag validation](../delivery/workflow-v0.6.6a-post-release.md \"Post-tag validation\")",
      "# Post-tag validation v0.6.6a\n",
    ],
  ]) {
    const proofForm = await fixture(t, undefined, {
      version: "0.6.6+a",
      validatedVersion: "0.6.6",
      intermediateRows: [intermediateRow({
        letter: "a",
        state: "validated",
        candidateSha: VALIDATED_SHAS.a,
        tagObject: TAG_OBJECT_SHA,
        peeledSha: VALIDATED_SHAS.a,
        proof: proofCell,
      })],
      extraFiles: { "docs/delivery/workflow-v0.6.6a-post-release.md": proofContent },
    });
    issues = await checkDocumentationConsistency(proofForm.root, cliReference);
    assert.deepEqual(issues, [], proofCell);
  }
});

test("premature validation claims are rejected while conditional and validated availability remain accepted", async (t) => {
  const claims = await fixture(t, undefined, {
    version: "0.6.6+a",
    validatedVersion: "0.6.6",
    intermediateRows: [intermediateRow({ letter: "a" })],
  });
  await write(claims.root, "docs/releases/v0.6.6a.md", [
    "# Agentic Project Kit v0.6.6a",
    "",
    "v0.6.6a is validated.",
    "0.6.6+a is now validated.",
    "v0.6.6a has been validated.",
    "",
  ].join("\n"));
  let issues = await checkDocumentationConsistency(claims.root, cliReference);
  assert.ok(issues.some((issue) => issue.includes("candidate note claims release v0.6.6a is already validated before post-tag validation (canonical validated release is v0.6.6)")));

  const conditional = await fixture(t, undefined, {
    version: "0.6.6+a",
    validatedVersion: "0.6.6",
    intermediateRows: [intermediateRow({ letter: "a" })],
  });
  await write(conditional.root, "docs/releases/v0.6.6a.md", [
    "# Agentic Project Kit v0.6.6a",
    "",
    "Once v0.6.6a is validated, consumers may install its tag.",
    "When the release v0.6.6a is validated, use the exact tag.",
    "Once the build v0.6.6a is validated, consumers may install it.",
    "If the candidate v0.6.6a is validated, record evidence.",
    "The v0.6.6a build is validated only after post-tag qualification.",
    "The v0.6.6a build is available only after validation.",
    "v0.6.6a is available once validated.",
    "The prior validated release is available.",
    "The latest validated release is available and remains v0.6.6.",
    "The build is validated only when the proof record exists.",
    "Once published, the v0.6.6a build is available.",
    "After validation, the v0.6.6a build is validated and available.",
    "Once the latest validated release is v0.6.6a, consumers can upgrade.",
    "The last release is available.",
    "The v0.6.6a build is available for installation after validation.",
    "The v0.6.6a build is available to consumers only after validation.",
    "The v0.6.6a build is not validated and not available.",
    "The v0.6.6a build is neither validated nor available.",
    "Subject to validation, the v0.6.6a build is available.",
    "The v0.6.6a build is available subject to validation.",
    "The already validated release is available.",
    "The v0.6.6 release is available now.",
    "The v0.4.7 release is available now.",
    "Release v0.6.6 is available now.",
    "The v0.6.6 build is available now.",
    "The v0.6.6a build is not validated or available.",
    "The v0.6.6a build has not been validated or released.",
    "The v0.6.6a build is not yet publicly available.",
    "The v0.6.6a build is not officially released.",
    "No v0.6.6a build is available.",
    "The v0.6.6a build is validated, but only after post-tag qualification.",
    "The v0.6.6a build is available, but only if validation passes.",
    "The v0.6.6a build is published, but only after validation.",
    "The v0.6.6a build is non-validated.",
    "The v0.6.6a candidate is being prepared and the v0.6.6 release is available now.",
    "The current release notes mention v0.6.6a.",
    "The v0.6.6 release is available now (v0.6.6a is not yet validated).",
    "The v0.6.6 release remains available as v0.6.6a is prepared.",
    "The v0.6.6 release is available now, unlike v0.6.6a.",
    "Post-tag validation has not completed.",
    "Post-tag validation has not passed yet.",
    "The v0.6.6a build's validation has not passed.",
    "Post-tag validation for v0.6.6a has not completed.",
    "The v0.6.6a build cannot be validated before post-tag qualification.",
    "Published tags are immutable.",
    "Released versions are immutable.",
    "Validated releases are not modified.",
    "Once the v0.6.6a build is validated, it is available.",
    "When the v0.6.6a build is validated, it is available.",
    "After validation, the v0.6.6a build is validated, and it is available.",
    "The current release is being prepared for v0.6.6a.",
    "Until v0.6.6a is validated, the latest validated release is v0.6.6.",
    "Unless v0.6.6a is validated, the stable release remains v0.6.6.",
    "Track candidate, failed and validated states separately in the table.",
    "The v0.6.6a validation plan is complete.",
    "Unlike v0.6.6a, the stable release is available now.",
    "Before v0.6.6a is validated, the v0.6.6 release remains the latest validated release.",
    "v0.6.6a is the latest release candidate.",
    "The v0.6.6a build is ready for review.",
    "The v0.6.6a build is ready for validation.",
    "Without v0.6.6a being validated, the release cannot be installed.",
    "The v0.6.6 release, not v0.6.6a, is available.",
    "The v0.6.6 release (not v0.6.6a) is available.",
    "None of the v0.6.6a build's checks have passed.",
    "The v0.6.6a build is available following validation.",
    "The v0.6.6a build is validated following qualification.",
    "The v0.6.6a build is available post-validation.",
    "The v0.6.6a build is available on validation.",
    "Whether v0.6.6a is validated depends on qualification.",
    "Whether the v0.6.6a build is available remains undecided.",
    "v0.6.6a is the latest candidate.",
    "Is v0.6.6a validated?",
    "Has v0.6.6a been validated?",
    "Is v0.6.6a available?",
    "Can v0.6.6a be installed?",
    "Check whether v0.6.6a is validated.",
    "The v0.6.6a build is ready for qualification.",
    "The v0.6.6a build is ready to begin validation.",
    "The v0.6.6a build is ready for post-tag validation.",
    "The v0.6.6a build may be validated.",
    "The v0.6.6a build is available following successful validation.",
    "The v0.6.6a build has passed all checks except one.",
    "The v0.6.6a build is ready for final review.",
    "The v0.6.6a build is ready for the release review.",
    "The v0.6.6a build is ready for an independent review.",
    "The v0.6.6a build is ready for final qualification.",
    "The v0.6.6a build is being validated.",
    "The v0.6.6a build must be validated before publication.",
    "The v0.6.6a build is available in the future.",
    "The v0.6.6a build is available following successful post-tag validation.",
    "The v0.6.6a build is available following full post-tag validation.",
    "The v0.6.6a build is available on successful post-tag validation.",
    "The v0.6.6a build is validated following successful post-tag qualification.",
    "The v0.6.6a build is validated on successful qualification.",
    "",
  ].join("\n"));
  issues = await checkDocumentationConsistency(conditional.root, cliReference);
  assert.deepEqual(issues, []);

  const wrappedConditional = await fixture(t, undefined, {
    version: "0.6.6+a",
    validatedVersion: "0.6.6",
    intermediateRows: [intermediateRow({ letter: "a" })],
  });
  await write(wrappedConditional.root, "docs/releases/v0.6.6a.md", [
    "# Agentic Project Kit v0.6.6a",
    "",
    "Once the v0.6.6a build is validated,",
    "it is available.",
    "",
  ].join("\n"));
  issues = await checkDocumentationConsistency(wrappedConditional.root, cliReference);
  assert.deepEqual(issues, []);

  const wrappedNegation = await fixture(t, undefined, {
    version: "0.6.6+a",
    validatedVersion: "0.6.6",
    intermediateRows: [intermediateRow({ letter: "a" })],
  });
  await write(wrappedNegation.root, "docs/releases/v0.6.6a.md", [
    "# Agentic Project Kit v0.6.6a",
    "",
    "The v0.6.6a build is not",
    "validated.",
    "",
    "The v0.6.6a build is not yet",
    "published.",
    "",
    "The v0.6.6a build has not been",
    "validated.",
    "",
    "The v0.6.6a build is not",
    "yet available.",
    "",
  ].join("\n"));
  issues = await checkDocumentationConsistency(wrappedNegation.root, cliReference);
  assert.deepEqual(issues, []);

  const wrappedStable = await fixture(t, undefined, {
    version: "0.6.6+a",
    validatedVersion: "0.6.6",
    intermediateRows: [intermediateRow({ letter: "a" })],
  });
  await write(wrappedStable.root, "docs/releases/v0.6.6a.md", [
    "# Agentic Project Kit v0.6.6a",
    "",
    "The stable v0.6.6",
    "release is available now.",
    "",
  ].join("\n"));
  issues = await checkDocumentationConsistency(wrappedStable.root, cliReference);
  assert.deepEqual(issues, []);

  const validated = await fixture(t, undefined, {
    version: "0.6.6+a",
    validatedVersion: "0.6.6",
    intermediateRows: [intermediateRow({
      letter: "a",
      state: "validated",
      candidateSha: VALIDATED_SHAS.a,
      tagObject: TAG_OBJECT_SHA,
      peeledSha: VALIDATED_SHAS.a,
      proof: "[post-tag validation](../delivery/workflow-v0.6.6a-post-release.md)",
    })],
    extraFiles: { "docs/delivery/workflow-v0.6.6a-post-release.md": "# Post-tag validation v0.6.6a\n" },
  });
  await write(validated.root, "docs/releases/v0.6.6a.md", "# Agentic Project Kit v0.6.6a\n\nThe v0.6.6a release is available now.\n");
  issues = await checkDocumentationConsistency(validated.root, cliReference);
  assert.deepEqual(issues, []);

  for (const claim of [
    "The v0.6.6a build is validated.",
    "The v0.6.6a candidate is validated.",
    "The 0.6.6+a build is available now.",
    "The [v0.6.6a release](v0.6.6a.md) is available now.",
    "The **v0.6.6a** release is available now.",
    "_v0.6.6a_ is validated.",
    "_0.6.6+a_ is available now.",
    "The [_v0.6.6a_ build](v0.6.6a.md) is validated.",
    "The release (v0.6.6a) is validated.",
    "The latest validated, installable release is v0.6.6a.",
    "The latest validated release is v0.6.6a.",
    "v0.6.6a passed validation.",
    "The build is validated.",
    "The 0.6.6+a release is now installable.",
    "The latest validated release is now v0.6.6a.",
    "The latest validated tagged release is now v0.6.6a.",
    "v0.6.6a is the latest validated release.",
    "v0.6.6a has just passed validation.",
    "v0.6.6a has already passed validation.",
    "v0.6.6a is publicly available.",
    "The v0.6.6a release got published.",
    "<b>v0.6.6a</b> is validated.",
    "~~v0.6.6a~~ is validated.",
    "~~The v0.6.6a build~~ is validated.",
    "The v0.6.6a build was successfully validated.",
    "The v0.6.6a build has passed its post-tag validation.",
    "The v0.6.6a build completed its validation.",
    "The v0.6.6a build is fully validated.",
    "The latest validated release is the 0.6.6a build.",
    "v0.6.6a has become the latest validated release.",
    "The latest validated and installable release is v0.6.6a.",
    "v0.6.6a has been pushed to the remote.",
    "The v0.6.6a build has successfully been validated.",
    "The v0.6.6a build successfully passed validation.",
    "Post-tag validation passed for v0.6.6a.",
    "The v0.6.6a build has passed its own post-tag validation.",
    "The v0.6.6a build's validation has passed.",
    "The v0.6.6a build had passed validation.",
    "The latest validated release remains v0.6.6a.",
    "The latest validated release, v0.6.6a, is ready.",
    "The latest validated release is the candidate v0.6.6a.",
    "The v0.6.6a release can now be installed.",
    "v0.6.6a released.",
    "v0.6.6a is a validated release.",
    "v0.6.6a is the validated release.",
    "The v0.6.6a build is a published release.",
    "The v0.6.6a build is an installable version.",
    "v0.6.6a is a validated build.",
    "The latest tagged release is v0.6.6a.",
    "The latest published release is v0.6.6a.",
    "The latest available release is v0.6.6a.",
    "v0.6.6a is the latest tagged release.",
    "The latest release is v0.6.6a.",
    "The latest stable validated release is v0.6.6a.",
    "The v0.6.6a build is published before validation.",
    "The v0.6.6a build is available before validation.",
    "The v0.6.6a build will be published, and it is available now.",
    "The v0.6.6a build is validated after v0.6.6 is replaced, and it is available now.",
    "The v0.6.6a build is not validated; it is published.",
    "The v0.6.6a build is not validated; it is available now.",
    "The v0.6.6a build supersedes v0.6.6 and is validated.",
    "Validation of v0.6.6a succeeded.",
    "Validation for v0.6.6a finished.",
    "The v0.6.6a build is now in the registry.",
    "The v0.6.6a build is now public.",
    "The v0.6.6a build is now downloadable.",
    "The most recent release is v0.6.6a.",
    "The v0.6.6a release is the latest.",
    "The v0.6.6a build has no blockers: it is validated.",
    "No blockers remain — v0.6.6a is available now.",
    "If readers need context: the v0.6.6a build is available now.",
    "The v0.6.6a build will be documented: it is validated.",
    "The v0.6.6a build is not validated, yet it is available now.",
    "The latest validated release: v0.6.6a.",
    "The latest validated release — v0.6.6a.",
    "Latest validated release: v0.6.6a.",
    "The latest validated release is: v0.6.6a.",
    "Although not yet tagged, the v0.6.6a build is validated.",
    "No blockers remain, so the v0.6.6a build is validated.",
    "The v0.6.6a build is available at the following URL.",
    "The current build is validated.",
    "The latest build is validated.",
    "The current candidate is validated.",
    "The latest candidate is validated.",
    "The v0.6.6a build is not validated - it is available now.",
    "The v0.6.6a build is not validated - available now.",
    "No blockers remain - v0.6.6a is validated.",
    "The v0.6.6a build is not validated yet it is available now.",
    "Without validation the v0.6.6a build is available now.",
    "Until validation, the v0.6.6a build is available.",
    "Unless validation fails, the v0.6.6a build is available.",
    "v0.6.6a passed all checks.",
    "v0.6.6a has passed all post-tag checks.",
    "All checks passed for v0.6.6a.",
    "v0.6.6a checks passed.",
    "The v0.6.6a build is ready to ship.",
    "The v0.6.6a build is ready to be installed.",
    "The v0.6.6a build is ready to publish.",
    "The v0.6.6a build is green.",
    "The v0.6.6a build is ready.",
    "v0.6.6a is now the stable release.",
    "v0.6.6a is now stable.",
    "The v0.6.6a build is now current.",
    "The v0.6.6a build is the current build.",
    "The validated release is v0.6.6a.",
    "The published release is v0.6.6a.",
    "The stable release is v0.6.6a.",
    "v0.6.6a is stable.",
    "The v0.6.6a build is a stable release.",
    "The latest validated release is available as v0.6.6a.",
    "The current release can be installed at v0.6.6a.",
    "## v0.6.6a is validated",
    "The v0.6.6a build is not validated and now available.",
    "The v0.6.6a build is not validated and already shipped.",
    "The v0.6.6a build remains\navailable now.",
    "The v0.6.6a build passed\nvalidation.",
    "## The v0.6.6a build is\nvalidated",
    "The v0.6.6a build's checks have all passed.",
    "The v0.6.6a build's checks are green.",
    "The v0.6.6a build has been promoted to stable.",
    "The v0.6.6a build is now marked stable.",
    "The v0.6.6a build stays stable.",
    "The v0.6.6a build is declared stable.",
    "The v0.6.6a build has been promoted to the latest validated release.",
    "v0.6.6a has replaced v0.6.6 as the latest validated release.",
    "v0.6.6a has superseded v0.6.6 as the stable release.",
    "The v0.6.6a build is validated, and if the tag is published it is installable.",
    "The v0.6.6a build is available, and if needed we will notify users.",
    "The v0.6.6a build is not validated (it is available now).",
    "Until v0.6.6a is validated, if ever, the v0.6.6a build is available now.",
    "The checks for v0.6.6a are green.",
    "The checks for v0.6.6a passed.",
    "All checks for v0.6.6a passed.",
    "v0.6.6a replaces v0.6.6 as the stable release.",
    "v0.6.6a supersedes v0.6.6 as the latest validated release.",
    "v0.6.6a is officially stable.",
    "v0.6.6a is finally stable.",
    "v0.6.6a is now officially the latest release.",
    "The latest stable version is v0.6.6a.",
    "The latest release tag is v0.6.6a.",
    "The latest validated release is the candidate build v0.6.6a.",
    "Validation passed.",
    "All checks passed.",
    "It is validated.",
    "It is available now.",
    "Published now.",
    "Consumers can now install v0.6.6a.",
    "The v0.6.6a build can be downloaded from the registry.",
    "The v0.6.6a build is shipping.",
    "The latest is v0.6.6a.",
    "Latest: v0.6.6a.",
    "v0.6.6a is our latest release.",
    "The latest release from us is v0.6.6a.",
    "Validation was successful.",
    "The v0.6.6a validation was successful.",
    "The v0.6.6a build passed final validation.",
    "v0.6.6a replaces v0.6.6 as the latest release.",
    "v0.6.6a has replaced v0.6.6 as the latest release.",
    "The v0.6.6a build is still the latest release.",
    "The v0.6.6a build is still stable.",
    "v0.6.6a ships today.",
    "v0.6.6a releases today.",
    "v0.6.6a publishes today.",
    "No blockers remain so the v0.6.6a build is validated.",
    "The v0.6.6a build has passed all required checks.",
    "The v0.6.6a build passed all required checks.",
    "The v0.6.6a build passed the required checks.",
    "The v0.6.6a build passed all required validation.",
    "The v0.6.6a build passed every check.",
    "v0.6.6a stays the latest release.",
    "The v0.6.6a build stays the latest validated release.",
    "The v0.6.6a build stays current.",
    "Validation for v0.6.6a is complete.",
    "The v0.6.6a build finished validation.",
    "The v0.6.6a validation has finished.",
    "The v0.6.6a validation is done.",
    "The v0.6.6a build is ready to install.",
    "The v0.6.6a build is ready for installation.",
    "The v0.6.6a build is now on the registry.",
    "The v0.6.6a build is out now.",
    "The current release is v0.6.6a.",
    "The newest release is v0.6.6a.",
    "The v0.6.6a build has no blockers and is available now.",
    "The v0.6.6a build is not validated and is available now.",
    "The v0.6.6a build is not yet published and is available now.",
    "The v0.6.6a build is not validated, it is published now.",
    "No v0.6.6a build is available and the latest validated release is v0.6.6a.",
    "The v0.6.6a build is validated after qualification and is available now.",
    "The v0.6.6a build is available only after validation and is now published.",
    "The latest validated release is v0.6.6, while the v0.6.6a build is available.",
  ]) {
    const repo = await fixture(t, undefined, {
      version: "0.6.6+a",
      validatedVersion: "0.6.6",
      intermediateRows: [intermediateRow({ letter: "a" })],
    });
    await write(repo.root, "docs/releases/v0.6.6a.md", `# Agentic Project Kit v0.6.6a\n\n${claim}\n`);
    const claimIssues = await checkDocumentationConsistency(repo.root, cliReference);
    assert.ok(claimIssues.some((issue) => issue.startsWith("docs/releases/v0.6.6a.md:") && issue.includes("candidate note claims")), claim);
  }
});

test("premature claims in every candidate and failed intermediate note are rejected", async (t) => {
  const secondCandidate = await fixture(t, undefined, {
    version: "0.6.6+a",
    validatedVersion: "0.6.6",
    intermediateRows: [
      intermediateRow({
        letter: "a",
        state: "validated",
        candidateSha: VALIDATED_SHAS.a,
        tagObject: TAG_OBJECT_SHA,
        peeledSha: VALIDATED_SHAS.a,
        proof: "[post-tag validation](../delivery/workflow-v0.6.6a-post-release.md)",
      }),
      intermediateRow({ letter: "b" }),
    ],
    extraFiles: {
      "docs/delivery/workflow-v0.6.6a-post-release.md": "# Post-tag validation v0.6.6a\n",
      "docs/releases/v0.6.6b.md": "# Agentic Project Kit v0.6.6b\n\nv0.6.6b is validated.\n",
    },
  });
  let issues = await checkDocumentationConsistency(secondCandidate.root, cliReference);
  assert.ok(issues.some((issue) => issue.startsWith("docs/releases/v0.6.6b.md:") && issue.includes("candidate note claims release v0.6.6b is already validated")));

  const stablePackageCandidate = await fixture(t, undefined, {
    version: "0.6.6",
    validatedVersion: "0.6.6",
    intermediateRows: [intermediateRow({ letter: "a" })],
    extraFiles: {
      "docs/releases/v0.6.6a.md": "# Agentic Project Kit v0.6.6a\n\nThe v0.6.6a build is validated.\n",
    },
  });
  issues = await checkDocumentationConsistency(stablePackageCandidate.root, cliReference);
  assert.ok(issues.some((issue) => issue.startsWith("docs/releases/v0.6.6a.md:") && issue.includes("candidate note claims release v0.6.6a is already validated")));

  const failedRow = await fixture(t, undefined, {
    version: "0.6.6",
    validatedVersion: "0.6.6",
    intermediateRows: [intermediateRow({
      letter: "a",
      state: "failed",
      candidateSha: VALIDATED_SHAS.a,
      tagObject: TAG_OBJECT_SHA,
      peeledSha: VALIDATED_SHAS.a,
      proof: "[post-tag validation](../delivery/workflow-v0.6.6a-post-release.md)",
    })],
    extraFiles: {
      "docs/delivery/workflow-v0.6.6a-post-release.md": "# Failed qualification evidence v0.6.6a\n",
      "docs/releases/v0.6.6a.md": "# Agentic Project Kit v0.6.6a\n\nv0.6.6a is validated. The v0.6.6a release is available now.\n",
    },
  });
  issues = await checkDocumentationConsistency(failedRow.root, cliReference);
  assert.ok(issues.some((issue) => issue.startsWith("docs/releases/v0.6.6a.md:") && issue.includes("candidate note claims release v0.6.6a is already validated")));
  assert.ok(issues.some((issue) => issue.startsWith("docs/releases/v0.6.6a.md:") && issue.includes("candidate note claims release v0.6.6a is already published or available")));

  const multilineBullets = await fixture(t, undefined, {
    version: "0.6.6+a",
    validatedVersion: "0.6.6",
    intermediateRows: [intermediateRow({ letter: "a" })],
  });
  await write(multilineBullets.root, "docs/releases/v0.6.6a.md", [
    "# Agentic Project Kit v0.6.6a",
    "",
    "- v0.6.6a is not validated yet",
    "- v0.6.6a is available now.",
    "",
  ].join("\n"));
  issues = await checkDocumentationConsistency(multilineBullets.root, cliReference);
  assert.ok(issues.some((issue) => issue.startsWith("docs/releases/v0.6.6a.md:4:") && issue.includes("published or available")));

  const multilineClaim = await fixture(t, undefined, {
    version: "0.6.6+a",
    validatedVersion: "0.6.6",
    intermediateRows: [intermediateRow({ letter: "a" })],
  });
  await write(multilineClaim.root, "docs/releases/v0.6.6a.md", [
    "# Agentic Project Kit v0.6.6a",
    "",
    "The v0.6.6a build is validated only after qualification",
    "v0.6.6a is available now.",
    "",
  ].join("\n"));
  issues = await checkDocumentationConsistency(multilineClaim.root, cliReference);
  assert.ok(issues.some((issue) => issue.startsWith("docs/releases/v0.6.6a.md:4:") && issue.includes("published or available")));

  const failedLatest = await fixture(t, undefined, {
    version: "0.6.6",
    validatedVersion: "0.6.6",
    intermediateRows: [intermediateRow({
      letter: "a",
      state: "failed",
      candidateSha: VALIDATED_SHAS.a,
      tagObject: TAG_OBJECT_SHA,
      peeledSha: VALIDATED_SHAS.a,
      proof: "[post-tag validation](../delivery/workflow-v0.6.6a-post-release.md)",
    })],
    extraFiles: {
      "docs/delivery/workflow-v0.6.6a-post-release.md": "# Failed qualification evidence v0.6.6a\n",
      "docs/releases/v0.6.6a.md": "# Agentic Project Kit v0.6.6a\n\nThe latest validated release is now v0.6.6a.\n",
    },
  });
  issues = await checkDocumentationConsistency(failedLatest.root, cliReference);
  assert.ok(issues.some((issue) => issue.startsWith("docs/releases/v0.6.6a.md:") && issue.includes("candidate note claims latest validated tagged release v0.6.6a")));

  const failedPredicate = await fixture(t, undefined, {
    version: "0.6.6",
    validatedVersion: "0.6.6",
    intermediateRows: [intermediateRow({
      letter: "a",
      state: "failed",
      candidateSha: VALIDATED_SHAS.a,
      tagObject: TAG_OBJECT_SHA,
      peeledSha: VALIDATED_SHAS.a,
      proof: "[post-tag validation](../delivery/workflow-v0.6.6a-post-release.md)",
    })],
    extraFiles: {
      "docs/delivery/workflow-v0.6.6a-post-release.md": "# Failed qualification evidence v0.6.6a\n",
      "docs/releases/v0.6.6a.md": "# Agentic Project Kit v0.6.6a\n\nv0.6.6a is a validated release.\n",
    },
  });
  issues = await checkDocumentationConsistency(failedPredicate.root, cliReference);
  assert.ok(issues.some((issue) => issue.startsWith("docs/releases/v0.6.6a.md:") && issue.includes("candidate note claims release v0.6.6a is already validated")));

  const failedClause = await fixture(t, undefined, {
    version: "0.6.6",
    validatedVersion: "0.6.6",
    intermediateRows: [intermediateRow({
      letter: "a",
      state: "failed",
      candidateSha: VALIDATED_SHAS.a,
      tagObject: TAG_OBJECT_SHA,
      peeledSha: VALIDATED_SHAS.a,
      proof: "[post-tag validation](../delivery/workflow-v0.6.6a-post-release.md)",
    })],
    extraFiles: {
      "docs/delivery/workflow-v0.6.6a-post-release.md": "# Failed qualification evidence v0.6.6a\n",
      "docs/releases/v0.6.6a.md": "# Agentic Project Kit v0.6.6a\n\nThe v0.6.6a build has no blockers: it is validated.\n",
    },
  });
  issues = await checkDocumentationConsistency(failedClause.root, cliReference);
  assert.ok(issues.some((issue) => issue.startsWith("docs/releases/v0.6.6a.md:") && issue.includes("candidate note claims release v0.6.6a is already validated")));

  const failedStandalone = await fixture(t, undefined, {
    version: "0.6.6",
    validatedVersion: "0.6.6",
    intermediateRows: [intermediateRow({
      letter: "a",
      state: "failed",
      candidateSha: VALIDATED_SHAS.a,
      tagObject: TAG_OBJECT_SHA,
      peeledSha: VALIDATED_SHAS.a,
      proof: "[post-tag validation](../delivery/workflow-v0.6.6a-post-release.md)",
    })],
    extraFiles: {
      "docs/delivery/workflow-v0.6.6a-post-release.md": "# Failed qualification evidence v0.6.6a\n",
      "docs/releases/v0.6.6a.md": "# Agentic Project Kit v0.6.6a\n\nValidation passed.\n",
    },
  });
  issues = await checkDocumentationConsistency(failedStandalone.root, cliReference);
  assert.ok(issues.some((issue) => issue.startsWith("docs/releases/v0.6.6a.md:") && issue.includes("candidate note claims release v0.6.6a is already validated")));

  const blankPlaceholders = await fixture(t, undefined, {
    version: "0.6.6+a",
    validatedVersion: "0.6.6",
    intermediateRows: ["| `v0.6.6a` | `0.6.6+a` | candidate | [note](v0.6.6a.md) |  |  |  |  |"],
  });
  issues = await checkDocumentationConsistency(blankPlaceholders.root, cliReference);
  assert.ok(issues.some((issue) => issue.includes("candidate intermediate v0.6.6a must use — for fields that do not exist before publication")));

  const aheadValidated = await fixture(t, undefined, {
    version: "0.6.7+a",
    validatedVersion: "0.6.6",
    intermediateRows: [intermediateRow({
      numeric: "0.6.7",
      letter: "a",
      state: "validated",
      candidateSha: VALIDATED_SHAS.a,
      tagObject: TAG_OBJECT_SHA,
      peeledSha: VALIDATED_SHAS.a,
      proof: "[post-tag validation](../delivery/workflow-v0.6.7a-post-release.md)",
    })],
    extraFiles: {
      "docs/delivery/workflow-v0.6.7a-post-release.md": "# Post-tag validation v0.6.7a\n",
    },
  });
  await write(aheadValidated.root, "docs/releases/v0.6.7a.md", "# Agentic Project Kit v0.6.7a\n\nThe v0.6.7a release is available now.\n");
  issues = await checkDocumentationConsistency(aheadValidated.root, cliReference);
  assert.deepEqual(issues, []);
});
