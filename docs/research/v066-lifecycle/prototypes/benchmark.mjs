// Disposable Research C benchmark. Run from the repository root:
//   node --expose-gc docs/research/v066-lifecycle/prototypes/benchmark.mjs
// It never writes to the APK repository; all data lives under the OS temp dir.
import { createHash } from "node:crypto";
import { mkdtemp, mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { DatabaseSync } from "node:sqlite";

const root = process.cwd();
const evidenceModule = await import(pathToFileURL(join(root, "dist/core/tasks/evidence.js")).href);
const sourcesModule = await import(pathToFileURL(join(root, "dist/core/repository/lifecycle-sources.js")).href);

const HASH = "a".repeat(64);
const record = (taskId, id, variant = 0) => ({
  id,
  taskId,
  runId: `run-${taskId}-${id}`,
  agent: "bench",
  type: "automated-test",
  result: "pass",
  time: "2026-12-12T00:00:00.000Z",
  gateEligible: true,
  subject: {
    taskId,
    repository: "git",
    baselineId: `baseline:${HASH}`,
    candidateId: `candidate:${HASH}`,
    worktreeId: `worktree:${HASH}`,
    headSha: HASH,
    runId: `run-${taskId}-${id}`,
  },
  checkId: "check",
  profile: "deterministic",
  command: "true",
  summary: variant === 0 ? "matched" : `variant-${variant}`,
});

async function writeSources(base, sourceCount, recordsPerSource, duplicate) {
  const roots = [];
  for (let s = 0; s < sourceCount; s += 1) {
    const dir = join(base, `source-${s}`, ".agentic");
    await mkdir(dir, { recursive: true });
    const lines = [];
    for (let i = 0; i < recordsPerSource; i += 1) {
      const taskId = String((i % 50) + 1).padStart(4, "0");
      const id = duplicate ? `ev-${taskId}-${i}` : `ev-${s}-${taskId}-${i}`;
      lines.push(JSON.stringify(record(taskId, id)));
    }
    await writeFile(join(dir, "evidence.jsonl"), `${lines.join("\n")}\n`);
    roots.push(join(base, `source-${s}`));
  }
  return roots;
}

function discoveryFor(roots) {
  return {
    sources: roots.map((rootDir, index) => ({ root: rootDir, label: `source-${index}`, current: index === 0 })),
    complete: true,
    diagnostics: [],
  };
}

async function timed(fn) {
  if (global.gc) global.gc();
  const before = process.memoryUsage().rss;
  const start = performance.now();
  const value = await fn();
  const elapsedMs = performance.now() - start;
  const after = process.memoryUsage().rss;
  return { value, elapsedMs, rssDeltaMb: Math.round((after - before) / 1024 / 1024), rssMb: Math.round(after / 1024 / 1024) };
}

async function baselineJsonl(base, roots) {
  return timed(async () => {
    const value = await evidenceModule.readTaskEvidenceWithSources(base, undefined, undefined, discoveryFor(roots));
    return { records: value.records.length, unique: new Set(value.records.map((r) => r.id)).size };
  });
}

async function localIndex(base, roots) {
  return timed(async () => {
    const byId = new Map();
    let records = 0;
    for (const source of roots) {
      const text = await readFile(join(source, ".agentic", "evidence.jsonl"), "utf8");
      for (const line of text.split("\n")) {
        if (!line.trim()) continue;
        const value = JSON.parse(line);
        records += 1;
        const existing = byId.get(value.id);
        if (existing && JSON.stringify(existing.value) !== JSON.stringify(value)) throw new Error(`conflict ${value.id}`);
        byId.set(value.id, { value, source });
      }
    }
    return { records, unique: byId.size, byTask: (task) => [...byId.values()].filter((e) => e.value.taskId === task) };
  });
}

async function segments(base, roots) {
  return timed(async () => {
    const manifest = new Map();
    let records = 0;
    let bytes = 0;
    for (const source of roots) {
      const text = await readFile(join(source, ".agentic", "evidence.jsonl"), "utf8");
      const values = text.split("\n").filter(Boolean).map((line) => JSON.parse(line));
      records += values.length;
      for (let offset = 0; offset < values.length; offset += 256) {
        const chunk = values.slice(offset, offset + 256);
        const segment = Buffer.from(`${JSON.stringify(chunk)}\n`);
        bytes += segment.length;
        const digest = createHash("sha256").update(segment).digest("hex");
        await writeFile(join(base, `segment-${digest}.json`), segment);
        for (const value of chunk) {
          const existing = manifest.get(value.id);
          if (existing && JSON.stringify(existing.value) !== JSON.stringify(value)) throw new Error(`conflict ${value.id}`);
          manifest.set(value.id, { value, segment: digest });
        }
      }
    }
    return { records, unique: manifest.size, bytes, byTask: (task) => [...manifest.values()].filter((e) => e.value.taskId === task) };
  });
}

async function sqlite(base, roots) {
  return timed(async () => {
    const db = new DatabaseSync(join(base, "evidence.sqlite"));
    db.exec("create table if not exists evidence (id text primary key, task_id text not null, source text not null, content text not null)");
    const insert = db.prepare("insert into evidence (id, task_id, source, content) values (?, ?, ?, ?)");
    const select = db.prepare("select content from evidence where id = ?");
    let records = 0;
    db.exec("begin");
    for (const source of roots) {
      const text = await readFile(join(source, ".agentic", "evidence.jsonl"), "utf8");
      for (const line of text.split("\n")) {
        if (!line.trim()) continue;
        const value = JSON.parse(line);
        records += 1;
        const existing = select.get(value.id);
        if (existing && existing.content !== JSON.stringify(value)) throw new Error(`conflict ${value.id}`);
        if (!existing) insert.run(value.id, value.taskId, source, JSON.stringify(value));
      }
    }
    db.exec("commit");
    const count = db.prepare("select count(*) as n from evidence").get().n;
    const byTask = (task) => db.prepare("select content from evidence where task_id = ?").all(task).map((row) => JSON.parse(row.content));
    return { records, unique: count, db, byTask };
  });
}

async function runCase(label, sourceCount, recordsPerSource, duplicate) {
  const base = await mkdtemp(join(tmpdir(), "apk-c-research-"));
  try {
    const roots = await writeSources(base, sourceCount, recordsPerSource, duplicate);
    const results = { label, sourceCount, recordsPerSource, duplicate };
    for (const [name, fn] of [["jsonl", baselineJsonl], ["index", localIndex], ["segments", segments], ["sqlite", sqlite]]) {
      const measured = await fn(base, roots);
      results[name] = {
        elapsedMs: Math.round(measured.elapsedMs),
        rssDeltaMb: measured.rssDeltaMb,
        rssMb: measured.rssMb,
        records: measured.value.records,
        unique: measured.value.unique,
      };
      if (name === "sqlite") measured.value.db.close();
    }
    // Storage bytes for SQLite file.
    results.sqlite.storageBytes = (await stat(join(base, "evidence.sqlite"))).size;
    results.segments.storageBytes = (await import("node:fs/promises")).readdir(base).then(async (names) => {
      let bytes = 0;
      for (const name of names.filter((n) => n.startsWith("segment-"))) bytes += (await stat(join(base, name))).size;
      return bytes;
    });
    results.segments.storageBytes = await results.segments.storageBytes;
    return results;
  } finally {
    await rm(base, { recursive: true, force: true });
  }
}

const matrix = [];
for (const sourceCount of [0, 8, 31, 32, 100]) {
  matrix.push(await runCase(`unique-${sourceCount}`, sourceCount, 200, false));
}
for (const sourceCount of [8, 31, 100]) {
  matrix.push(await runCase(`duplicate-${sourceCount}`, sourceCount, 200, true));
}
for (const records of [100, 1000, 5000, 10000]) {
  matrix.push(await runCase(`growing-${records}`, 1, records, false));
}

// Conflict detection: two sources, same id, different content.
const conflictBase = await mkdtemp(join(tmpdir(), "apk-c-conflict-"));
try {
  const a = join(conflictBase, "a", ".agentic");
  const b = join(conflictBase, "b", ".agentic");
  await mkdir(a, { recursive: true });
  await mkdir(b, { recursive: true });
  await writeFile(join(a, "evidence.jsonl"), `${JSON.stringify(record("0001", "same-id", 0))}\n`);
  await writeFile(join(b, "evidence.jsonl"), `${JSON.stringify(record("0001", "same-id", 1))}\n`);
  const roots = [join(conflictBase, "a"), join(conflictBase, "b")];
  const outcomes = {};
  for (const [name, fn] of [["jsonl", baselineJsonl], ["index", localIndex], ["segments", segments], ["sqlite", sqlite]]) {
    try {
      const measured = await fn(conflictBase, roots);
      outcomes[name] = { detected: false, records: measured.value.records };
      if (name === "sqlite") measured.value.db.close();
    } catch (error) {
      outcomes[name] = { detected: true, error: String(error).slice(0, 120) };
    }
  }
  console.log(JSON.stringify({ matrix, conflict: outcomes }, null, 2));
} finally {
  await rm(conflictBase, { recursive: true, force: true });
}
