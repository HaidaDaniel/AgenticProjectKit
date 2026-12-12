import { createHash } from "node:crypto";
import { mkdtemp, mkdir, readFile, rm, unlink, writeFile } from "node:fs/promises";
import { execFile, spawnSync } from "node:child_process";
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

  // 2. SQLite: committed survives SIGKILL, uncommitted does not.
  const dbPath = join(base, "crash.sqlite");
  const child = (mode) => {
    const script = `
      const {DatabaseSync}=require("node:sqlite");
      const db=new DatabaseSync(process.argv[1]);
      db.exec("create table if not exists t(x text)");
      if (process.argv[2] === "commit") { db.prepare("insert into t values (?)").run("committed"); }
      else { db.exec("begin"); db.prepare("insert into t values (?)").run("uncommitted"); process.kill(process.pid,"SIGKILL"); }
    `;
    spawnSync(process.execPath, ["-e", script, dbPath, mode], { stdio: "ignore" });
  };
  child("commit");
  child("uncommitted");
  const db = new DatabaseSync(dbPath);
  result.sqliteCrash = { rows: db.prepare("select x from t order by x").all().map((row) => row.x) };
  db.close();

  // 3. Segment staged without manifest is not authority.
  const segment = Buffer.from(`${JSON.stringify([{ id: "seg-one", taskId: "0001" }])}\n`);
  const digest = createHash("sha256").update(segment).digest("hex");
  await writeFile(join(base, `segment-${digest}.json`), segment);
  const manifestPath = join(base, "manifest.json");
  const load = async () => {
    try { return JSON.parse(await readFile(manifestPath, "utf8")); } catch { return []; }
  };
  result.segmentBeforeManifest = { records: (await load()).length };
  await writeFile(manifestPath, `${JSON.stringify([{ id: "seg-one", segment: digest }])}\n`);
  result.segmentAfterManifest = { records: (await load()).length };

  // 4. Rebuildable SQLite index: delete and rebuild from source.
  const index = join(base, "index.sqlite");
  const build = () => {
    const d = new DatabaseSync(index);
    d.exec("create table if not exists t(id text primary key)");
    d.prepare("insert or ignore into t values (?)").run("seg-one");
    d.close();
  };
  build();
  const before = new DatabaseSync(index).prepare("select count(*) as n from t").get().n;
  await unlink(index);
  build();
  const after = new DatabaseSync(index).prepare("select count(*) as n from t").get().n;
  result.indexRebuild = { before, after };
  console.log(JSON.stringify(result, null, 2));
} finally {
  await rm(base, { recursive: true, force: true });
}
