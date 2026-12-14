// Pause at a real fs operation in a single child CLI. No files in the
// candidate dist tree are changed and no journal record is fabricated.
const fs = require("node:fs/promises");
const { syncBuiltinESMExports } = require("node:module");
const { setTimeout } = require("node:timers/promises");
const { existsSync } = require("node:fs");
const { basename } = require("node:path");

const barrier = process.env.APK_FIXTURE_BARRIER;
let stopped = false;
async function wait(stage) {
  if (stopped || process.env.APK_FIXTURE_PAUSE !== stage) return;
  stopped = true;
  await fs.writeFile(barrier + ".arrived", stage);
  for (let count = 0; count < 3000; count += 1) {
    if (existsSync(barrier + ".resume")) return;
    await setTimeout(10);
  }
  throw Error("Timed out awaiting disposable fixture barrier");
}
const unlink = fs.unlink;
fs.unlink = async function (path, ...args) {
  await unlink(path, ...args);
  if (String(path).includes("/apk-lifecycle-preservation/.snapshot-")) await wait("receipt-linked");
};
const append = fs.appendFile;
fs.appendFile = async function (path, payload, ...args) {
  if (String(path).includes("/.agentic/runs/") && basename(String(path)).endsWith(".jsonl")) {
    const value = JSON.parse(String(payload));
    if (value.event === "verify") await wait("post-terminal-run-log");
  }
  return append(path, payload, ...args);
};
syncBuiltinESMExports();
