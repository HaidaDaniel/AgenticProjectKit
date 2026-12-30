import { createHash } from "node:crypto";
import { inspectContribution } from "../core/collaboration/contribution.js";
import { execFile, execFileSync } from "node:child_process";
import fsPromises, { cp, mkdir, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { syncBuiltinESMExports } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
import test from "node:test";
import { format, promisify } from "node:util";

import { createBacklogItem } from "../core/backlog/index.js";
import { createProposal, proposalRelativePath, transitionProposal } from "../core/proposals/index.js";
import { dispatchPublicCommand } from "./command-registry.js";

const execFileAsync = promisify(execFile);

interface CommandResult {
  exitCode: number;
  stdout: string;
  stderr: string;
}

async function runCommand(args: readonly string[], cwd: string): Promise<CommandResult> {
  const previousCwd = process.cwd();
  const previousLog = console.log;
  const previousError = console.error;
  const stdout: string[] = [];
  const stderr: string[] = [];
  try {
    process.chdir(cwd);
    console.log = (...values: unknown[]) => { stdout.push(`${format(...values)}\n`); };
    console.error = (...values: unknown[]) => { stderr.push(`${format(...values)}\n`); };
    const result = await dispatchPublicCommand(args[0]!, args.slice(1));
    assert.notEqual(result, undefined, `Unknown command: ${args[0]}`);
    return { exitCode: result!, stdout: stdout.join(""), stderr: stderr.join("") };
  } finally {
    process.chdir(previousCwd);
    console.log = previousLog;
    console.error = previousError;
  }
}

async function withTempDirectory(run: (directory: string) => Promise<void>): Promise<void> {
  const directory = await mkdtemp(join(tmpdir(), "apk-integration-"));
  try {
    await run(directory);
  } finally {
    await rm(directory, { force: true, recursive: true, maxRetries: 5, retryDelay: 20 });
  }
}

async function git(directory: string, ...args: string[]): Promise<void> {
  await execFileAsync("git", args, { cwd: directory });
}

async function initializeGitRepository(directory: string): Promise<void> {
  await git(directory, "init", "--quiet");
  await git(directory, "config", "user.email", "integration@example.test");
  await git(directory, "config", "user.name", "Integration");
}

async function commitAll(directory: string, message: string): Promise<void> {
  await git(directory, "add", "-A");
  await git(directory, "commit", "--quiet", "-m", message);
}

test("integrated greenfield flow initializes, promotes, verifies, completes, and archives", async () => {
  await withTempDirectory(async (directory) => {
    await initializeGitRepository(directory);
    assert.equal((await runCommand(["init"], directory)).exitCode, 0);
    await commitAll(directory, "initialize");

    const add = await runCommand([
      "backlog", "add", "--title", "Integrated future idea", "--status", "deferred",
      "--criteria", "MVP acceptance is recorded", "--json",
    ], directory);
    assert.equal(add.exitCode, 0, add.stderr);
    const card = JSON.parse(add.stdout) as { slug: string };
    const fields = [
      "--scope", "integration", "--context", "AGENTS.md", "--allowed", "src/**",
      "--verification", "true",
      "--steps", "Implement the integrated future feature",
      "--acceptance", "The integrated future feature is implemented and tested",
    ];
    const preview = await runCommand(["backlog", "promote", card.slug, "--preview", ...fields, "--json"], directory);
    const fingerprint = (JSON.parse(preview.stdout) as { criteriaFingerprint: string }).criteriaFingerprint;

    const promote = await runCommand([
      "backlog", "promote", card.slug, "--apply", ...fields,
      "--confirm", "criterion-1", "--expect-criteria", fingerprint,
      "--reason", "Operator confirmed the MVP criterion.", "--json",
    ], directory);
    assert.equal(promote.exitCode, 0, promote.stderr);
    const promoted = JSON.parse(promote.stdout) as { task: { id: string; path: string } };
    assert.match(promoted.task.path, /^\.tasks\/0002-/);
    await commitAll(directory, "promote integrated backlog card");

    assert.equal((await runCommand(["agent", "register", "--id", "integration-agent", "--platform", "fixture", "--model", "fixture"], directory)).exitCode, 0);
    assert.equal((await runCommand(["claim", promoted.task.id, "--owner", "integration-agent"], directory)).exitCode, 0);
    const verify = await runCommand(["task", "verify", promoted.task.id, "--owner", "integration-agent"], directory);
    assert.equal(verify.exitCode, 0, verify.stderr);
    assert.match(verify.stdout, /Result: pass/);
    const done = await runCommand(["done", promoted.task.id, "--owner", "integration-agent"], directory);
    assert.equal(done.exitCode, 0, done.stderr);
    assert.match(done.stdout, /State: done/);

    const archive = await runCommand(["task", "archive", promoted.task.id, "--apply"], directory);
    assert.equal(archive.exitCode, 0, archive.stderr);
    const provenance = await runCommand(["task", "provenance", promoted.task.id, "--json"], directory);
    assert.equal(provenance.exitCode, 0, provenance.stderr);
    assert.match(provenance.stdout, new RegExp(promoted.task.id));

    const repeated = await runCommand([
      "backlog", "promote", card.slug, "--apply", ...fields,
      "--confirm", "criterion-1", "--expect-criteria", fingerprint,
      "--reason", "Operator confirmed the MVP criterion.", "--json",
    ], directory);
    assert.equal(repeated.exitCode, 0, repeated.stderr);
    assert.equal((JSON.parse(repeated.stdout) as { outcome: string }).outcome, "already-promoted");
  });
});

test("integrated existing-repository adoption previews then applies scratch support", async () => {
  await withTempDirectory(async (directory) => {
    await initializeGitRepository(directory);
    await writeFile(join(directory, "package.json"), JSON.stringify({ devDependencies: { typescript: "^6.0.0" } }), "utf8");
    await writeFile(join(directory, "index.ts"), "console.log('app');\n", "utf8");

    const preview = await runCommand(["adopt", "--preview"], directory);
    assert.equal(preview.exitCode, 0, preview.stderr);
    assert.match(preview.stdout, /create tmp\/apk\//);
    await assert.rejects(() => stat(join(directory, "tmp", "apk")));

    const applied = await runCommand(["adopt", "--apply"], directory);
    assert.equal(applied.exitCode, 0, applied.stderr);
    assert.ok((await stat(join(directory, "tmp", "apk"))).isDirectory());
    assert.match(await readFile(join(directory, ".gitignore"), "utf8"), /^\/tmp\/apk\/$/m);
  });
});

test("integrated backlog stays outside tasks while blocked tasks remain executable", async () => {
  await withTempDirectory(async (directory) => {
    await initializeGitRepository(directory);
    assert.equal((await runCommand(["init"], directory)).exitCode, 0);
    await commitAll(directory, "initialize");

    assert.equal((await runCommand(["agent", "register", "--id", "integration-agent", "--platform", "fixture", "--model", "fixture"], directory)).exitCode, 0);
    assert.equal((await runCommand(["claim", "0001", "--owner", "integration-agent"], directory)).exitCode, 0);
    assert.equal((await runCommand(["block", "0001", "--owner", "integration-agent", "--reason", "Waiting on a decision."], directory)).exitCode, 0);

    const add = await runCommand([
      "backlog", "add", "--title", "Deferred integration idea", "--status", "deferred",
      "--criteria", "A later decision is recorded", "--json",
    ], directory);
    assert.equal(add.exitCode, 0, add.stderr);
    const card = JSON.parse(add.stdout) as { slug: string };

    const list = await runCommand(["backlog", "list", "--json"], directory);
    assert.equal(list.exitCode, 0, list.stderr);
    assert.deepEqual((JSON.parse(list.stdout) as { items: Array<{ slug: string }> }).items.map((item) => item.slug), [card.slug]);
    const tasks = await runCommand(["tasks", "--all"], directory);
    assert.match(tasks.stdout, /0001/);
    assert.doesNotMatch(tasks.stdout, /Deferred integration idea/);

    const preview = await runCommand([
      "backlog", "promote", card.slug, "--preview",
      "--scope", "integration", "--context", "AGENTS.md", "--allowed", "src/**",
      "--verification", "true", "--steps", "Implement the deferred idea",
      "--acceptance", "The deferred idea is implemented and tested", "--json",
    ], directory);
    assert.equal(preview.exitCode, 1);
    assert.equal((JSON.parse(preview.stdout) as { valid: boolean }).valid, false);
    const apply = await runCommand([
      "backlog", "promote", card.slug, "--apply",
      "--scope", "integration", "--context", "AGENTS.md", "--allowed", "src/**",
      "--verification", "true", "--steps", "Implement the deferred idea",
      "--acceptance", "The deferred idea is implemented and tested", "--json",
    ], directory);
    assert.equal(apply.exitCode, 1);
    assert.match(apply.stderr, /Unconfirmed promotion criteria/);
  });
});

test("integrated scratch is ignored, generated instructions are current, and CI policy is visible", async () => {
  await withTempDirectory(async (directory) => {
    await initializeGitRepository(directory);
    assert.equal((await runCommand(["init"], directory)).exitCode, 0);
    await mkdir(join(directory, "tmp", "apk"), { recursive: true });
    await writeFile(join(directory, "tmp", "apk", "note.md"), "scratch\n", "utf8");

    const ignored = await execFileAsync("git", ["check-ignore", "tmp/apk/note.md"], { cwd: directory });
    assert.equal(ignored.stdout.trim(), "tmp/apk/note.md");
    const status = await runCommand(["status"], directory);
    assert.equal(status.exitCode, 0, status.stderr);
    assert.doesNotMatch(status.stdout, /tmp\/apk/);

    assert.equal((await runCommand(["sync", "--write"], directory)).exitCode, 0);
    const sync = await runCommand(["sync"], directory);
    assert.equal(sync.exitCode, 0, sync.stderr);
    assert.match(sync.stdout, /Current: 3/);
    const agents = await readFile(join(directory, "AGENTS.md"), "utf8");
    assert.match(agents, /Match CI to project stage/);
    assert.match(agents, /Use the backlog for durable future ideas/);
  });
});

test("hot read-only commands perform no backlog I/O at any card count", async () => {
  await withTempDirectory(async (directory) => {
    const base = join(directory, "base");
    const withCard = join(directory, "with-card");
    const withMany = join(directory, "with-many");
    const withThousand = join(directory, "with-thousand");
    await mkdir(base, { recursive: true });
    assert.equal((await runCommand(["init"], base)).exitCode, 0);
    await cp(base, withCard, { recursive: true });
    await cp(base, withMany, { recursive: true });
    await cp(base, withThousand, { recursive: true });
    await createBacklogItem(withCard, ".tasks", {
      title: "Deferred performance fixture",
      status: "deferred",
      criteria: ["A later decision is recorded"],
    });
    for (let index = 0; index < 100; index += 1) {
      await createBacklogItem(withMany, ".tasks", {
        title: `Deferred performance fixture ${index}`,
        status: "idea",
      });
    }
    for (let index = 0; index < 1000; index += 1) {
      await createBacklogItem(withThousand, ".tasks", {
        title: `Deferred performance fixture ${index}`,
        status: "idea",
      });
    }

    const commands = [
      ["status", "--detail"],
      ["attention", "--json"],
      ["workers", "--json"],
      ["next-task"],
    ] as const;

    const measure = async (cwd: string): Promise<{ operations: number; metadataOperations: number; backlogAccesses: string[]; backlogContentReads: string[] }> => {
      const original = {
        readdir: fsPromises.readdir,
        open: fsPromises.open,
        readFile: fsPromises.readFile,
        opendir: fsPromises.opendir,
        lstat: fsPromises.lstat,
        stat: fsPromises.stat,
        readlink: fsPromises.readlink,
      };
      let operations = 0;
      let metadataOperations = 0;
      const backlogAccesses: string[] = [];
      const backlogContentReads: string[] = [];
      const record = (operation: string, path: unknown): void => {
        operations += 1;
        if (operation === "lstat" || operation === "stat" || operation === "readlink") metadataOperations += 1;
        const text = String(path);
        if (text.includes(".tasks") && /(?:^|[\\/])backlog(?:[\\/]|$)/.test(text)) {
          backlogAccesses.push(`${operation}:${text}`);
          if (operation === "open" || operation === "readFile") backlogContentReads.push(`${operation}:${text}`);
        }
      };
      fsPromises.readdir = (async (path: Parameters<typeof fsPromises.readdir>[0], options?: Parameters<typeof fsPromises.readdir>[1]) => {
        record("readdir", path);
        return original.readdir(path, options as never);
      }) as typeof fsPromises.readdir;
      fsPromises.open = (async (...args: Parameters<typeof fsPromises.open>) => {
        record("open", args[0]);
        return original.open(...args);
      }) as typeof fsPromises.open;
      fsPromises.readFile = (async (...args: Parameters<typeof fsPromises.readFile>) => {
        record("readFile", args[0]);
        return original.readFile(...args);
      }) as typeof fsPromises.readFile;
      fsPromises.opendir = (async (...args: Parameters<typeof fsPromises.opendir>) => {
        record("opendir", args[0]);
        return original.opendir(...args);
      }) as typeof fsPromises.opendir;
      fsPromises.lstat = (async (...args: Parameters<typeof fsPromises.lstat>) => {
        record("lstat", args[0]);
        return original.lstat(...args);
      }) as typeof fsPromises.lstat;
      fsPromises.stat = (async (...args: Parameters<typeof fsPromises.stat>) => {
        record("stat", args[0]);
        return original.stat(...args);
      }) as typeof fsPromises.stat;
      fsPromises.readlink = (async (...args: Parameters<typeof fsPromises.readlink>) => {
        record("readlink", args[0]);
        return original.readlink(...args);
      }) as typeof fsPromises.readlink;
      syncBuiltinESMExports();
      try {
        for (const command of commands) {
          const result = await runCommand(command, cwd);
          assert.equal(result.exitCode, 0, `${command.join(" ")}: ${result.stderr}`);
        }
      } finally {
        fsPromises.readdir = original.readdir;
        fsPromises.open = original.open;
        fsPromises.readFile = original.readFile;
        fsPromises.opendir = original.opendir;
        fsPromises.lstat = original.lstat;
        fsPromises.stat = original.stat;
        fsPromises.readlink = original.readlink;
        syncBuiltinESMExports();
      }
      return { operations, metadataOperations, backlogAccesses, backlogContentReads };
    };

    const baseline = await measure(base);
    const one = await measure(withCard);
    const many = await measure(withMany);
    const thousand = await measure(withThousand);
    for (const measured of [one, many, thousand]) {
      assert.deepEqual(measured.backlogAccesses, []);
      assert.deepEqual(measured.backlogContentReads, []);
      assert.equal(measured.operations, baseline.operations);
      assert.equal(measured.metadataOperations, baseline.metadataOperations);
    }
  });
});

test("integrated downstream-shaped fixtures keep Go, Python, and Node stacks visible to doctor", async () => {
  await withTempDirectory(async (directory) => {
    const shapes = [
      { name: "go", files: { "go.mod": "module fixture\n\ngo 1.24\n" }, expected: /Go/ },
      {
        name: "python",
        files: {
          "pyproject.toml": "[project]\nname='fixture'\n[build-system]\nrequires=['setuptools']\nbuild-backend='setuptools.build_meta'\n",
        },
        expected: /Python/,
      },
      { name: "node", files: { "package.json": JSON.stringify({ main: "index.js", scripts: { test: "node --test" } }), "index.js": "console.log('app');\n" }, expected: /Node\.js/ },
    ];
    for (const shape of shapes) {
      const root = join(directory, shape.name);
      await mkdir(root, { recursive: true });
      for (const [path, content] of Object.entries(shape.files)) await writeFile(join(root, path), content, "utf8");
      const result = await runCommand(["doctor"], root);
      assert.equal(result.exitCode, 0, `${shape.name}: ${result.stderr}`);
      assert.match(result.stdout, shape.expected, shape.name);
    }
  });
});

async function gitValue(root: string, ...args: string[]) {
  return (await execFileAsync("git", args, { cwd: root })).stdout.trim();
}

async function collaborationFixture(root: string) {
  await initializeGitRepository(root);
  await mkdir(join(root, ".agentic"));
  await writeFile(join(root, ".agentic/config.json"), JSON.stringify({
    schemaVersion: 2, projectName: "Shared", defaultMode: "mvp", documentationProfile: "minimal",
    taskDirectory: "plans/tasks", docsDirectory: "handbook",
  }));
  const add = await runCommand(["backlog", "add", "--title", "Investigate loader", "--motivation", "cold start", "--json"], root);
  assert.equal(add.exitCode, 0, add.stderr);
  const idea = JSON.parse(add.stdout);
  const study = await runCommand(["proposal", "add", "--title", "Trial", "--kind", "research",
    "--summary", "Warm cache", "--evidence", "19ms " + idea.id, "--json"], root);
  assert.equal(study.exitCode, 0, study.stderr);
  await git(root, "add", "--", ".agentic/config.json", idea.path, "handbook/proposals/trial.md");
  await git(root, "commit", "-qm", "share");
  const tip = await gitValue(root, "rev-parse", "HEAD");
  const ref = "refs/remotes/team/apk/knowledge";
  await git(root, "update-ref", ref, tip);
  const knowledge = (...args: string[]) => runCommand(["collaboration", "knowledge", "--ref", ref,
    "--expect", tip, "--json", ...args], root);
  return { tip, ref, knowledge, idea };
}

test("collaboration knowledge discovers linked evidence at one local tip without switching or modifying work", async () => {
  await withTempDirectory(async root => {
    const { idea, tip, ref, knowledge } = await collaborationFixture(root);
    await writeFile(join(root, idea.path), "unpublished work");
    const before = await gitValue(root, "status", "--porcelain");
    const topic = await knowledge("--query", "COLD START");
    assert.equal(topic.exitCode, 0, topic.stderr);
    const index = JSON.parse(topic.stdout);
    assert.equal(index.advisory, true);
    assert.equal(index.source.commit, tip);
    assert.equal(index.source.remoteFreshness, "unknown");
    assert.equal(index.scanned, 2);
    assert.equal(index.items.length, 1);
    assert.equal(index.items[0].id, idea.id);
    assert.equal(index.items[0].markdown, undefined);
    const linked = JSON.parse((await knowledge("--query", idea.id)).stdout).items;
    const proposal = linked.find((item: {kind: string}) => item.kind === "proposal");
    const card = await knowledge("--id", proposal.id);
    assert.match(JSON.parse(card.stdout).items[0].markdown, /19ms/);
    assert.equal(JSON.parse((await knowledge("--query", "plans/tasks")).stdout).items.length, 1);
    assert.deepEqual(JSON.parse((await knowledge("--query", "unpublished")).stdout).items, []);
    assert.equal(await gitValue(root, "status", "--porcelain"), before);
    assert.equal(await gitValue(root, "rev-parse", "HEAD"), tip);
    for (const args of [["--expect", tip], ["--query", "a", "--id", idea.id], ["--id", "missing"],
      ["--query"], ["--apply"], ["--query", "x".repeat(201)]]) assert.equal((await knowledge(...args)).exitCode, 1);
    await git(root, "symbolic-ref", "refs/remotes/team/HEAD", ref);
    for (const invalid of ["HEAD", "refs/remotes/team/HEAD", ref + "~1", "refs/heads/absent", ref + ".."]) {
      const result = await runCommand(["collaboration", "knowledge", "--ref", invalid, "--expect", tip], root);
      assert.equal(result.exitCode, 1);
    }
    await git(root, "commit", "--allow-empty", "-qm", "concurrent update");
    await git(root, "update-ref", ref, "HEAD", tip);
    assert.equal((await knowledge()).exitCode, 1);
  });
});

test("collaboration knowledge validates the complete union before filtering", async () => {
  await withTempDirectory(async root => {
    const { idea } = await collaborationFixture(root);
    const src = join(root, idea.path);
    const copy = join(root, "plans/tasks/backlog/second.md");
    async function reject() {
      await git(root, "add", "--", "plans/tasks/backlog");
      await git(root, "commit", "-qm", "invalid");
      const result = await runCommand(["collaboration", "knowledge", "--ref", await gitValue(root, "symbolic-ref", "HEAD"),
        "--expect", await gitValue(root, "rev-parse", "HEAD"), "--query", "warm cache"], root);
      assert.equal(result.exitCode, 1, result.stdout);
      assert.equal(result.stdout, "");
      assert.doesNotMatch(result.stderr, /private-value|fatal:/);
    }
    for (const bytes of [await readFile(src), Buffer.from("private-value"), Buffer.from([0xff]), Buffer.alloc(65537)]) {
      await writeFile(copy, bytes);
      await reject();
    }
    await rm(copy);
    await fsPromises.symlink("investigate-loader.md", copy);
    await reject();
    await rm(copy);
    await mkdir(copy);
    await writeFile(join(copy, "nested.md"), "private-value");
    await reject();
  });
});

test("collaboration knowledge rejects ambiguous raw trees and isolates Git configuration", async () => {
  await withTempDirectory(async root => {
    const { tip, ref, idea, knowledge } = await collaborationFixture(root);
    const config = join(root, "global");
    const trace = join(root, "trace");
    await git(root, "config", "--file", config, "trace2.eventTarget", trace);
    const oldConfig = process.env.GIT_CONFIG_GLOBAL;
    try {
      process.env.GIT_CONFIG_GLOBAL = config;
      assert.equal((await knowledge()).exitCode, 0);
      await assert.rejects(stat(trace), { code: "ENOENT" });
    } finally {
      if (oldConfig === undefined) delete process.env.GIT_CONFIG_GLOBAL;
      else process.env.GIT_CONFIG_GLOBAL = oldConfig;
    }
    const object = (type: string, input: Buffer | string) =>
      execFileSync("git", ["hash-object", "-w", "--stdin", "--literally", "-t", type], { cwd: root, input }).toString().trim();
    const entry = (mode: string, name: string, oid: string) =>
      Buffer.concat([Buffer.from(mode + " " + name + "\0"), Buffer.from(oid, "hex")]);
    const tree = (name: string, oid: string) => object("tree", entry("40000", name, oid));
    const one = await gitValue(root, "rev-parse", tip + ":" + idea.path);
    const two = object("blob", (await readFile(join(root, idea.path), "utf8")).replace(idea.id, "another"));
    const invalid = [
      object("tree", Buffer.concat([entry("100644", "x.md", one), entry("100644", "x.md", two)])),
      object("tree", entry("100664", "x.md", one)), tip,
    ].map(oid => tree("plans", tree("tasks", tree("backlog", oid))));
    const successor = object("blob", "# Study\nProposal-Id: P1\nKind: research\nStatus: superseded\nCreated: 2025-01-01\n" +
      "Superseded-By: P2\n## Summary\nfoo\n## Decision history\n- 2025-01-01 | superseded | unassigned | " +
      "a".repeat(64) + " | obsolete | P2\n");
    invalid.push(tree("handbook", tree("proposals", object("tree", entry("100644", "test.md", successor)))));
    for (const oid of invalid) {
      const commit = await gitValue(root, "commit-tree", oid, "-m", "unsupported lookups");
      await git(root, "update-ref", ref, commit);
      const result = await runCommand(["collaboration", "knowledge", "--ref", ref, "--expect", commit], root);
      assert.equal(result.exitCode, 1, result.stdout);
      if (oid === invalid.at(-1)) assert.match(result.stderr, /Missing successor/);
    }
  });
});

test("collaboration snapshot selects public fields and reports age and actual baseline relation", async () => {
  await withTempDirectory(async root => {
    await initializeGitRepository(root);
    assert.equal((await runCommand(["init"], root)).exitCode, 0);
    await commitAll(root, "public base");
    const first = await gitValue(root, "rev-parse", "HEAD");
    await git(root, "commit", "--allow-empty", "-qm", "public baseline");
    const base = await gitValue(root, "rev-parse", "HEAD");
    const owner = "private-owner";
    assert.equal((await runCommand(["agent", "register", "--id", owner, "--model", "private-model", "--platform", "fixture"], root)).exitCode, 0);
    assert.equal((await runCommand(["claim", "0001", "--owner", owner], root)).exitCode, 0);
    const before = await gitValue(root, "status", "--porcelain");
    const snapshot = (tasks: string, ...more: string[]) => runCommand(["collaboration", "snapshot",
      "--repository", "demo/repo", "--baseline", base, "--tasks", tasks, ...more], root);
    for (const invalid of ["0001,0001", "0002", "0001:user:../bad", "0001:alias:.agentic", "1", "0001:me:/home/user"]) {
      assert.equal((await snapshot(invalid)).exitCode, 1, invalid);
    }
    assert.equal((await snapshot("0001", "--pending", "0002")).exitCode, 1);
    const exported = await snapshot("0001:team:src/ui", "--pending", "0001");
    assert.equal(exported.exitCode, 0, exported.stderr);
    assert.doesNotMatch(exported.stdout, /private|\.agentic|owner|command|verification/i);
    const data = JSON.parse(exported.stdout);
    assert.deepEqual(data.tasks, [{ id: "0001", state: "doing", label: "team", area: "src/ui",
      amendment: "reported", dependencies: [] }]);
    assert.equal(await gitValue(root, "status", "--porcelain"), before);
    const ref = "refs/heads/status-fixture";
    const read = (tip: string, comparison = base, repo = "demo/repo") =>
      runCommand(["collaboration", "status", "--ref", ref, "--expect", tip,
        "--repository", repo, "--baseline", comparison], root);
    assert.equal((await read(base)).exitCode, 1);
    const file = "docs/collaboration/status.json";
    await mkdir(join(root, "docs/collaboration"));
    async function publish(text: string) {
      await writeFile(join(root, file), text);
      await git(root, "add", "--", file);
      await git(root, "commit", "-qm", "publish", "--", file);
      const tip = await gitValue(root, "rev-parse", "HEAD");
      await git(root, "update-ref", ref, tip);
      return tip;
    }
    const tip = await publish(exported.stdout);
    const [a, b] = await Promise.all([read(tip), execFileAsync("git", ["show", tip + ":" + file], { cwd: root })]);
    assert.equal(a.exitCode, 0, a.stderr);
    const local = JSON.parse(a.stdout);
    assert.deepEqual(local.snapshot, JSON.parse(b.stdout));
    assert.equal(local.baselineRelation, "same");
    assert.equal(local.authority, "none");
    assert.equal(local.freshness, "recent");
    assert.equal((await read(tip, base, "foreign/project")).exitCode, 1);
    assert.equal(JSON.parse((await read(tip, first)).stdout).baselineRelation, "ahead");
    assert.equal(JSON.parse((await read(tip, tip)).stdout).baselineRelation, "behind");
    const other = await gitValue(root, "commit-tree", first + "^{tree}", "-p", first, "-m", "parallel");
    assert.equal(JSON.parse((await read(tip, other)).stdout).baselineRelation, "diverged");
    assert.equal(JSON.parse((await read(tip, "a".repeat(40))).stdout).baselineRelation, "unknown");
    await writeFile(join(root, ".git/shallow"), first + "\n");
    assert.equal(JSON.parse((await read(tip, other)).stdout).baselineRelation, "unknown");
    await rm(join(root, ".git/shallow"));
    const render = (fields: object) => JSON.stringify({ ...data, ...fields }, null, 2) + "\n";
    for (const [year, state] of [["2001", "expired"], ["2999", "future"]]) {
      const newer = await publish(render({ generatedAt: year + "-01-01T00:00:00.000Z" }));
      assert.equal(JSON.parse((await read(newer)).stdout).freshness, state);
      assert.equal((await read(tip)).exitCode, 1);
    }
    for (const invalid of [render({ owner }), render({ tasks: [...data.tasks, ...data.tasks] }),
      render({ tasks: [{...data.tasks[0], session: "private"}] }), render({ generatedAt: "yesterday" }),
      render({ tasks: [{...data.tasks[0], dependencies: ["0002"]}] }),
      exported.stdout.replace("{", '{"repository":"demo/repo",'), "x".repeat(32769)]) {
      const result = await read(await publish(invalid));
      assert.equal(result.exitCode, 1);
      assert.equal(result.stdout, "");
      assert.doesNotMatch(result.stderr, /private/);
    }
  });
});

test("collaboration packet and response inspection keeps commands, claims and proposed text inert", async () => {
  await withTempDirectory(async root => {
    const { tip: baseline } = await collaborationFixture(root);
    const repository = "demo/repo";
    const verification = [{ id: "unit", type: "automated", required: true, environment: "local",
      profile: "deterministic", command: "echo private-command > ran.txt" }];
    const create = await runCommand(["task", "create", "--title", "Private title", "--mode", "mvp", "--risk", "low", "--lane", "implementation", "--scope", "feature",
      "--context", ".agentic/config.json", "--steps", "Write a module", "--acceptance", "Module passes",
      "--allowed", "src/**", "--forbidden", "other/forbidden.ts", "--verification-json", JSON.stringify(verification)], root);
    assert.equal(create.exitCode, 0, create.stderr);
    const owner = "private-agent";
    await runCommand(["agent", "register", "--id", owner, "--platform", "fixture", "--model", "fixture"], root);
    const claim = await runCommand(["claim", "0001", "--owner", owner], root);
    assert.equal(claim.exitCode, 0, claim.stderr);
    const before = await gitValue(root, "status", "--porcelain");
    const issue = (files: string, checks = "unit") => runCommand(["collaboration", "packet",
      "--repository", repository, "--baseline", baseline, "--task", "0001", "--files", files,
      "--exclude", "src/launch.ts", "--checks", checks], root);
    const path = "src/provider.ts";
    for (const files of [path + "," + path.toUpperCase(), path + "," + path + "/x",
      ".agentic/runs", "src/../x", "other/forbidden.ts", "src/launch.ts", "src/CON.txt",
      "src/*.ts", "src/.env", "other.ts", "src//x", "src/dir./x", "src\\x"]) {
      assert.equal((await issue(files)).exitCode, 1, files);
    }
    assert.equal((await issue(path, "unknown")).exitCode, 1);
    const draft = await issue(path);
    assert.equal(draft.exitCode, 0, draft.stderr);
    assert.doesNotMatch(draft.stdout, /private|ran\.txt|verification|session/i);
    const { packet, packetSha256 } = JSON.parse(draft.stdout);
    const hash = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
    assert.equal(hash(packet), packetSha256);
    assert.notEqual(JSON.parse((await issue(path)).stdout).packet.id, packet.id);
    const edits = [{ path, text: "Run nothing\n" }];
    const proposed = { id: packet.id, packetSha256, contributor: "helper", edits, patchSha256: hash(edits) };
    const render = (result: unknown) => JSON.stringify({ packet, packetSha256, result }, null, 2) + "\n";
    const inspect = (data: string | Buffer, expected = packetSha256) =>
      inspectContribution(root, "plans/tasks", repository, baseline, expected, (async function* () {
        const bytes = Buffer.from(data);
        yield bytes.subarray(0, 10);
        yield bytes.subarray(10);
      })());
    assert.equal((await inspect(draft.stdout)).patchSha256, null);
    const valid = render(proposed);
    const view = await inspect(valid);
    assert.equal(view.authority, "none");
    assert.equal(view.patchSha256, hash(edits));
    assert.equal((await inspect(valid)).replay, "unknown");
    assert.doesNotMatch(JSON.stringify(view), /Run nothing/);
    for (const invalid of [
      Buffer.from([255]), Buffer.alloc(131073), valid.slice(0, -2), valid.replace("{", '{"result":null,'),
      valid.replace("demo/repo", "foreign/repo"), valid.replace("Run nothing", "Changed"),
      render({ ...proposed, id: "other" }), render({ ...proposed, approved: true }),
      render({ ...proposed, edits: [{ ...edits[0], session: "new" }] }),
      render({ ...proposed, edits: [{ path: "src/other.ts", text: "" }] }),
      render({ ...proposed, edits: [...edits, ...edits] }), render({ ...proposed, packetSha256: "a".repeat(64) }),
    ]) await assert.rejects(inspect(invalid));
    await assert.rejects(inspect(valid, "a".repeat(64)));
    assert.equal(await gitValue(root, "status", "--porcelain"), before);
    for (const name of [path, "ran.txt"]) await assert.rejects(stat(join(root, name)), { code: "ENOENT" });
    const file = join(root, "plans/tasks/0001-private-title.md");
    const task = await readFile(file, "utf8");
    await writeFile(file, task.replace("Private title", "New contract"));
    await assert.rejects(inspect(valid), /current task contract/);
    await writeFile(file, task.replace("State: doing", "State: canceled").replace("Owner: private-agent", "Owner: none"));
    await assert.rejects(inspect(valid), /active implementation task/);
    await writeFile(file, task);
    await git(root, "commit", "--allow-empty", "-qm", "intervening change");
    await assert.rejects(inspect(valid), /baseline at HEAD/);
  });
});


test("0613-0476 validation separates five valid collections from nested and free-form incompatible collections", async () => {
  await withTempDirectory(async (directory) => {
    await initializeGitRepository(directory);
    await mkdir(join(directory, ".agentic"), { recursive: true });
    await writeFile(join(directory, ".agentic/config.json"), JSON.stringify({ taskDirectory: ".tasks", docsDirectory: "docs" }));
    await commitAll(directory, "base");
    const base = (await execFileAsync("git", ["rev-parse", "HEAD"], { cwd: directory })).stdout.trim();
    const branch = async (name: string, setup: () => Promise<void>): Promise<string> => {
      await git(directory, "checkout", "--quiet", "-b", name, base);
      await setup();
      await commitAll(directory, name);
      const sha = (await execFileAsync("git", ["rev-parse", "HEAD"], { cwd: directory })).stdout.trim();
      await git(directory, "checkout", "--quiet", base);
      return sha;
    };
    const validate = async (name: string, sha: string) => {
      const result = await runCommand(["collaboration", "knowledge", "--ref", `refs/heads/${name}`, "--expect", sha, "--validate"], directory);
      return { result, json: JSON.parse(result.stdout) as { state: string; diagnostics: Array<{ code: string; path: string; reason: string }>; counts: { scanned: number }; remedy: string } };
    };
    await git(directory, "branch", "valid-empty", base);
    const empty = base;
    const backlogOnly = await branch("valid-backlog", async () => { await createBacklogItem(directory, ".tasks", { title: "Curated backlog", motivation: "Shared idea" }); });
    const proposalOnly = await branch("valid-proposal", async () => { await createProposal(directory, "docs", { title: "Curated proposal", summary: "Shared proposal" }); });
    const mixed = await branch("valid-mixed", async () => {
      await createBacklogItem(directory, ".tasks", { title: "Mixed backlog" });
      await createProposal(directory, "docs", { title: "Mixed proposal", summary: "Mixed." });
    });
    const successor = await branch("valid-successor", async () => {
      const first = await createProposal(directory, "docs", { title: "Old proposal", summary: "Old." });
      const second = await createProposal(directory, "docs", { title: "New proposal", summary: "New." });
      await transitionProposal({ rootDirectory: directory, docsDirectory: "docs", idOrSlug: first.slug, decision: "superseded", actor: "operator", reason: "Replaced.", successor: second.id });
    });
    const nested = await branch("bad-nested", async () => {
      await mkdir(join(directory, "docs/proposals/project"), { recursive: true });
      await writeFile(join(directory, "docs/proposals/project/card.md"), "# Nested project card\n");
    });
    const freeform = await branch("bad-freeform", async () => {
      await mkdir(join(directory, "docs/proposals"), { recursive: true });
      await writeFile(join(directory, "docs/proposals/research-note.md"), "# Free-form research note\n\nUNTRUSTED_BODY_MARKER secret observations.\n");
    });
    for (const [name, sha, expected, count] of [
      ["valid-empty", empty, "empty", 0],
      ["valid-backlog", backlogOnly, "valid", 1],
      ["valid-proposal", proposalOnly, "valid", 1],
      ["valid-mixed", mixed, "valid", 2],
      ["valid-successor", successor, "valid", 2],
    ] as const) {
      const { result, json } = await validate(name, sha);
      assert.equal(result.exitCode, 0, result.stderr + result.stdout);
      assert.equal(json.state, expected, `${name}: ${result.stdout}`);
      assert.equal(json.counts.scanned, count);
      assert.equal(json.diagnostics.length, 0);
      assert.match(json.remedy, /flat curated|dedicated curated ref/);
    }
    const nestedResult = await validate("bad-nested", nested);
    assert.equal(nestedResult.result.exitCode, 1);
    assert.equal(nestedResult.json.state, "incompatible");
    assert.ok(nestedResult.json.diagnostics.some((diagnostic) => diagnostic.code === "nested-directory"));
    const freeformResult = await validate("bad-freeform", freeform);
    assert.equal(freeformResult.result.exitCode, 1);
    assert.equal(freeformResult.json.state, "incompatible");
    assert.ok(freeformResult.json.diagnostics.some((diagnostic) => diagnostic.code === "invalid-markdown"));
    assert.equal(freeformResult.result.stdout.includes("UNTRUSTED_BODY_MARKER"), false);
    assert.notDeepEqual(nestedResult.json.diagnostics.map((diagnostic) => diagnostic.code), freeformResult.json.diagnostics.map((diagnostic) => diagnostic.code));
  });
});

test("0613-0476 validation reports duplicate ids, missing successors, unsupported modes and size/count limits", async () => {
  await withTempDirectory(async (directory) => {
    await initializeGitRepository(directory);
    await mkdir(join(directory, ".agentic"), { recursive: true });
    await writeFile(join(directory, ".agentic/config.json"), JSON.stringify({ taskDirectory: ".tasks", docsDirectory: "docs" }));
    await commitAll(directory, "base");
    const base = (await execFileAsync("git", ["rev-parse", "HEAD"], { cwd: directory })).stdout.trim();
    const branch = async (name: string, setup: () => Promise<void>): Promise<string> => {
      await git(directory, "checkout", "--quiet", "-b", name, base);
      await setup();
      await commitAll(directory, name);
      const sha = (await execFileAsync("git", ["rev-parse", "HEAD"], { cwd: directory })).stdout.trim();
      await git(directory, "checkout", "--quiet", base);
      return sha;
    };
    const validate = async (name: string, sha: string) => {
      const result = await runCommand(["collaboration", "knowledge", "--ref", `refs/heads/${name}`, "--expect", sha, "--validate"], directory);
      return { result, json: JSON.parse(result.stdout) as { state: string; diagnostics: Array<{ code: string; path: string; reason: string }> } };
    };
    const duplicate = await branch("bad-duplicate", async () => {
      const item = await createProposal(directory, "docs", { title: "Duplicate source", summary: "Duplicate." });
      const content = await readFile(join(directory, proposalRelativePath("docs", item.slug)), "utf8");
      await writeFile(join(directory, "docs/proposals/duplicate-copy.md"), content);
    });
    const missing = await branch("bad-missing-successor", async () => {
      const first = await createProposal(directory, "docs", { title: "Superseded", summary: "Old." });
      const second = await createProposal(directory, "docs", { title: "Successor", summary: "New." });
      await transitionProposal({ rootDirectory: directory, docsDirectory: "docs", idOrSlug: first.slug, decision: "superseded", actor: "operator", reason: "Replaced.", successor: second.id });
      await rm(join(directory, proposalRelativePath("docs", second.slug)));
    });
    const mode = await branch("bad-mode", async () => {
      const item = await createProposal(directory, "docs", { title: "Executable card", summary: "Mode." });
      await fsPromises.chmod(join(directory, proposalRelativePath("docs", item.slug)), 0o755);
    });
    const size = await branch("bad-size", async () => {
      await mkdir(join(directory, ".tasks/backlog"), { recursive: true });
      await writeFile(join(directory, ".tasks/backlog/oversized.md"), `# Oversized\n\n${"x".repeat(70 * 1024)}\n`);
    });
    const count = await branch("bad-count", async () => {
      await mkdir(join(directory, ".tasks/backlog"), { recursive: true });
      for (let index = 0; index < 129; index += 1) {
        await writeFile(join(directory, ".tasks/backlog", `card-${String(index).padStart(3, "0")}.md`), "# Card\n");
      }
    });
    for (const [name, sha, code] of [
      ["bad-duplicate", duplicate, "duplicate-id"],
      ["bad-missing-successor", missing, "missing-successor"],
      ["bad-mode", mode, "unsupported-file-mode"],
      ["bad-size", size, "size-limit"],
      ["bad-count", count, "count-limit"],
    ] as const) {
      const { result, json } = await validate(name, sha);
      assert.equal(result.exitCode, 1, `${name}: ${result.stdout}${result.stderr}`);
      assert.equal(json.state, "incompatible", `${name}: ${result.stdout}`);
      assert.ok(json.diagnostics.some((diagnostic) => diagnostic.code === code), `${name}: ${result.stdout}`);
    }
    const stale = await runCommand(["collaboration", "knowledge", "--ref", "refs/heads/bad-duplicate", "--expect", "0".repeat(40), "--validate"], directory);
    assert.equal(stale.exitCode, 1);
    assert.match(stale.stderr, /changed ref|Missing|expected/i);
    const alias = await runCommand(["collaboration", "validate", "--ref", "refs/heads/bad-mode", "--expect", mode], directory);
    assert.equal(alias.exitCode, 1);
    assert.equal((JSON.parse(alias.stdout) as { state: string }).state, "incompatible");
  });
});
