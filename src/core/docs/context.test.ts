import fsPromises from "node:fs/promises";
import { syncBuiltinESMExports } from "node:module";
import { execFile } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
import test from "node:test";
import { promisify } from "node:util";

import type { ProjectTask } from "../tasks/index.js";
import { buildTaskContextPack, selectTaskContext } from "./context.js";

const execFileAsync = promisify(execFile);

const CONTEXT_TASK: ProjectTask = {
  id: "0007",
  title: "Context Task",
  state: "todo",
  owner: "none",
  mode: "mvp",
  lane: "implementation",
  scope: ["context"],
  risk: "low",
  parallel: false,
  dependsOn: [],
  tags: [],
  goal: "Exercise context discovery.",
  contextFiles: [],
  allowedFiles: ["src/**"],
  forbiddenFiles: [],
  steps: [],
  acceptanceCriteria: [],
  verificationCommands: [],
  documentationUpdates: [],
  notes: [],
};

async function withTempRepo(run: (directory: string) => Promise<void>): Promise<void> {
  const directory = await mkdtemp(join(tmpdir(), "apk-context-"));
  try {
    await execFileAsync("git", ["init", "--quiet"], { cwd: directory });
    await execFileAsync("git", ["config", "user.email", "codex@example.test"], { cwd: directory });
    await execFileAsync("git", ["config", "user.name", "Codex"], { cwd: directory });
    await run(directory);
  } finally {
    await rm(directory, { force: true, recursive: true, maxRetries: 5, retryDelay: 20 });
  }
}

async function writeFiles(directory: string, files: Record<string, string>): Promise<void> {
  for (const [path, content] of Object.entries(files)) {
    const absolute = join(directory, path);
    await mkdir(join(absolute, ".."), { recursive: true });
    await writeFile(absolute, content, "utf8");
  }
}

function discover(
  directory: string,
  task: ProjectTask,
  options: Record<string, unknown> = {},
) {
  return buildTaskContextPack(directory, task, 3, { budget: 100_000, ...options });
}

test("context discovery honors a root .gitignore directory rule", async () => {
  await withTempRepo(async (directory) => {
    await writeFiles(directory, {
      ".gitignore": "ignored/\n",
      "ignored/secret.ts": "secret\n",
      "src/visible.ts": "visible\n",
    });

    const selection = await discover(directory, CONTEXT_TASK);
    assert.ok(selection.files.includes("src/visible.ts"));
    assert.equal(selection.files.some((file) => file.startsWith("ignored/")), false);
  });
});

test("context discovery honors nested .gitignore files", async () => {
  await withTempRepo(async (directory) => {
    await writeFiles(directory, {
      "nested/.gitignore": "skip.md\n",
      "nested/skip.md": "skip\n",
      "nested/keep.md": "keep\n",
    });

    const selection = await discover(directory, CONTEXT_TASK);
    assert.ok(selection.files.includes("nested/keep.md"));
    assert.equal(selection.files.includes("nested/skip.md"), false);
  });
});

test("context discovery honors a .gitignore negation rule", async () => {
  await withTempRepo(async (directory) => {
    await writeFiles(directory, {
      ".gitignore": "*.md\n!keep.md\n",
      "keep.md": "keep\n",
      "other.md": "other\n",
    });

    const selection = await discover(directory, CONTEXT_TASK);
    assert.ok(selection.files.includes("keep.md"));
    assert.equal(selection.files.includes("other.md"), false);
  });
});

test("context discovery still works without a .gitignore", async () => {
  await withTempRepo(async (directory) => {
    await writeFiles(directory, {
      "src/one.ts": "one\n",
      "src/two.ts": "two\n",
    });

    const selection = await discover(directory, CONTEXT_TASK);
    assert.ok(selection.files.includes("src/one.ts"));
    assert.ok(selection.files.includes("src/two.ts"));
  });
});

test("context discovery honors CRLF .gitignore line endings", async () => {
  await withTempRepo(async (directory) => {
    await writeFiles(directory, {
      ".gitignore": "ignored/\r\n",
      "ignored/secret.ts": "secret\n",
      "src/visible.ts": "visible\n",
    });

    const selection = await discover(directory, CONTEXT_TASK);
    assert.ok(selection.files.includes("src/visible.ts"));
    assert.equal(selection.files.some((file) => file.startsWith("ignored/")), false);
  });
});

test("context discovery skips a large ignored directory without walking it", async () => {
  await withTempRepo(async (directory) => {
    const files: Record<string, string> = { ".gitignore": "huge-ignored/\n" };
    for (let index = 0; index < 300; index += 1) {
      files[`huge-ignored/file-${index}.ts`] = "x\n";
    }
    files["src/visible.ts"] = "visible\n";
    await writeFiles(directory, files);

    const selection = await discover(directory, CONTEXT_TASK);
    assert.ok(selection.files.includes("src/visible.ts"));
    assert.equal(selection.files.some((file) => file.startsWith("huge-ignored/")), false);
  });
});

test("explicitly required context wins over an ignore rule", async () => {
  await withTempRepo(async (directory) => {
    await writeFiles(directory, {
      ".gitignore": "ignored/\n",
      "ignored/required.md": "required\n",
      "src/visible.ts": "visible\n",
    });

    const task: ProjectTask = { ...CONTEXT_TASK, contextFiles: ["ignored/required.md"] };
    const selection = await discover(directory, task);
    assert.ok(selection.files.includes("ignored/required.md"));
  });
});

test("context discovery excludes managed workspace subtrees in Git and fallback modes", async () => {
  for (const useGit of [false, true]) {
    const directory = await mkdtemp(join(tmpdir(), "apk-context-ws-"));
    try {
      if (useGit) await execFileAsync("git", ["init", "--quiet"], { cwd: directory });
      await writeFiles(directory, {
        "src/visible.ts": "visible\n",
        ".apk-workspaces/ws-1/nested/hidden.ts": "hidden\n",
      });
      const selection = await discover(directory, CONTEXT_TASK);
      assert.ok(selection.files.includes("src/visible.ts"));
      assert.equal(selection.files.some((file) => file.startsWith(".apk-workspaces/")), false, `useGit=${useGit}: workspace context must stay hidden`);

      const explicit = await discover(directory, { ...CONTEXT_TASK, contextFiles: [".apk-workspaces/ws-1/nested/hidden.ts"] });
      assert.ok(explicit.files.includes(".apk-workspaces/ws-1/nested/hidden.ts"), "explicit required context remains available");
    } finally {
      await rm(directory, { force: true, recursive: true, maxRetries: 5, retryDelay: 20 });
    }
  }
});

test("configured contextExcludes remove additive candidates", async () => {
  await withTempRepo(async (directory) => {
    await writeFiles(directory, {
      ".agentic/config.json": JSON.stringify({ projectName: "Test", contextExcludes: ["src/generated"] }, null, 2),
      "src/generated/code.ts": "generated\n",
      "src/keep.ts": "keep\n",
    });

    const selection = await discover(directory, CONTEXT_TASK);
    assert.ok(selection.files.includes("src/keep.ts"));
    assert.equal(selection.files.includes("src/generated/code.ts"), false);
  });
});

test("configured context exclusions never drop explicitly required context", async () => {
  await withTempRepo(async (directory) => {
    await writeFiles(directory, {
      ".agentic/config.json": JSON.stringify({ projectName: "Test", contextExcludes: ["src/required.ts"] }, null, 2),
      "src/required.ts": "required\n",
    });

    const task: ProjectTask = { ...CONTEXT_TASK, contextFiles: ["src/required.ts"] };
    const selection = await discover(directory, task);
    assert.ok(selection.files.includes("src/required.ts"));
    assert.equal(selection.entries?.find((entry) => entry.path === "src/required.ts")?.tier, "required");
  });
});

test("context discovery excludes reconciliation and recovery journals as operational state", async () => {
  await withTempRepo(async (directory) => {
    await writeFiles(directory, {
      ".agentic/task-reconciliations.jsonl": "{\"actor\":\"operator\",\"reason\":\"secret\"}\n",
      ".agentic/task-recoveries.jsonl": "{\"actor\":\"operator\",\"reason\":\"secret\"}\n",
      ".agentic/evidence.jsonl": "{\"taskId\":\"0007\"}\n",
      "src/visible.ts": "visible\n",
    });
    const selection = await discover(directory, CONTEXT_TASK);
    assert.ok(selection.files.includes("src/visible.ts"));
    assert.equal(selection.files.some((file) => file.startsWith(".agentic/")), false);
  });
});

test("0613-0467 mixed repository uses metadata only and preserves exact tiers, ties and per-file rounding", async () => {
  await withTempRepo(async directory => {
    const files: Record<string, string> = {
      "AGENTS.md": "", "docs/architecture.md": "ab", "docs/decisions.md": "決定\r\n",
      "docs/project.md": "é🌗\r\n!", "docs/scope.md": "x\r\n", "docs/context-system.md": "hi",
      ".tasks/0007-context-task.md": "card\n", "ignored/explicit": "漢".repeat(19),
      "src/c.ts": "", "src/b.ts": "x", "src/a.ts": "abcde",
    };
    for (let i = 0; i < 384; i++) files[`other/${i}.txt`] = "small";
    await writeFiles(directory, { ...files, ".agentic/verify/hidden": "secret",
      ".apk-workspaces/w/.agentic/runs/private": "hidden", "ignored/other": "secret",
      ".gitignore": "ignored/\n", "state/.apk.lock": "lock", ".agentic/task-locks/x": "x" });
    await mkdir(join(directory, "media"));
    for (let i = 0; i < 128; i++) await writeFile(join(directory, "media", i + ".bin"), Buffer.alloc(65536, 255));
    const task = { ...CONTEXT_TASK, contextFiles: ["src\\c.ts", "ignored/explicit", "src/c.ts", "absent",
      ".agentic/verify/hidden", ".apk-workspaces/w/.agentic/runs/private", ".agentic/task-locks/x"] };
    const taskFile = ".tasks/0007-context-task.md";
    const options = { taskFile, taskDirectory: "state", excludePaths: [".gitignore", "ignored"] };
    const fileSizes = Object.fromEntries(Object.entries(files).map(([path, body]) => [path,
      Math.max(1, Math.ceil(Buffer.byteLength(body, "utf8") / 4))]));
    const expected = selectTaskContext(task, 3, { ...options, fileSizes, budget: 39, availableFiles: Object.keys(files) });
    const reads: string[] = [];
    const { readFile, open, lstat } = fsPromises;
    const stats = new Set<string>();
    fsPromises.readFile = ((...args: Parameters<typeof readFile>) => {
      reads.push(String(args[0])); return readFile(...args);
    }) as typeof readFile;
    fsPromises.open = ((...args: Parameters<typeof open>) => {
      reads.push(String(args[0])); return open(...args);
    }) as typeof open;
    fsPromises.lstat = ((...args: Parameters<typeof lstat>) => {
      stats.add(String(args[0])); return lstat(...args);
    }) as typeof lstat;
    syncBuiltinESMExports();
    try {
      const selected = await discover(directory, task, { ...options, budget: 39 });
      assert.deepEqual(selected, expected);
      assert.deepEqual(selected.files.filter(file => file.startsWith("src/")), ["src/c.ts", "src/a.ts", "src/b.ts"]);
      assert.equal(selected.entries?.find(row => row.path === "ignored/explicit")?.units, 15);
      assert.equal(selected.entries?.find(row => row.path === "absent")?.units, 2);
      assert.ok(!selected.files.some(file => file.includes("media/")));
      stats.clear();
      const overflow = await discover(directory, task, { ...options, budget: 1 });
      assert.equal(overflow.diagnostics?.[0].code, "required-over-budget");
      assert.deepEqual(overflow.entries, expected.entries?.filter(entry => entry.tier === "required"));
      assert.ok(!stats.has(join(directory, "media/0.bin")));
      const roomy = await discover(directory, task, { ...options, budget: 100_000 });
      assert.equal(roomy.entries?.find(row => row.path === "media/0.bin")?.units, 16384);
      for (const path of ["ignored/other", ".agentic/verify/hidden", "state/.apk.lock", ".agentic/task-locks/x"]) {
        assert.ok(!stats.has(join(directory, path)), path);
        assert.ok(!roomy.files.includes(path), path);
      }
      assert.deepEqual(reads, []);
    } finally {
      Object.assign(fsPromises, { readFile, open, lstat });
      syncBuiltinESMExports();
    }
  });
});

test("0613-0467 section selection reads only bounded regular text and sizing never follows links or opens a FIFO", async () => {
  await withTempRepo(async directory => {
    const heading = "## Read\r\n";
    await writeFiles(directory, { "ok.md": heading + "✓\r\n## Next\nout", "nul": heading + "x\0x",
      "large": heading + "a".repeat(1024 ** 2), "ignored": "## Nothing\n", "folder/file": "x" });
    await writeFile(join(directory, "bad"), Buffer.concat([Buffer.from(heading), Buffer.from([255, 254, 255])]));
    await fsPromises.symlink("ok.md", join(directory, "link"));
    const paths = ["ok.md", "nul", "large", "bad", "link", "folder", "missing"];
    if (process.platform !== "win32") {
      await execFileAsync("mkfifo", [join(directory, "pipe")]);
      paths.push("pipe");
    }
    const task = { ...CONTEXT_TASK, contextFiles: paths };
    const pack = await discover(directory, task, { budget: 300_000, availableFiles: ["alias", "folder/file"] });
    for (const path of paths) assert.ok(pack.files.includes(path), path);
    assert.equal(pack.entries?.find(row => row.path === "alias")?.units, 2);
    const discovered = await discover(directory, CONTEXT_TASK, { availableFiles: paths });
    assert.ok(!discovered.files.some(path => ["folder", "link", "pipe"].includes(path)));
    for (const path of ["link", "folder", "missing"]) {
      assert.equal(pack.entries?.find(row => row.path === path)?.units, Math.ceil(path.length / 4));
    }
    assert.equal(pack.entries?.find(row => row.path === "bad")?.units, 3);
    const opened: string[] = [];
    const original = fsPromises.open;
    fsPromises.open = ((...args: Parameters<typeof original>) => {
      opened.push(String(args[0])); return original(...args);
    }) as typeof original;
    syncBuiltinESMExports();
    try {
      const section = await buildTaskContextPack(directory, task, 3, { section: "Read" });
      assert.deepEqual(section.sections, { "ok.md": "✓" });
      assert.deepEqual(opened.sort(), ["bad", "nul", "ok.md"].map(name => join(directory, name)));
    } finally {
      fsPromises.open = original;
      syncBuiltinESMExports();
    }
  });
});

test("0613-0467 changed metadata and a newly present required path invalidate the selection", async () => {
  await withTempRepo(async directory => {
    const target = join(directory, "AGENTS.md");
    for (const initial of [undefined, "old"]) {
      if (initial) await writeFile(target, initial);
      const original = fsPromises.lstat;
      let fired = false;
      fsPromises.lstat = (async (...args: Parameters<typeof original>) => {
        if (!fired && args[0] === join(directory, "z")) {
          fired = true;
          await writeFile(target, "new content");
        }
        return original(...args);
      }) as typeof original;
      syncBuiltinESMExports();
      try {
        await assert.rejects(discover(directory, CONTEXT_TASK, { availableFiles: ["z"] }), /changed.*Retry/);
        assert.equal(fired, true);
      } finally {
        fsPromises.lstat = original;
        syncBuiltinESMExports();
      }
    }
  });
});

test("0613-0467 explicit child sources override discovery skips but never include runtime files", async () => {
  const { buildTaskPromptInputFromRepository } = await import("./prompt.js");
  await withTempRepo(async directory => {
    const source = ".apk-workspaces/w/src/build/compile.ts";
    const hidden = [".agentic/verify/log", ".apk-workspaces/nested/readme", ".git/config",
      ".tasks/archive/past.md", ".tasks/.apk.lock", "tmp/apk/log"].map(file => ".apk-workspaces/w/" + file);
    await writeFiles(directory, { [source]: "build\n", ...Object.fromEntries(hidden.map(file => [file, "runtime"])) });
    const task = { ...CONTEXT_TASK, contextFiles: [source, ...hidden] };
    for (const budget of [1, 100_000]) {
      const options = { budget, availableFiles: [source, ...hidden], excludePaths: [".apk-workspaces"] };
      const context = await discover(directory, task, options);
      const prompt = await buildTaskPromptInputFromRepository(directory, "codex", task, 3, options);
      assert.deepEqual(prompt.context.entries, context.entries);
      assert.deepEqual(context.entries?.filter(entry => entry.path.startsWith(".apk-workspaces/")), [
        { path: source, tier: "required", reason: "explicit task context", units: 2 },
      ]);
    }
  });
});

test("0613-0468 worker context charges governance once, projects the claim and separates new outputs", async () => {
  const { workerContextInputs } = await import("./context.js");
  await withTempRepo(async directory => {
    const taskFile = ".tasks/0007-context-task.md";
    const decisions = "docs/decisions.md";
    const input = "src/input.ts";
    const plannedTask = "doing".repeat(10);
    const task = { ...CONTEXT_TASK, dependsOn: ["0002"], contextFiles: [input, "src\\input.ts"],
      allowedFiles: ["src/future.ts", input, "src/*.ts"] };
    await writeFiles(directory, { [taskFile]: "todo", [input]: "🌗\r\n", [decisions]: "x".repeat(45679),
      ".tasks/0002-dependency.md": "dependency", ".tasks/.apk.lock": "active", ".agentic/task-locks/x": "active" });
    const base = { taskFile, plannedTask, budget: 20000 };
    const full = await workerContextInputs(directory, task, 3, base);
    assert.deepEqual(full.outputs, ["src/future.ts"]);
    assert.ok(!full.context.files.includes("src/future.ts"));
    assert.deepEqual(full.entries.filter(row => row.path === decisions).map(row => row.units), [11420]);
    assert.deepEqual(full.entries.filter(row => row.path === input).map(row => row.units), [2]);
    assert.equal(full.entries.find(row => row.path === taskFile)?.units, 13);
    assert.equal(full.entries.find(row => row.path.includes("0002-"))?.reason, "declared dependency");
    assert.equal(full.estimatedUnits, full.entries.reduce((sum, entry) => sum + entry.units, 0));
    const overflow = await workerContextInputs(directory, task, 3, { ...base, budget: 100 });
    assert.deepEqual(overflow.entries, full.entries.filter(entry => entry.tier === "required"));
    assert.equal(overflow.context.diagnostics?.[0].requiredUnits, overflow.estimatedUnits);
    const repeated = await workerContextInputs(directory, { ...task, contextFiles: [...task.contextFiles, decisions, decisions] }, 3, base);
    assert.equal(repeated.estimatedUnits, full.estimatedUnits);
    const legacy = await workerContextInputs(directory, task, 3, { taskFile, plannedTask });
    assert.deepEqual(legacy.context, selectTaskContext(task, 3, { taskFile, includeModeGuidance: true }));
    assert.equal(legacy.entries.find(row => row.path === "src/future.ts")?.units, 0);
  });
});
