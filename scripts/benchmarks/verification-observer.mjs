// Local preload for a single measured APK process. No inspector listener or trace files.
import { createHook } from "node:async_hooks";
import { subscribe } from "node:diagnostics_channel";
import { Session } from "node:inspector/promises";
import { basename } from "node:path";
import { pathToFileURL } from "node:url";

const counts = { git: 0, fsPromises: 0, parses: null, hashCalls: null, intervals: [] };
const tasks = new URL("../core/tasks/index.js", pathToFileURL(process.argv[1])).href;
const session = new Session();
session.connect();
await session.post("Profiler.enable");
await session.post("Profiler.startPreciseCoverage", { callCount: true, detailed: false });
subscribe("child_process", ({ process: child }) => {
  const start = performance.now();
  child.once("spawn", () => {
    if (basename(child.spawnfile) !== "git") return;
    counts.git++;
    // Keep only the subcommand category. A path or a config value can
    // itself look like a subcommand, so skip known option operands.
    const args = child.spawnargs;
    let i = 1;
    while (args[i] === "--no-replace-objects" || args[i] === "-c" || args[i] === "-C") {
      i += args[i] === "--no-replace-objects" ? 1 : 2;
    }
    const kind = args[i] === "ls-tree" ? "tree" : args[i] === "rev-parse" ? "resolve" : "other";
    child.once("close", () => counts.intervals.push([kind, start, performance.now()]));
  });
});
const hook = createHook({ init(_id, type) { if (type === "FSREQPROMISE") counts.fsPromises++; } });
hook.enable();

process.once("beforeExit", async () => {
  hook.disable();
  const { result } = await session.post("Profiler.takePreciseCoverage");
  session.disconnect();
  const functions = result.find(script => script.url === tasks)?.functions;
  for (const [key, name] of [["parses", "parseTaskMarkdown"], ["hashCalls", "hashCandidatePart"]]) {
    const matches = functions?.filter(fn => fn.functionName === name);
    if (matches?.length === 1) counts[key] = matches[0].ranges[0].count;
  }
  process.stderr.write("APK_COUNTS " + JSON.stringify(counts) + "\n");
});
