import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, mkdir, readFile, rm, unlink, writeFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { DatabaseSync } from "node:sqlite";

const root = process.cwd();
const evidenceModule = await import(pathToFileURL(join(root, "dist/core/tasks/evidence.js")).href);
const base = await mkdtemp(join(tmpdir(), "apk-c-crash-"));
const result = {};
try {
  // 1. JSONL partial append fails closed.
  const jsonl = join(base, "jsonl", ".agentic");
  await mkdir(jsonl, { recursive: true });
  const valid = { id: "one", taskId: "0001", runId: "run-one", agent: "bench", type: "automated-test", result: "pass", time: "2026-12-12T00:00:00.000Z", gateEligible: true, subject: { taskId: "0001", repository: "git", baselineId: "baseline:"+"a".repeat(64), candidateId: "candidate:"+"a".repeat(64), worktreeId: "worktree:"+"a".repeat(64), headSha: "a".repeat(64), runId: "run-one" }, checkId: "check", profile: "deterministic", command: "true" };
  await writeFile(join(jsonl, "evidence.jsonl"), `${JSON.stringify(valid)}\n{"id":"partial"`);
  const discovery = { sources: [{ root: join(base, "jsonl"), label: "jsonl", current: true }], complete: true, diagnostics: [] };
  try {
    await evidenceModule.readTaskEvidenceWithSources(join(base, "jsonl"), undefined, undefined, discovery);
    result.jsonlPartial = { failedClosed: false };
  } catch (error) {
    result.jsonlPartial = { failedClosed: true, error: String(error).slice(0, 100) };
  }

  // Commit one transaction and terminate the same writer during the next.
  result.sqliteCrash = {};
  for (const journal of ["delete", "wal"]) {
    const dbPath = join(base, `crash-${journal}.sqlite`);
    const script = `
      const assert = require("node:assert/strict");
      const { DatabaseSync } = require("node:sqlite");
      const db = new DatabaseSync(process.argv[1]);
      const journal = process.argv[2];
      assert.equal(db.prepare("pragma journal_mode = " + journal).get().journal_mode, journal);
      db.exec("create table t(x text); begin; insert into t values ('committed'); commit;");
      db.exec("begin; insert into t values ('uncommitted');");
      process.kill(process.pid, "SIGKILL");
    `;
    const child = spawnSync(process.execPath, ["-e", script, dbPath, journal], { encoding: "utf8" });
    assert.equal(child.signal, "SIGKILL", child.stderr);
    const db = new DatabaseSync(dbPath);
    const rows = db.prepare("select x from t order by x").all().map((row) => row.x);
    db.close();
    assert.deepEqual(rows, ["committed"]);
    result.sqliteCrash[journal] = { signal: child.signal, rows };
  }

  // 3. Segment staged without manifest is not authority.
  const segment = Buffer.from(`${JSON.stringify([{ id: "seg-one", taskId: "0001" }])}\n`);
  const digest = createHash("sha256").update(segment).digest("hex");
  await writeFile(join(base, `segment-${digest}.json`), segment);
  const manifestPath = join(base, "manifest.json");
  const load = async () => {
    try { return JSON.parse(await readFile(manifestPath, "utf8")); }
    catch (error) {
      if (error.code === "ENOENT") return [];
      throw error;
    }
  };
  result.segmentBeforeManifest = { records: (await load()).length };
  await writeFile(manifestPath, `${JSON.stringify([{ id: "seg-one", segment: digest }])}\n`);
  result.segmentAfterManifest = { records: (await load()).length };

  // 4. Rebuildable SQLite index: delete and rebuild from source.
  const index = join(base, "index.sqlite");
  const build = async () => {
    const d = new DatabaseSync(index);
    d.exec("create table if not exists t(id text primary key)");
    for (const { segment: digest, id } of await load()) {
      const bytes = await readFile(join(base, `segment-${digest}.json`));
      assert.equal(createHash("sha256").update(bytes).digest("hex"), digest);
      for (const record of JSON.parse(bytes)) {
        assert.equal(record.id, id);
        d.prepare("insert into t values (?)").run(record.id);
      }
    }
    d.close();
  };
  const readIds = () => {
    const cached = new DatabaseSync(index);
    try { return cached.prepare("select id from t order by id").all().map(row => row.id); }
    finally { cached.close(); }
  };
  await build();
  const before = readIds();
  await unlink(index);
  await build();
  const after = readIds();
  assert.deepEqual(before, ["seg-one"]);
  assert.deepEqual(after, before);
  assert.equal(result.jsonlPartial.failedClosed, true);
  assert.equal(result.segmentBeforeManifest.records, 0);
  assert.equal(result.segmentAfterManifest.records, 1);
  result.indexRebuild = { before, after };
  console.log(JSON.stringify(result, null, 2));
} finally {
  await rm(base, { recursive: true, force: true });
}
