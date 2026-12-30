import { execFile } from "node:child_process";
import { lstat } from "node:fs/promises";
import { posix } from "node:path";
import { resolveContainedAgenticPath } from "../config/paths.js";

// Keep this leaf independent of the lifecycle writer at runtime.
const journal: typeof import("../tasks/verification-runs.js").VERIFICATION_RUNS_PATH = ".agentic/verification-runs.jsonl";
const lock: typeof import("../tasks/verification-runs.js").VERIFICATION_RUNS_LOCK_PATH = ".agentic/verification-runs.append.lock";
const logs = ".agentic/verify";
export const APK_SCRATCH_IGNORE_ENTRY = "/tmp/apk/";

interface OperationalPath {
  path: string;
  directory?: boolean;
  keep?: boolean;
  ignore?: string;
  inspect?: false;
  excludeContext?: false;
}

const paths: readonly OperationalPath[] = [
  { path: ".tasks/.apk.lock" },
  { path: ".agentic/agents.jsonl" },
  { path: ".agentic/runs.jsonl" },
  { path: ".agentic/agents", directory: true, keep: true },
  { path: ".agentic/runs", directory: true, keep: true },
  { path: ".agentic/evidence.jsonl" },
  { path: journal },
  { path: lock },
  { path: logs, directory: true },
  { path: ".agentic/task-baselines.jsonl" },
  { path: ".agentic/task-reconciliations.jsonl" },
  { path: ".agentic/task-recoveries.jsonl" },
  { path: ".agentic/evidence.append.lock" },
  { path: ".agentic/reviews", directory: true },
  { path: ".agentic/sessions", directory: true },
  { path: ".agentic/perf", directory: true },
  { path: ".agentic/workspaces", directory: true },
  { path: ".apk-workspaces", directory: true, ignore: ".apk-workspaces/" },
  { path: "tmp/apk", directory: true, ignore: APK_SCRATCH_IGNORE_ENTRY, inspect: false },
  { path: "docs/audit-report.md", excludeContext: false },
  { path: "docs/project-map.md", excludeContext: false },
];

export const APK_OPERATIONAL_IGNORE_ENTRIES: readonly string[] = paths.flatMap(({ path, directory, keep, ignore }) => [
  ignore ?? (directory ? `${path}/*` : path),
  ...(keep ? [`!${path}/.gitkeep`] : []),
]);
export const TRACKED_OPERATIONAL_SPECS = paths.filter((entry) => entry.inspect !== false).map(({ path }) => path);

export function isOperationalContextPath(input: string): boolean {
  // Context uses join(root, path), where a leading slash still names a child.
  const normalized = posix.normalize(input.replace(/\\/g, "/")).replace(/^\/+/, "");
  if (normalized === ".." || normalized.startsWith("../")) return true;
  return paths.some(({ path, directory, excludeContext }) => excludeContext !== false
    && (normalized === path || (directory && normalized.startsWith(path + "/"))));
}

interface IgnoreMatch {
  source: string;
  line: string;
  pattern: string;
}

export function runCheckIgnore(
  rootDirectory: string,
  probePaths: readonly string[],
): Promise<{ code: number; stdout: string }> {
  return new Promise((resolveResult, reject) => {
    const input = `${probePaths.join("\0")}\0`;
    const child = execFile(
      "git",
      ["check-ignore", "--no-index", "--verbose", "--non-matching", "-z", "--stdin"],
      {
        cwd: rootDirectory,
        env: { ...process.env, LC_ALL: "C", GIT_OPTIONAL_LOCKS: "0" },
        encoding: "buffer",
        maxBuffer: 1024 * 1024,
        timeout: 5000,
        windowsHide: true,
      },
      (error, stdout) => {
        if (error && (typeof error.code !== "number" || error.killed || error.signal)) {
          reject(error);
          return;
        }
        try {
          resolveResult({
            code: error && typeof error.code === "number" ? error.code : 0,
            stdout: new TextDecoder("utf-8", { fatal: true }).decode(stdout),
          });
        } catch (decodeError: unknown) {
          reject(decodeError);
        }
      },
    );
    child.stdin?.on("error", () => {});
    child.stdin?.end(input);
  });
}

export function parseCheckIgnoreOutput(
  raw: string,
  probePaths: readonly string[],
): Map<string, IgnoreMatch> | undefined {
  const fields = raw.split("\0");
  if (fields.at(-1) !== "") return undefined;
  const body = fields.slice(0, -1);
  if (body.length !== probePaths.length * 4) return undefined;

  const matches = new Map<string, IgnoreMatch>();
  for (let index = 0; index < body.length; index += 4) {
    const [source, line, pattern, pathname] = body.slice(index, index + 4);
    if (probePaths[index / 4] !== pathname) return undefined;
    if (source === "") {
      if (line !== "" || pattern !== "") return undefined;
      continue;
    }
    if (!/^\d+$/.test(line) || pattern === "" || matches.has(pathname)) return undefined;
    matches.set(pathname, { source, line, pattern });
  }
  return matches;
}

/** Read-only samples describe current policy. Only an exact path check can authorize a log. */
export async function inspectVerificationPaths(root: string, git: boolean): Promise<string[]> {
  const diagnostics: string[] = [];
  try {
    const stat = await lstat(await resolveContainedAgenticPath(root, lock));
    const age = Math.max(0, Math.floor((Date.now() - stat.mtimeMs) / 1000));
    diagnostics.push(`${lock} present (age ${age}s). Check the writer and preserve its journal. Age alone cannot establish abandonment.`);
  } catch (error) {
    if (!(error instanceof Error && "code" in error && error.code === "ENOENT")) {
      diagnostics.push(`Cannot safely inspect ${lock}. Check containment and permissions.`);
    }
  }
  if (!git) return diagnostics;
  const targets = [journal, lock, `${logs}/apk-probe`, `${logs}/apk-probe.log`];
  const visible = [".agentic/config.json", ".agentic/agents/.gitkeep", ".agentic/runs/.gitkeep"];
  const probes = [...targets, ...visible];
  try {
    const response = await runCheckIgnore(root, probes);
    const matches = parseCheckIgnoreOutput(response.stdout, probes);
    if (!matches || (response.code !== 0 && response.code !== 1)) throw new Error("unknown Git response");
    for (const path of probes) {
      const match = matches.get(path);
      const reason = match ? `${match.source}:${match.line}:${match.pattern}` : "no rule";
      const ignored = match && !match.pattern.startsWith("!");
      if (visible.includes(path)) {
        if (ignored) diagnostics.push(`${path} must stay trackable. Hidden by ${reason}.`);
      } else if (!ignored) {
        diagnostics.push(`${path} is not ignored (${reason}). Preview apk adopt and check later negations.`);
      } else if (match.source !== ".gitignore" || match.pattern !== (path.startsWith(logs + "/") ? logs + "/*" : path)) {
        diagnostics.push(`${path} is ignored via an alternate rule (${reason}). Verify coverage on a clean checkout.`);
      }
    }
  } catch {
    diagnostics.push("Effective verification ignore inspection unavailable. Inspect Git before writing logs.");
  }
  return diagnostics;
}
