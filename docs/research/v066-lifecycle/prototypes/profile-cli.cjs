// Coarse wall-time spans (may overlap). Outputs counters only, no journal
// payload, environment, full paths, Git args beyond subcommand, or CLI stdout.
const fs = require("node:fs");
const fsp = require("node:fs/promises");
const cp = require("node:child_process");
const { syncBuiltinESMExports } = require("node:module");
const { promisify } = require("node:util");
const { basename } = require("node:path");
const started = process.hrtime.bigint();
const counters = {};
function add(key, start, bytes = 0) {
  const entry = counters[key] ??= { count: 0, wallMsSum: 0, bytes: 0 };
  entry.count++;
  entry.wallMsSum += Number(process.hrtime.bigint() - start) / 1e6;
  entry.bytes += bytes;
}

for (const name of ["lstat", "stat", "realpath", "readdir", "opendir", "open", "readFile"]) {
  const method = fsp[name];
  fsp[name] = async function (path, ...args) {
    const start = process.hrtime.bigint();
    let bytes = 0;
    try {
      const value = await method(path, ...args);
      if (typeof value === "string" && name === "readFile") bytes = Buffer.byteLength(value);
      if (Buffer.isBuffer(value)) bytes = value.length;
      if (name === "open") {
        const read = value.readFile.bind(value);
        value.readFile = async function (...readArgs) {
          const readStart = process.hrtime.bigint();
          const data = await read(...readArgs);
          add("fd.readFile", readStart, Buffer.byteLength(data));
          return data;
        };
      }
      return value;
    } finally {
      add("fs." + name, start, bytes);
      if (name === "readFile" || name === "open") {
        const file = basename(String(path));
        if (file.endsWith(".jsonl")) add(name + ":" + file, start, bytes);
      }
    }
  };
}
const parse = JSON.parse;
JSON.parse = function (value, ...args) {
  const start = process.hrtime.bigint();
  try { return parse(value, ...args); }
  finally { add("JSON.parse", start, typeof value === "string" ? Buffer.byteLength(value) : 0); }
};
for (const name of ["execFile", "spawn", "spawnSync", "execFileSync"]) {
  const method = cp[name];
  function record(program, args, proc, start) {
    if (basename(program) !== "git") return;
    const subcommand = args?.[0] === "-C" ? args[2] : args?.[0];
    const done = () => {
      add("git", start);
      add("git:" + subcommand, start);
    };
    if (name.endsWith("Sync")) done();
    else proc.once("close", done);
  }
  cp[name] = function (program, args, ...rest) {
    const start = process.hrtime.bigint();
    const proc = method.call(this, program, args, ...rest);
    record(program, args, proc, start);
    return proc;
  };
  if (method[promisify.custom]) {
    cp[name][promisify.custom] = function (program, args, ...rest) {
      const start = process.hrtime.bigint();
      const result = method[promisify.custom](program, args, ...rest);
      record(program, args, result.child, start);
      return result;
    };
  }
}
syncBuiltinESMExports();
process.once("exit", (code) => {
  fs.writeFileSync(process.env.APK_PROFILE_OUT, JSON.stringify({
    node: process.version, code, counters, usage: process.resourceUsage(),
    measuredMs: Number(process.hrtime.bigint() - started) / 1e6
  }));
});
