// Count invocation-local snapshot starts without editing the measured builds.
const fs = require("node:fs/promises");
const readFile = fs.readFile;
let starts = 0;
fs.readFile = function (path, ...rest) {
  if (String(path).endsWith("/.agentic/config.json") && /at run .*tasks\/diagnostics\.js:/.test(new Error().stack)) starts++;
  return readFile.call(this, path, ...rest);
};
require("node:module").syncBuiltinESMExports();
process.on("exit", () => process.stderr.write("A18-captures=" + starts + "\n"));
