// Only the supplemental disposable two-checkout control loads this delay.
const fs = require("node:fs/promises");
const { setTimeout } = require("node:timers/promises");
const appendFile = fs.appendFile;
let once = true;
fs.appendFile = async function (file, ...args) {
  if (once && String(file).endsWith("/.agentic/verification-runs.jsonl")) {
    once = false;
    const marker = process.env.FIXTURE_APPEND;
    await fs.writeFile(marker, "held");
    for (let i = 0; i < 1500 && !require("node:fs").existsSync(marker + ".resume"); i++) await setTimeout(20);
  }
  return appendFile(file, ...args);
};
require("node:module").syncBuiltinESMExports();
