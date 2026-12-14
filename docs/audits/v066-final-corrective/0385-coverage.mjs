// Run from the repository root after canonical CI. Keep stdout as the evidence file.
// Replays reports only. Never launches the source suite or replaces canonical outputs.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { relative } from "node:path";

const read = (file) => JSON.parse(readFileSync(file, "utf8"));
const raw = "coverage/tmp";
function inventory(validate) {
  const files = readdirSync(raw, { withFileTypes: true });
  assert(files.length, "missing raw V8 reports");
  const entries = {};
  for (const file of files) {
    assert(file.isFile() && /^coverage-\d+-\d+-\d+\.json$/.test(file.name), file.name);
    const bytes = readFileSync(raw + "/" + file.name);
    const sha256 = createHash("sha256").update(bytes).digest("hex");
    if (!validate) {
      entries[file.name] = sha256;
      continue;
    }
    const report = JSON.parse(bytes.toString("utf8"));
    assert(Array.isArray(report?.result), file.name);
    for (const script of report.result) {
      assert(typeof script.url === "string" && Array.isArray(script.functions), file.name);
    }
    entries[file.name] = { sha256, bytes: bytes.length, scripts: report.result.length };
  }
  return entries;
}

const canonical = read("coverage/coverage-summary.json");
const manifest = inventory(true);
const hashes = Object.fromEntries(Object.entries(manifest).map(([file, entry]) => [file, entry.sha256]));
const sources = execFileSync("git", ["ls-files", "-z", "src"], { encoding: "utf8" })
  .split("\0").filter((name) => name.endsWith(".ts") && !name.endsWith(".test.ts")).sort();
const thresholds = { lines: 90, statements: 90, functions: 95, branches: 78 };
const recipe = read("package.json").scripts["test:coverage"].split(" ");
assert.equal(recipe.shift(), "c8");
assert.deepEqual(recipe.splice(-2), ["pnpm", "test:source"]);
for (const [metric, floor] of Object.entries(thresholds)) assert(recipe.includes("--" + metric + "=" + floor));
for (const flag of ["--merge-async", "--all", "--check-coverage", "--reporter=json-summary"]) assert(recipe.includes(flag));

// c8 applies --exclude-after-remap after loading each converter. Missing
// non-source files can therefore emit debug output even on a complete run.
function conversionDiagnostics(stderr) {
  if (!stderr.trim()) return [];
  return stderr.trim().split(/\n(?=C8 \d+: )/).map((message) => {
    const match = /^C8 \d+: file: (.+) error: Error: /.exec(message);
    assert(match, message);
    const file = match[1];
    const name = relative(".", file);
    const compiler = /^node_modules\/(?:\.pnpm\/typescript@[^/]+\/node_modules\/)?typescript\/lib\/(?:_tsc|typescript)\.js$/.test(name);
    const fixture = /\/apk-(?:cli|task)-[a-zA-Z0-9]{6}\/(?:partial\.cjs|node_modules\/agentic-project-kit\/dist\/cli\/(?:index|version)\.js|\.git\/bin\/git|build\.mjs|\[eval1\])$/.exec(file);
    assert(compiler || name === "[eval1]" || (fixture && name.startsWith("../")), message);
    const missing = compiler ? file + ".map" : file;
    assert(message.includes("ENOENT: no such file or directory, open '" + missing + "'"), message);
    return fixture ? "<fixture>" + fixture[0] : name;
  }).sort();
}
function replay(asyncMerge) {
  const output = mkdtempSync("tmp/apk/0385-c8-");
  try {
    const flags = recipe.filter((flag) => flag !== "--reporter=text" && (asyncMerge || flag !== "--merge-async"));
    const run = spawnSync(process.execPath, [
      asyncMerge ? "--max-old-space-size=4608" : "--max-old-space-size=6144", "node_modules/c8/bin/c8.js", "report", ...flags,
      "--temp-directory=" + raw, "--reports-dir=" + output,
    ], { encoding: "utf8", env: { ...process.env, NODE_DEBUG: "c8" } });
    if (run.error) throw run.error;
    assert.equal(run.status, 0, [run.signal, run.stderr].filter(Boolean).join("\n"));
    // c8 catches some report read, normalization and conversion errors and only logs them under NODE_DEBUG.
    const diagnostics = conversionDiagnostics(run.stderr);
    assert.deepEqual(inventory(false), hashes);
    return { report: read(output + "/coverage-summary.json"), diagnostics };
  } finally {
    rmSync(output, { recursive: true, force: true });
  }
}
const { report: incremental, diagnostics } = replay(true);
const { report: batch, diagnostics: batchDiagnostics } = replay(false);
assert.deepEqual(diagnostics, batchDiagnostics, "conversion failures differ by merge mode");
assert.deepEqual(incremental, canonical, "same-input incremental replay differs from canonical output");
for (const report of [incremental, batch]) {
  assert.deepEqual(Object.keys(report).filter((file) => file !== "total").map((file) => relative(".", file)).sort(), sources);
  for (const [metric, floor] of Object.entries(thresholds)) assert(report.total[metric].pct >= floor, metric);
}
const differences = {};
for (const [file, metrics] of Object.entries(incremental)) {
  if (file === "total") continue;
  const name = relative(".", file);
  for (const metric of Object.keys(thresholds)) {
    const a = metrics[metric], b = batch[file][metric];
    if (a.total !== b.total || a.covered !== b.covered || a.skipped !== b.skipped) {
      (differences[name] ??= {})[metric] = { incremental: a, batch: b };
    }
  }
}
console.log(JSON.stringify({
  files: Object.keys(manifest).length,
  bytes: Object.values(manifest).reduce((sum, row) => sum + row.bytes, 0),
  scripts: Object.values(manifest).reduce((sum, row) => sum + row.scripts, 0),
  sources, thresholds, incremental: incremental.total, batch: batch.total, differences, diagnostics, manifest,
}, null, 2));
