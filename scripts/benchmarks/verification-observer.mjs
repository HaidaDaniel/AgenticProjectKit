// Local preload for a single measured APK process. No inspector listener or trace files.
import { createHook } from "node:async_hooks";
import fs from "node:fs";
import fsp from "node:fs/promises";
import { subscribe } from "node:diagnostics_channel";
import { Session } from "node:inspector/promises";
import { syncBuiltinESMExports } from "node:module";
import { basename } from "node:path";
import { pathToFileURL } from "node:url";

const counts = { git: 0, fsPromises: 0, filesRead: 0, bytesDecoded: 0, maxRssKb: 0, parses: null, hashCalls: null, intervals: [] };
const byteLength = (value) => typeof value === "string" ? Buffer.byteLength(value) : Buffer.isBuffer(value) ? value.length : ArrayBuffer.isView(value) ? value.byteLength : 0;
const readFileAsync = fsp.readFile;
fsp.readFile = async (...args) => {
  const value = await readFileAsync(...args);
  counts.filesRead += 1;
  counts.bytesDecoded += byteLength(value);
  return value;
};
const readFileSync = fs.readFileSync;
fs.readFileSync = (...args) => {
  const value = readFileSync(...args);
  counts.filesRead += 1;
  counts.bytesDecoded += byteLength(value);
  return value;
};
const openAsync = fsp.open;
fsp.open = async (...args) => {
  const handle = await openAsync(...args);
  let counted = false;
  const read = handle.read.bind(handle);
  handle.read = async (...readArgs) => {
    const result = await read(...readArgs);
    const bytesRead = result && typeof result === "object" ? Number(result.bytesRead) : 0;
    if (Number.isFinite(bytesRead) && bytesRead > 0) {
      if (!counted) { counts.filesRead += 1; counted = true; }
      counts.bytesDecoded += bytesRead;
    }
    return result;
  };
  if (typeof handle.readFile === "function") {
    const readFileHandle = handle.readFile.bind(handle);
    handle.readFile = async (...readArgs) => {
      const value = await readFileHandle(...readArgs);
      if (!counted) { counts.filesRead += 1; counted = true; }
      counts.bytesDecoded += byteLength(value);
      return value;
    };
  }
  return handle;
};
syncBuiltinESMExports();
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
  counts.maxRssKb = process.resourceUsage().maxRSS;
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
