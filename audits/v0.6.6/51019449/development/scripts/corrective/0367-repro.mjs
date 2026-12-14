import { mkdtemp, mkdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const mod = await import(
  pathToFileURL(join(process.cwd(), "node_modules/.cache/apk-fast-dist/core/tasks/verification-runs.js")).href
);
const {
  appendVerificationRunRecord,
  readVerificationRunRecords,
  settleInterruptedVerificationRuns,
  VERIFICATION_RUNS_PATH,
} = mod;

console.log(`environment: node=${process.version} platform=${process.platform} cwd=${process.cwd()}`);
console.log(`mode: ${process.argv[2] === "post" ? "POST-FIX expectation check" : "PRE-FIX failing-signal capture"}`);

async function freshRoot(prefix) {
  const root = await mkdtemp(join(tmpdir(), prefix));
  await mkdir(join(root, ".agentic"), { recursive: true });
  return root;
}

async function journalOutcome(root, label) {
  try {
    const records = await readVerificationRunRecords(root);
    console.log(`${label}: journal READABLE (${records.length} records)`);
    return true;
  } catch (error) {
    console.log(`${label}: journal REJECTED: ${String(error.message).split("\n").slice(0, 3).join(" | ")}`);
    return false;
  }
}

const started = (taskId, runId, pid, extra = {}) => ({
  event: "started",
  taskId,
  runId,
  owner: "agent-a",
  process: { pid, processStart: "2026-01-01T00:00:00.000Z" },
  time: "2026-01-01T00:00:00.000Z",
  ...extra,
});

const terminal = (taskId, runId, pid, outcome, extra = {}) => ({
  event: "terminal",
  taskId,
  runId,
  owner: "agent-a",
  process: { pid, processStart: "2026-01-01T00:00:00.000Z" },
  outcome,
  endTime: "2026-01-01T00:01:00.000Z",
  time: "2026-01-01T00:01:00.000Z",
  ...extra,
});

// --- G1: a second terminal for an already-settled runId is silently accepted ---
{
  const root = await freshRoot("apk0367-g1-");
  let append1 = "ACCEPTED";
  let append2 = "ACCEPTED";
  try {
    await appendVerificationRunRecord(root, started("0367", "vrun-g1", 424242));
    await appendVerificationRunRecord(root, terminal("0367", "vrun-g1", 424242, "pass"));
    // Run "vrun-g1" is now settled; a second terminal (e.g. the run's own late
    // terminal after a mis-settlement, or a duplicate recovery) appends silently:
    await appendVerificationRunRecord(root, terminal("0367", "vrun-g1", 424242, "fail"));
  } catch (error) {
    const message = String(error.message).split("\n")[0];
    if (append1 === "ACCEPTED" && append2 === "ACCEPTED") append2 = `REJECTED: ${message}`;
    else append1 = `REJECTED: ${message}`;
  }
  console.log("G1 first-terminal append:", append1);
  console.log("G1 second-terminal append:", append2, append2 === "ACCEPTED" ? "(defect: silent duplicate terminal)" : "");
  await journalOutcome(root, "G1 read");
}

// --- G2: settlement window leaves a dangling settledByRunId when the recovery
// run dies between appending the settlement terminal and its own started record
// (current verifyTask order: settle at index.ts:8186, started append at :8193) ---
{
  const root = await freshRoot("apk0367-g2-");
  await appendVerificationRunRecord(root, started("0367", "vrun-g2-crashed", 424242));
  const deadRuntime = {
    processLiveness: () => "dead",
    processStartIdentity: async () => undefined,
    now: () => new Date("2026-01-01T00:02:00.000Z"),
  };
  const settlement = await settleInterruptedVerificationRuns(root, "0367", "vrun-g2-recovery", deadRuntime);
  console.log("G2 settle settled:", settlement.settled.map((r) => `${r.runId}/${r.outcome}`).join(", ") || "<none>");
  console.log("G2 settlement terminal settledByRunId:", settlement.settled[0]?.settledByRunId ?? "<none>");
  // Simulate the recovery run dying in the window: it never appends its own started.
  await journalOutcome(root, "G2 read (recovery died mid-window)");
}

// --- G3: a transient "dead" liveness read settles a live run; the live run's
// own terminal then appends, producing duplicate terminals (TOCTOU) ---
{
  const root = await freshRoot("apk0367-g3-");
  await appendVerificationRunRecord(root, started("0367", "vrun-g3-live", 424242));
  let calls = 0;
  const transientRuntime = {
    // First observation says dead (transient); every later observation says alive.
    processLiveness: () => (++calls === 1 ? "dead" : "alive"),
    processStartIdentity: async () => "2026-01-01T00:00:00.000Z",
    now: () => new Date("2026-01-01T00:02:00.000Z"),
  };
  const settlement = await settleInterruptedVerificationRuns(root, "0367", "vrun-g3-recovery", transientRuntime);
  console.log("G3 settle settled:", settlement.settled.map((r) => `${r.runId}/${r.outcome}`).join(", ") || "<none>",
    settlement.settled.length > 0 ? "(defect: live run misclassified on one transient read)" : "");
  console.log("G3 settle unsettled:", settlement.unsettled.map((u) => u.runId).join(", ") || "<none>");
  // The "live" run finishes and appends its own terminal:
  let ownTerminal = "ACCEPTED";
  try {
    await appendVerificationRunRecord(root, terminal("0367", "vrun-g3-live", 424242, "pass"));
  } catch (error) {
    ownTerminal = `REJECTED: ${String(error.message).split("\n")[0]}`;
  }
  console.log("G3 live run's own terminal append:", ownTerminal, ownTerminal === "ACCEPTED" ? "(defect: duplicate terminal for settled run)" : "");
  await journalOutcome(root, "G3 read");
}

// --- G4: two concurrent started records for the same task coexist silently ---
{
  const root = await freshRoot("apk0367-g4-");
  await appendVerificationRunRecord(root, started("0367", "vrun-g4-a", 424242));
  let appendB = "ACCEPTED";
  try {
    await appendVerificationRunRecord(root, started("0367", "vrun-g4-b", 424243));
  } catch (error) {
    appendB = `REJECTED: ${String(error.message).split("\n")[0]}`;
  }
  console.log("G4 second concurrent started append (same task):", appendB,
    appendB === "ACCEPTED" ? "(no signal at append time; concurrency only surfaces later via settle diagnostics)" : "");
  await journalOutcome(root, "G4 read");
}