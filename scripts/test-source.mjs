import { spawn } from "node:child_process";
import { cp, mkdir, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { removeStaleWorkspaces, workspacePrefix } from "./test-workspaces.mjs";
import { availableParallelism } from "node:os";
import { basename, dirname, join, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const sourceFiles = process.argv.slice(2);
if (!sourceFiles.length || sourceFiles.some((file) => !file.startsWith("src/") || !file.endsWith(".test.ts") || file.includes(".."))) {
  throw new Error("Specify repository src/**/*.test.ts files");
}

// node:test parallelizes only across files, so one large file would pin the
// whole suite to a single core. These files run as several processes, each
// registering every Nth top-level test; together the shards run each test once.
const SHARDS = new Map([
  ["src/core/tasks/task.test.ts", 12],
  ["src/cli/cli.test.ts", 12],
  ["src/core/tasks/lifecycle-worktree.test.ts", 4],
  ["src/cli/command.test.ts", 4],
]);

const SHARD_TEST_MODULE = `import real from "node:test";
export * from "node:test";
const { index, total } = globalThis.__apkTestShard;
let registered = 0;
const select = (register) => (...args) => (registered++ % total === index ? register(...args) : undefined);
const test = Object.assign(select(real), {
  skip: select(real.skip), todo: select(real.todo), only: select(real.only), mock: real.mock,
});
export { test, test as it };
export default test;
`;

function shardEntry(testFile, shardModule, index, total) {
  const target = JSON.stringify(pathToFileURL(testFile).href);
  return `import { registerHooks } from "node:module";
globalThis.__apkTestShard = { index: ${index}, total: ${total} };
registerHooks({
  resolve(specifier, context, nextResolve) {
    return specifier === "node:test" && context.parentURL === ${target}
      ? { url: ${JSON.stringify(pathToFileURL(shardModule).href)}, shortCircuit: true }
      : nextResolve(specifier, context);
  },
});
await import(${target});
`;
}

async function writeTestEntries(output, workspace) {
  const shardModule = join(workspace, "shard-test.mjs");
  await writeFile(shardModule, SHARD_TEST_MODULE);
  const entries = [];
  for (const file of sourceFiles) {
    const testFile = join(output, relative("src", file).replace(/\.ts$/, ".js"));
    const total = SHARDS.get(file) ?? 1;
    if (total === 1) {
      entries.push(testFile);
      continue;
    }
    for (let index = 0; index < total; index += 1) {
      const entry = join(dirname(testFile), `${basename(testFile, ".test.js")}.shard-${index}.test.mjs`);
      await writeFile(entry, shardEntry(testFile, shardModule, index, total));
      entries.push(entry);
    }
  }
  return entries;
}

async function run(args, env = process.env) {
  const child = spawn(process.execPath, args, { cwd: root, stdio: "inherit", env });
  // Outlive the child on interruption so the cleanup below still runs.
  const forward = (signal) => child.kill(signal);
  process.on("SIGINT", forward).on("SIGTERM", forward);
  try {
    return await new Promise((resolveExit, reject) => {
      child.once("error", reject);
      child.once("exit", (code, signal) => resolveExit(code ?? (signal ? 1 : 0)));
    });
  } finally {
    process.off("SIGINT", forward).off("SIGTERM", forward);
  }
}

const cache = join(root, "node_modules/.cache");
await mkdir(cache, { recursive: true });
await removeStaleWorkspaces(cache);
const workspace = await mkdtemp(join(cache, workspacePrefix));
try {
  await writeFile(join(workspace, "package.json"), await readFile(join(root, "package.json")));
  const output = join(workspace, "dist");
  // Only the test processes need to report source coverage to c8.
  const compilerEnv = { ...process.env };
  delete compilerEnv.NODE_V8_COVERAGE;
  const compilation = await run([
    join(root, "node_modules/typescript/bin/tsc"), "-p", join(root, "tsconfig.json"),
    // Coverage stores every loaded source map once per process, so sources
    // stay out of the maps; c8 reads them from src/ instead.
    "--outDir", output, "--sourceMap",
  ], compilerEnv);
  if (compilation !== 0) {
    process.exitCode = compilation;
  } else {
    await cp(join(root, "src/core/templates"), join(output, "core/templates"), {
      recursive: true,
      filter: async (path) => (await stat(path)).isDirectory() || path.endsWith(".hbs"),
    });
    const entries = await writeTestEntries(output, workspace);
    process.exitCode = await run([
      "--enable-source-maps", "--test", `--test-concurrency=${availableParallelism()}`,
      "--test-reporter=./scripts/test-reporter.mjs", ...entries,
    ]);
  }
} finally {
  await rm(workspace, { recursive: true, force: true, maxRetries: 5, retryDelay: 20 });
}
