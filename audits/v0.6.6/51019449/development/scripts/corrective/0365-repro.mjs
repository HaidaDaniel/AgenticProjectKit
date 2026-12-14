import { mkdtemp, mkdir, writeFile, readFile, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { performance } from "node:perf_hooks";

const mod = await import(
  pathToFileURL(join(process.cwd(), "node_modules/.cache/apk-fast-dist/core/tasks/verification-runs.js")).href
);
const { appendVerificationRunRecord, readVerificationRunRecords, VERIFICATION_RUNS_PATH } = mod;

console.log(`environment: node=${process.version} platform=${process.platform} cwd=${process.cwd()}`);
console.log(`mode: ${process.argv[2] === "post" ? "POST-FIX expectation check" : "PRE-FIX failing-signal capture"}`);

async function freshRoot(prefix) {
  return mkdtemp(join(tmpdir(), prefix));
}

async function journalRoot(records) {
  const root = await freshRoot("apk0365-journal-");
  await mkdir(join(root, ".agentic"), { recursive: true });
  await writeFile(join(root, VERIFICATION_RUNS_PATH), `${records.join("\n")}\n`, "utf8");
  return root;
}

// --- V3: symlinked journal — append writes through while read rejects ---
{
  const root = await freshRoot("apk0365-v3-");
  const outsideDir = await freshRoot("apk0365-v3-outside-");
  const outside = join(outsideDir, "outside.jsonl");
  await writeFile(outside, "", "utf8");
  await mkdir(join(root, ".agentic"), { recursive: true });
  await symlink(outside, join(root, VERIFICATION_RUNS_PATH));
  let appendOutcome;
  try {
    await appendVerificationRunRecord(root, {
      event: "started",
      taskId: "0007",
      runId: "vrun-v3",
      owner: "agent-a",
      process: { pid: 424242, processStart: "2026-01-01T00:00:00.000Z" },
    });
    appendOutcome = "ACCEPTED";
  } catch (error) {
    appendOutcome = `REJECTED: ${String(error.message).split("\n")[0]}`;
  }
  const outsideContent = await readFile(outside, "utf8").catch(() => "<unreadable>");
  let readOutcome;
  try {
    await readVerificationRunRecords(root);
    readOutcome = "ACCEPTED";
  } catch (error) {
    readOutcome = `REJECTED: ${String(error.message).split("\n")[0]}`;
  }
  console.log("V3 append:", appendOutcome);
  console.log("V3 escape-write into outside target:", outsideContent.includes("vrun-v3") ? "YES (defect)" : "no");
  console.log("V3 read:", readOutcome);
}

// --- V4: oversized journal — unbounded read on gate/verify evaluation ---
{
  const root = await freshRoot("apk0365-v4-");
  await mkdir(join(root, ".agentic"), { recursive: true });
  const lines = [];
  for (let i = 0; i < 50_000; i += 1) {
    lines.push(JSON.stringify({
      schema: 1,
      event: "started",
      time: "2026-01-01T00:00:00.000Z",
      taskId: "0007",
      runId: `vrun-${String(i).padStart(6, "0")}`,
      owner: "agent-a",
      process: { pid: 424242, processStart: "2026-01-01T00:00:00.000Z" },
    }));
  }
  const content = `${lines.join("\n")}\n`;
  await writeFile(join(root, VERIFICATION_RUNS_PATH), content, "utf8");
  console.log(`V4 journal bytes: ${content.length} (lifecycle-sources per-file precedent bound: 8388608)`);
  const started = performance.now();
  try {
    const records = await readVerificationRunRecords(root);
    const ms = (performance.now() - started).toFixed(0);
    console.log(`V4 read: ACCEPTED ${records.length} records in ${ms} ms with no bound diagnostic (defect: unbounded)`);
  } catch (error) {
    console.log(`V4 read: REJECTED: ${String(error.message).split("\n")[0]}`);
  }
}

// --- Structural classes ---
const started = (runId, taskId = "0007", time = "2026-01-02T00:00:00.000Z") => JSON.stringify({
  schema: 1, event: "started", time, taskId, runId, owner: "agent-a",
  process: { pid: 424242, processStart: "2026-01-01T00:00:00.000Z" },
});
const terminal = (runId, patch) => JSON.stringify({
  schema: 1, event: "terminal", time: "2026-01-03T00:00:00.000Z", taskId: "0007", runId, owner: "agent-a",
  process: { pid: 424242, processStart: "2026-01-01T00:00:00.000Z" }, ...patch,
});

const fixtures = {
  "terminal-without-started": [
    terminal("vrun-orphan", { outcome: "pass", endTime: "2026-01-03T00:00:01.000Z" }),
  ],
  "duplicate-terminal": [
    started("vrun-dup"),
    terminal("vrun-dup", { outcome: "pass", endTime: "2026-01-03T00:00:01.000Z" }),
    terminal("vrun-dup", { outcome: "pass", endTime: "2026-01-03T00:00:02.000Z" }),
  ],
  "conflicting-outcomes": [
    started("vrun-con"),
    started("vrun-settler"),
    terminal("vrun-con", { outcome: "pass", endTime: "2026-01-03T00:00:01.000Z" }),
    terminal("vrun-con", {
      outcome: "interrupted",
      endTime: "2026-01-03T00:00:02.000Z",
      reason: "classified interrupted by recovery run vrun-settler",
      settledByRunId: "vrun-settler",
    }),
  ],
  "endTime-before-start": [
    started("vrun-temp", "0007", "2026-01-05T00:00:00.000Z"),
    terminal("vrun-temp", { outcome: "pass", endTime: "2026-01-03T00:00:01.000Z" }),
  ],
  "cross-task-runId-reuse": [
    started("vrun-x", "0007"),
    started("vrun-x", "0008"),
  ],
  "dangling-settledByRunId": [
    started("vrun-dang"),
    terminal("vrun-dang", {
      outcome: "interrupted",
      endTime: "2026-01-03T00:00:02.000Z",
      reason: "classified interrupted by recovery run vrun-missing",
      settledByRunId: "vrun-missing",
    }),
  ],
  "normal-pair-baseline": [
    started("vrun-ok"),
    terminal("vrun-ok", { outcome: "pass", endTime: "2026-01-03T00:00:01.000Z" }),
  ],
};

for (const [name, records] of Object.entries(fixtures)) {
  const root = await journalRoot(records);
  try {
    const parsed = await readVerificationRunRecords(root);
    console.log(`structural ${name}: ACCEPTED ${parsed.length} records`);
  } catch (error) {
    console.log(`structural ${name}: REJECTED: ${String(error.message).split("\n").slice(0, 3).join(" | ")}`);
  }
}