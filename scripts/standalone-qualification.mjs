#!/usr/bin/env node
/**
 * Standalone qualification harness for Agentic Project Kit releases.
 *
 * It installs a package into isolated pnpm consumers, runs the required
 * matrix from docs/releases/intermediate.md against disposable Git fixtures,
 * and emits redacted, revision-bound evidence.
 *
 * Usage:
 *   node scripts/standalone-qualification.mjs --help
 */

import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import {
  access,
  cp,
  lstat,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  realpath,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import { constants as fsConstants } from "node:fs";
import { createRequire } from "node:module";
import { arch, homedir, platform, tmpdir } from "node:os";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs as parseNodeArgs } from "node:util";

export const QUALIFICATION_PROTOCOL = "apk-standalone-qualification-v1";
export const REQUIRED_ROWS = Object.freeze([
  "install-and-provenance",
  "bootstrap",
  "local-operation",
  "independent-review",
  "contracts",
  "upgrade-and-recovery",
]);
export const SUPPORTED_MODES = Object.freeze(["local", "pre-tag-sha", "post-tag-ref"]);

const SCRIPT_PATH = fileURLToPath(import.meta.url);
const DEFAULT_PRIOR_REF = "v0.6.6";
const MAX_CAPTURE_BYTES = 8 * 1024 * 1024;
const FORBIDDEN_RUNTIME_DEPENDENCIES = /(?:orchestrator|herdr|rigops|software[-_]?factory|nuts[-_]?garden|translator[-_]?agent|media[-_]?core)/i;

const REQUIRED_ROW_EVIDENCE = Object.freeze({
  "install-and-provenance": ["mode", "packageSpecifier", "manifest", "lockfile", "freshStore", "frozenReinstall", "dist", "aliases", "toolchain", "sourceRevision"],
  "bootstrap": ["init", "adoptPreview", "adoptApply", "sync", "lint", "doctor", "status", "selfAdoption"],
  "local-operation": ["human", "worker", "runtimeDependencies", "networkIsolation"],
  "independent-review": ["ambiguousRefusal", "changesRequested", "fixHandoff", "newVerification", "freshPass", "advisory", "gate", "done"],
  "contracts": ["help", "gateText", "gateJson", "workerV1", "omissionMarker", "blockedRoles", "refusals", "bidirectional", "oldTagLimits"],
  "upgrade-and-recovery": ["priorStable", "preceding", "readExisting", "currentWrite", "rollbackRead", "mixedWriterPolicy"],
});

export class QualificationCommandError extends Error {
  constructor(message, details) {
    super(message);
    this.name = "QualificationCommandError";
    this.details = details;
  }
}

function isRecord(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function ensure(condition, message) {
  if (!condition) throw new Error(message);
}

function compareVersions(left, right) {
  const parse = (value) => String(value).replace(/^v/, "").split(/[.+-]/).slice(0, 3).map((part) => Number.parseInt(part, 10) || 0);
  const a = parse(left);
  const b = parse(right);
  for (let index = 0; index < 3; index += 1) {
    if (a[index] !== b[index]) return a[index] > b[index] ? 1 : -1;
  }
  return 0;
}

function satisfiesRange(version, range) {
  const tokens = String(range).split("||").map((entry) => entry.trim()).filter(Boolean);
  if (tokens.length === 0) return true;
  return tokens.some((token) => {
    if (token === "*" || token === "latest") return true;
    const match = /^(>=|>|<=|<|=|\^|~)?\s*(.+)$/.exec(token);
    if (!match) return false;
    const operator = match[1] ?? "=";
    const target = match[2].trim();
    const comparison = compareVersions(version, target);
    if (operator === ">=") return comparison >= 0;
    if (operator === ">") return comparison > 0;
    if (operator === "<=") return comparison <= 0;
    if (operator === "<") return comparison < 0;
    if (operator === "=") return comparison === 0;
    const current = String(version).replace(/^v/, "").split(/[.+-]/).slice(0, 3).map((part) => Number.parseInt(part, 10) || 0);
    const wanted = target.replace(/^v/, "").split(/[.+-]/).slice(0, 3).map((part) => Number.parseInt(part, 10) || 0);
    if (operator === "^") return current[0] === wanted[0] && comparison >= 0;
    if (operator === "~") return current[0] === wanted[0] && current[1] === wanted[1] && comparison >= 0;
    return false;
  });
}

export function expectedVersionFromTag(tag) {
  const match = /^v(\d+\.\d+\.\d+)([a-d])?$/.exec(String(tag));
  if (!match) {
    throw new Error("Use an explicit release tag such as v0.6.6 or v0.6.6a, never a range, branch, or bare SHA.");
  }
  return match[2] ? `${match[1]}+${match[2]}` : match[1];
}

export function classifyCheckoutStatus(statusText, allowedUntracked = []) {
  const allowed = allowedUntracked.map((entry) => String(entry).replace(/\\/g, "/").replace(/^\.\//, ""));
  const violations = [];
  const matchedAllowed = new Set();
  for (const line of String(statusText).split(/\r?\n/).filter(Boolean)) {
    const code = line.slice(0, 2);
    let path = line.slice(3);
    if (path.startsWith('"') && path.endsWith('"')) {
      try {
        path = JSON.parse(path);
      } catch {
        // Keep the raw quoted path for the diagnostic.
      }
    }
    path = path.replace(/\\/g, "/");
    if (code === "??") {
      const match = allowed.find((entry) => path === entry || (entry.endsWith("/") && path.startsWith(entry)));
      if (match) {
        matchedAllowed.add(match);
        continue;
      }
      violations.push(`untracked ${path}`);
    } else {
      violations.push(`tracked ${code.trim() || "changed"} ${path}`);
    }
  }
  return {
    clean: violations.length === 0,
    violations,
    allowedUntracked: [...matchedAllowed].sort(),
    statusSha256: hashText(String(statusText)),
  };
}

// Work help prints its invocation inline or on the next line. Require the
// worker form, since a result-only usage line does not describe issuance.
export function hasWorkUsage(stdout) {
  return /^Usage:(?:[ \t]+|[ \t]*\r?\n[ \t]*)apk work <task-id>(?=[ \t]|$)/im.test(stdout);
}

export function parseGateJsonProbe(result) {
  const exitCode = result?.exitCode;
  const stdout = String(result?.stdout ?? "").trim();
  const diagnostic = `${result?.stderr ?? ""}\n${result?.stdout ?? ""}`;
  if (!Number.isInteger(exitCode) || (exitCode !== 0 && exitCode !== 1)) {
    return { valid: false, supported: false, unexpectedExit: true, exitCode };
  }
  if (stdout.startsWith("{")) {
    try {
      const payload = JSON.parse(stdout);
      if (payload?.protocol === "apk-task-gate-v1" && typeof payload.passed === "boolean") {
        return { valid: true, supported: true, exitCode, payload };
      }
      return { valid: false, supported: false, exitCode, reason: "JSON output is not apk-task-gate-v1" };
    } catch {
      return { valid: false, supported: false, exitCode, reason: "gate JSON output is malformed" };
    }
  }
  if (exitCode === 1 && /Unknown option|--json/i.test(diagnostic)) {
    return { valid: true, supported: false, documentedRefusal: true, exitCode };
  }
  return { valid: false, supported: false, exitCode, reason: "unexpected gate JSON probe output" };
}

export function selectUpgradeInstallEnvironment(currentPrepared, environments) {
  return currentPrepared?.kind === "local" ? environments.offlineEnv : environments.networkEnv;
}

export function parseLockedDirectDependencies(lockText) {
  const dependenciesSection = /\n    dependencies:\n([\s\S]*?)(?=\n    [A-Za-z]|\npackages:|\nsnapshots:|$)/.exec(String(lockText))?.[1] ?? "";
  const entries = {};
  const pattern = /^      ([^\n:]+):\n        specifier: ([^\n]+)\n        version: ([^\n]+)$/gm;
  for (const match of dependenciesSection.matchAll(pattern)) {
    const version = match[3].trim().replace(/^['"]|['"]$/g, "").split("(")[0];
    entries[match[1].trim()] = {
      specifier: match[2].trim().replace(/^['"]|['"]$/g, ""),
      version,
    };
  }
  return entries;
}

export async function verifyLocalDependencyLockfile(packageDir, directDependencyVersions, directNames = Object.keys(directDependencyVersions)) {
  const lockPath = join(packageDir, "pnpm-lock.yaml");
  let lockText;
  try {
    lockText = await readFile(lockPath, "utf8");
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") {
      return { lockfileChecked: false, reason: "pnpm-lock.yaml absent" };
    }
    throw error;
  }
  const locked = parseLockedDirectDependencies(lockText);
  const checked = {};
  for (const name of directNames) {
    const installed = directDependencyVersions[name];
    ensure(installed, `Production dependency ${name} is not installed for local replay.`);
    const expected = locked[name];
    ensure(expected, `pnpm-lock.yaml does not pin direct production dependency ${name}.`);
    ensure(expected.version === installed, `Local replay dependency mismatch for ${name}: lockfile pins ${expected.version} but installed copy is ${installed}.`);
    ensure(satisfiesRange(installed, expected.specifier), `Installed ${name}@${installed} does not satisfy lockfile specifier ${expected.specifier}.`);
    checked[name] = { specifier: expected.specifier, lockedVersion: expected.version, installedVersion: installed };
  }
  return { lockfileChecked: true, dependencies: checked, lockfileSha256: hashText(lockText) };
}

function readOptionValue(argv, index, flag) {
  const value = argv[index + 1];
  if (value === undefined || value.startsWith("-")) throw new Error(`${flag} requires a value.`);
  return value;
}

function assertSingleOption(seen, flag) {
  if (seen.has(flag)) throw new Error(`Duplicate option: ${flag}`);
  seen.add(flag);
}

export function parseQualificationArgs(argv) {
  const options = {
    mode: undefined,
    ref: undefined,
    packageDir: undefined,
    priorRef: DEFAULT_PRIOR_REF,
    priorPackageDir: undefined,
    precedingRef: undefined,
    precedingPackageDir: undefined,
    output: undefined,
    json: false,
    keepFixtures: false,
    allowNetworkFallback: false,
    allowUntracked: [],
    help: false,
  };
  const seen = new Set();
  for (let index = 0; index < argv.length; index += 1) {
    const flag = argv[index];
    switch (flag) {
      case "--help":
      case "-h":
        options.help = true;
        break;
      case "--mode":
        assertSingleOption(seen, flag);
        options.mode = readOptionValue(argv, index, flag);
        index += 1;
        break;
      case "--ref":
        assertSingleOption(seen, flag);
        options.ref = readOptionValue(argv, index, flag);
        index += 1;
        break;
      case "--package-dir":
        assertSingleOption(seen, flag);
        options.packageDir = readOptionValue(argv, index, flag);
        index += 1;
        break;
      case "--prior-ref":
        assertSingleOption(seen, flag);
        options.priorRef = readOptionValue(argv, index, flag);
        index += 1;
        break;
      case "--prior-package-dir":
        assertSingleOption(seen, flag);
        options.priorPackageDir = readOptionValue(argv, index, flag);
        index += 1;
        break;
      case "--preceding-ref":
        assertSingleOption(seen, flag);
        options.precedingRef = readOptionValue(argv, index, flag);
        index += 1;
        break;
      case "--preceding-package-dir":
        assertSingleOption(seen, flag);
        options.precedingPackageDir = readOptionValue(argv, index, flag);
        index += 1;
        break;
      case "--output":
        assertSingleOption(seen, flag);
        options.output = readOptionValue(argv, index, flag);
        index += 1;
        break;
      case "--json":
        options.json = true;
        break;
      case "--keep-fixtures":
        options.keepFixtures = true;
        break;
      case "--allow-network-fallback":
        options.allowNetworkFallback = true;
        break;
      case "--allow-untracked":
        options.allowUntracked.push(readOptionValue(argv, index, flag));
        index += 1;
        break;
      default:
        throw new Error(`Unknown option: ${flag}`);
    }
  }
  if (options.help) return options;
  if (!options.mode || !SUPPORTED_MODES.includes(options.mode)) {
    throw new Error(`--mode must be one of: ${SUPPORTED_MODES.join(", ")}.`);
  }
  if (options.mode === "pre-tag-sha") {
    if (!options.ref || !/^[a-f0-9]{40}$/.test(options.ref)) {
      throw new Error("--mode pre-tag-sha requires --ref with a full 40-character lowercase commit SHA.");
    }
  } else if (options.mode === "post-tag-ref") {
    if (!options.ref) throw new Error("--mode post-tag-ref requires --ref with an explicit release tag such as v0.6.6a.");
    expectedVersionFromTag(options.ref);
  } else if (options.ref !== undefined) {
    throw new Error("--ref is only valid for pre-tag-sha and post-tag-ref install modes.");
  }
  if (options.mode === "local" && options.priorPackageDir === undefined && !options.priorRef) {
    throw new Error("Local replay requires --prior-ref or --prior-package-dir for the previous stable build.");
  }
  if (options.precedingPackageDir !== undefined && !options.precedingRef) {
    options.precedingRef = "preceding";
  }
  options.allowUntracked = options.allowUntracked.map((value) => {
    const normalized = value.replace(/\\/g, "/").replace(/^\.\//, "");
    if (!normalized || normalized.startsWith("/") || normalized.split("/").includes("..")) {
      throw new Error(`--allow-untracked must name a contained relative path: ${value}`);
    }
    return normalized;
  });
  options.packageDir = resolve(options.packageDir ?? process.cwd());
  if (options.priorPackageDir) options.priorPackageDir = resolve(options.priorPackageDir);
  if (options.precedingPackageDir) options.precedingPackageDir = resolve(options.precedingPackageDir);
  if (options.output) options.output = resolve(options.output);
  return options;
}

function shellDisplayArg(value) {
  const text = String(value);
  if (/^[A-Za-z0-9_./:=+,@%+-]+$/.test(text)) return text;
  return `'${text.replace(/'/g, `'\\''`)}'`;
}

function createRedactor(roots) {
  const unique = [...new Set(roots.filter((entry) => typeof entry === "string" && entry.length > 0))];
  const [primary, ...secondary] = unique;
  const replacements = [
    ...(primary ? [{ pattern: primary, label: "<fixture>" }] : []),
    ...secondary
      .sort((left, right) => right.length - left.length)
      .map((entry, index) => ({ pattern: entry, label: `<path-${index + 1}>` })),
  ];
  return (value) => {
    let text = String(value ?? "");
    for (const { pattern, label } of replacements) {
      const variants = new Set([pattern, pattern.replace(/\\/g, "/"), resolve(pattern)]);
      for (const variant of variants) {
        if (variant) text = text.split(variant).join(label);
      }
    }
    text = text
      .replace(/\b(?:ghp|gho|ghu|ghs|github_pat)_[A-Za-z0-9_]+/g, "[REDACTED_TOKEN]")
      .replace(/\bBearer\s+[A-Za-z0-9._~+/=-]+/gi, "Bearer [REDACTED]")
      .replace(/https?:\/\/[^/\s:@]+:[^/\s@]+@/g, "https://[REDACTED]@");
    return text;
  };
}

export function redactText(value, roots = []) {
  return createRedactor(roots)(value);
}

export function hashText(value) {
  return createHash("sha256").update(value).digest("hex");
}

function hashBytes(value) {
  return createHash("sha512").update(value).digest("base64");
}

function truncateRedacted(value, redactor, limit = 500) {
  const text = redactor(value).replace(/\r\n/g, "\n").trim();
  if (text.length <= limit) return text;
  return `${text.slice(0, limit)}… [truncated]`;
}

async function runCommandBuffer(command, args, options) {
  const {
    cwd = process.cwd(),
    env = process.env,
    timeoutMs = 120000,
    maxCaptureBytes = MAX_CAPTURE_BYTES,
  } = options;
  const started = Date.now();
  return new Promise((resolvePromise, rejectPromise) => {
    let child;
    try {
      child = spawn(command, args, {
        cwd,
        env,
        stdio: ["ignore", "pipe", "pipe"],
      });
    } catch (error) {
      rejectPromise(error);
      return;
    }
    const stdoutChunks = [];
    const stderrChunks = [];
    let stdoutBytes = 0;
    let stderrBytes = 0;
    let overflow = false;
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      try {
        child.kill("SIGKILL");
      } catch {
        // Process already exited.
      }
    }, Math.max(1000, timeoutMs));
    timer.unref?.();
    child.stdout.on("data", (chunk) => {
      stdoutBytes += chunk.length;
      if (stdoutBytes > maxCaptureBytes) {
        overflow = true;
        try {
          child.kill("SIGKILL");
        } catch {
          // Process already exited.
        }
      } else {
        stdoutChunks.push(chunk);
      }
    });
    child.stderr.on("data", (chunk) => {
      stderrBytes += chunk.length;
      if (stderrBytes > maxCaptureBytes) {
        overflow = true;
        try {
          child.kill("SIGKILL");
        } catch {
          // Process already exited.
        }
      } else {
        stderrChunks.push(chunk);
      }
    });
    child.once("error", (error) => {
      clearTimeout(timer);
      rejectPromise(error);
    });
    child.once("close", (code, signal) => {
      clearTimeout(timer);
      const stdout = Buffer.concat(stdoutChunks);
      const stderr = Buffer.concat(stderrChunks);
      resolvePromise({
        exitCode: code ?? (signal ? 1 : 0),
        signal: signal ?? null,
        stdout: stdout.toString("utf8"),
        stderr: stderr.toString("utf8"),
        stdoutBytes,
        stderrBytes,
        stdoutSha256: createHash("sha256").update(stdout).digest("hex"),
        stderrSha256: createHash("sha256").update(stderr).digest("hex"),
        durationMs: Date.now() - started,
        timedOut,
        overflow,
      });
    });
  });
}

export async function runCommand(query) {
  const { command, args = [], cwd, env, timeoutMs } = query;
  const result = await runCommandBuffer(command, args, { cwd, env, timeoutMs });
  return { command, args, cwd, ...result };
}

function describeCommand(command, args, redactor) {
  return redactor([command, ...args].map((entry) => shellDisplayArg(entry)).join(" "));
}

async function runCheckedCommand(meta, query) {
  const { expectedExit = 0, outputLimit = 500 } = query;
  const result = await runCommand(query);
  if (result.timedOut || result.overflow) {
    throw new QualificationCommandError(
      `Qualification command ${meta.id} ${result.timedOut ? "timed out" : "exceeded the output capture bound"}: ${describeCommand(result.command, result.args, meta.redactor)}`,
      { meta, result },
    );
  }
  if (result.exitCode !== expectedExit) {
    throw new QualificationCommandError(
      `Qualification command ${meta.id} exited ${result.exitCode}, expected ${expectedExit}: ${describeCommand(result.command, result.args, meta.redactor)}\n${truncateRedacted(result.stderr || result.stdout, meta.redactor, 1200)}`,
      { meta, result },
    );
  }
  if (meta.row) {
    meta.row.observations.push({
      id: meta.id,
      command: describeCommand(result.command, result.args, meta.redactor),
      cwd: meta.redactor(result.cwd ?? process.cwd()),
      exitCode: result.exitCode,
      expectedExit,
      durationMs: result.durationMs,
      stdoutSha256: result.stdoutSha256,
      stderrSha256: result.stderrSha256,
      stdoutBytes: result.stdoutBytes,
      stderrBytes: result.stderrBytes,
      stdoutSummary: truncateRedacted(result.stdout, meta.redactor, outputLimit),
      ...(result.stderr.trim() ? { stderrSummary: truncateRedacted(result.stderr, meta.redactor, outputLimit) } : {}),
    });
  }
  return result;
}

async function executeStep(context, row, id, command, args, options = {}) {
  return runCheckedCommand({
    id,
    row,
    redactor: context.redactor,
  }, {
    command,
    args,
    cwd: options.cwd,
    env: options.env ?? context.baseEnv,
    timeoutMs: options.timeoutMs ?? 120000,
    expectedExit: options.expectedExit ?? 0,
    outputLimit: options.outputLimit ?? 500,
  });
}

async function executeProbe(context, row, id, command, args, options = {}) {
  const result = await runCommand({
    command,
    args,
    cwd: options.cwd,
    env: options.env ?? context.baseEnv,
    timeoutMs: options.timeoutMs ?? 120000,
  });
  if (row) {
    row.observations.push({
      id,
      command: describeCommand(result.command, result.args, context.redactor),
      cwd: context.redactor(result.cwd ?? process.cwd()),
      exitCode: result.exitCode,
      expectedExit: result.exitCode,
      probe: true,
      durationMs: result.durationMs,
      stdoutSha256: result.stdoutSha256,
      stderrSha256: result.stderrSha256,
      stdoutBytes: result.stdoutBytes,
      stderrBytes: result.stderrBytes,
      stdoutSummary: truncateRedacted(result.stdout, context.redactor, options.outputLimit ?? 500),
      ...(result.stderr.trim() ? { stderrSummary: truncateRedacted(result.stderr, context.redactor, options.outputLimit ?? 500) } : {}),
    });
  }
  return result;
}

function normalizeForComparison(value) {
  if (Array.isArray(value)) return value.map(normalizeForComparison);
  if (!isRecord(value)) return value;
  return Object.fromEntries(Object.keys(value).sort().map((key) => [key, normalizeForComparison(value[key])]));
}

function jsonEqual(left, right) {
  return JSON.stringify(normalizeForComparison(left)) === JSON.stringify(normalizeForComparison(right));
}

export async function hashDirectory(root) {
  const files = {};
  async function walk(directory) {
    const entries = await readdir(directory, { withFileTypes: true }).catch((error) => {
      if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") return [];
      throw error;
    });
    for (const entry of entries.sort((left, right) => left.name.localeCompare(right.name))) {
      const fullPath = join(directory, entry.name);
      if (entry.isDirectory()) {
        await walk(fullPath);
      } else if (entry.isFile()) {
        const relativePath = relative(root, fullPath).split(sep).join("/");
        files[relativePath] = hashText(await readFile(fullPath));
      } else if (entry.isSymbolicLink()) {
        const relativePath = relative(root, fullPath).split(sep).join("/");
        files[relativePath] = `symlink:${hashText(await realpath(fullPath))}`;
      }
    }
  }
  await walk(root);
  const sorted = Object.fromEntries(Object.keys(files).sort().map((key) => [key, files[key]]));
  const treeHash = hashText(Object.entries(sorted).map(([path, digest]) => `${path}\0${digest}\n`).join(""));
  return { fileCount: Object.keys(sorted).length, treeHash, files: sorted };
}

export async function compareDistTrees(expectedDir, installedDir) {
  const expected = await hashDirectory(expectedDir);
  const installed = await hashDirectory(installedDir);
  const issues = [];
  for (const [path, digest] of Object.entries(expected.files)) {
    if (!(path in installed.files)) issues.push(`missing ${path}`);
    else if (installed.files[path] !== digest) issues.push(`mismatch ${path}`);
  }
  for (const path of Object.keys(installed.files)) {
    if (!(path in expected.files)) issues.push(`unexpected ${path}`);
  }
  if (issues.length > 0) {
    throw new Error(`Stale or mismatched installed dist: ${issues.slice(0, 8).join(", ")}${issues.length > 8 ? ` (+${issues.length - 8} more)` : ""}`);
  }
  ensure(expected.fileCount > 0, "Expected dist directory is empty.");
  return {
    fileCount: expected.fileCount,
    treeHash: expected.treeHash,
    installedTreeHash: installed.treeHash,
    files: expected.files,
  };
}

async function pathExists(path) {
  try {
    await access(path, fsConstants.F_OK);
    return true;
  } catch {
    return false;
  }
}

async function readJson(path) {
  return JSON.parse(await readFile(path, "utf8"));
}

async function gitOutput(context, args, options = {}) {
  const result = await executeStep(context, options.row ?? null, options.stepId ?? `git-${args[0]}`, context.gitBin, args, {
    cwd: options.cwd,
    env: options.env ?? context.gitEnv,
    expectedExit: options.expectedExit ?? 0,
  });
  return result.stdout.trim();
}

function packageRepoSlug(manifest) {
  const url = manifest.repository?.url ?? manifest.repository;
  if (typeof url !== "string") return undefined;
  const match = /github\.com[/:]([^/\s]+)\/([^/\s#]+?)(?:\.git)?$/i.exec(url);
  return match ? `${match[1]}/${match[2]}` : undefined;
}

async function assertGitDistClean(context, packageDir) {
  const inside = await runCommand({
    command: context.gitBin,
    args: ["rev-parse", "--is-inside-work-tree"],
    cwd: packageDir,
    env: context.gitEnv,
  });
  if (inside.exitCode !== 0 || inside.stdout.trim() !== "true") return { checked: false, reason: "not a Git worktree" };
  const status = await executeStep(context, context.currentRow, "dist-git-status", context.gitBin, [
    "status", "--porcelain", "--untracked-files=all", "--ignored=matching", "--", "dist",
  ], { cwd: packageDir, env: context.gitEnv, outputLimit: 1200 });
  ensure(status.stdout.trim() === "", `Stale dist: committed dist/ differs from the working tree in ${context.redactor(packageDir)}: ${truncateRedacted(status.stdout, context.redactor, 800)}`);
  return { checked: true, clean: true };
}

export function assertPreTagCheckout(context, packageDir, commitSha) {
  return assertReleaseCheckout(context, packageDir, commitSha, "pre-tag-sha");
}

async function assertReleaseCheckout(context, packageDir, commitSha, mode) {
  const preTag = mode === "pre-tag-sha";
  const prefix = preTag ? "pre-tag" : "post-tag";
  const inside = await runCommand({
    command: context.gitBin,
    args: ["rev-parse", "--is-inside-work-tree"],
    cwd: packageDir,
    env: context.gitEnv,
  });
  ensure(inside.exitCode === 0 && inside.stdout.trim() === "true", `--mode ${mode} requires --package-dir inside a Git checkout at the exact candidate SHA.`);
  const head = await gitOutput(context, ["rev-parse", "HEAD"], { cwd: packageDir, env: context.gitEnv, row: context.currentRow, stepId: prefix + "-head" });
  ensure(head === commitSha, `--mode ${mode} requires the exact candidate checkout: HEAD is ${head}, requested ${commitSha}.`);
  const status = await executeStep(context, context.currentRow, prefix + "-status", context.gitBin, [
    "status", "--porcelain", "--untracked-files=all",
  ], { cwd: packageDir, env: context.gitEnv, outputLimit: 1200 });
  const classification = classifyCheckoutStatus(status.stdout, preTag ? context.options.allowUntracked ?? [] : []);
  const advice = preTag ? " Declare only unrelated pre-existing untracked files with --allow-untracked." : "";
  ensure(classification.clean, `${preTag ? "Pre-tag" : "Post-tag"} checkout must be clean at ${commitSha}; found ${classification.violations.slice(0, 8).join(", ")}${classification.violations.length > 8 ? ` (+${classification.violations.length - 8} more)` : ""}.${advice}`);
  return {
    repository: "git",
    headSha: head,
    clean: true,
    allowedUntracked: classification.allowedUntracked,
    statusSha256: classification.statusSha256,
  };
}

async function collectLocalSourceRevision(context, packageDir) {
  const inside = await runCommand({
    command: context.gitBin,
    args: ["rev-parse", "--is-inside-work-tree"],
    cwd: packageDir,
    env: context.gitEnv,
  });
  if (inside.exitCode !== 0 || inside.stdout.trim() !== "true") {
    return { repository: "none", clean: false, statusSha256: hashText("not-a-git-worktree") };
  }
  const headResult = await runCommand({
    command: context.gitBin,
    args: ["rev-parse", "HEAD"],
    cwd: packageDir,
    env: context.gitEnv,
  });
  ensure(headResult.exitCode === 0 && /^[a-f0-9]{40}$/.test(headResult.stdout.trim()), "Local Git checkout HEAD could not be resolved for revision-bound evidence.");
  const status = await executeStep(context, context.currentRow, "source-revision-status", context.gitBin, [
    "status", "--porcelain", "--untracked-files=all",
  ], { cwd: packageDir, env: context.gitEnv, outputLimit: 1200 });
  const classification = classifyCheckoutStatus(status.stdout, context.options.allowUntracked ?? []);
  return {
    repository: "git",
    headSha: headResult.stdout.trim(),
    clean: classification.clean,
    violations: classification.violations,
    allowedUntracked: classification.allowedUntracked,
    statusSha256: classification.statusSha256,
  };
}

async function resolveLocalRef(context, repoDir, ref, row) {
  const commit = await gitOutput(context, ["rev-parse", "--verify", `${ref}^{commit}`], {
    cwd: repoDir, env: context.gitEnv, row, stepId: "resolve-ref-commit",
  });
  ensure(/^[a-f0-9]{40}$/.test(commit), `Local ref ${ref} did not resolve to one full commit SHA.`);
  const objectType = await runCommand({
    command: context.gitBin,
    args: ["cat-file", "-t", `refs/tags/${ref}`],
    cwd: repoDir,
    env: context.gitEnv,
  });
  return {
    commit,
    annotatedTag: objectType.exitCode === 0 && objectType.stdout.trim() === "tag",
    tagObject: objectType.exitCode === 0 && objectType.stdout.trim() === "tag"
      ? (await gitOutput(context, ["rev-parse", `refs/tags/${ref}`], { cwd: repoDir, env: context.gitEnv, row, stepId: "resolve-ref-tag-object" }))
      : undefined,
  };
}

export async function materializeLocalRef(input, repoDir, ref, destination, row) {
  const context = { ...input, gitEnv: { ...input.gitEnv, GIT_NO_REPLACE_OBJECTS: "1" } };
  const resolved = await resolveLocalRef(context, repoDir, ref, row);
  await mkdir(destination, { recursive: true });
  const candidates = ["package.json", "pnpm-lock.yaml", "README.md", "LICENSE", "dist"];
  const available = [];
  for (const candidate of candidates) {
    const check = await runCommand({
      command: context.gitBin,
      args: ["cat-file", "-e", `${resolved.commit}:${candidate}`],
      cwd: repoDir,
      env: context.gitEnv,
    });
    if (check.exitCode === 0) available.push(candidate);
  }
  ensure(available.includes("package.json") && available.includes("dist"), `Cannot materialize ${ref}: package.json or dist is missing.`);
  // pnpm checks overrides in the lock against the workspace from that same
  // revision. Only a successful empty lookup proves a legacy ref lacks it.
  const workspace = "pnpm-workspace.yaml";
  const entry = await gitOutput(context, ["ls-tree", resolved.commit, "--", workspace], {
    cwd: repoDir, row, stepId: "snapshot-workspace-entry",
  });
  const blob = /^100(?:644|755) blob ([0-9a-f]{40})\tpnpm-workspace\.yaml$/.exec(entry)?.[1];
  ensure(!entry || blob, "Snapshot pnpm-workspace.yaml must be a regular file.");
  if (blob) available.push(workspace);
  const archivePath = join(context.workRoot, "artifacts", `${basename(destination)}.tar`);
  await mkdir(dirname(archivePath), { recursive: true });
  await executeStep(context, row, "git-archive-ref", context.gitBin, [
    "archive", "--format=tar", `--output=${archivePath}`, resolved.commit, "--", ...available,
  ], { cwd: repoDir, env: context.gitEnv });
  await executeStep(context, row, "extract-ref-archive", "tar", ["-xf", archivePath, "-C", destination], {
    env: context.baseEnv,
  });
  if (blob) {
    const path = join(destination, workspace);
    ensure((await lstat(path)).isFile(), "Extracted pnpm-workspace.yaml must be a regular file.");
    const actual = await gitOutput(context, ["hash-object", "--no-filters", "--", path], {
      cwd: repoDir, row, stepId: "snapshot-workspace-blob",
    });
    ensure(actual === blob, "Extracted pnpm-workspace.yaml differs from the resolved Git blob.");
  }
  const manifest = await readJson(join(destination, "package.json"));
  return { dir: destination, commit: resolved.commit, annotatedTag: resolved.annotatedTag, tagObject: resolved.tagObject, manifest };
}

// A pnpm consumer links its package into a virtual store. Walk Node's search
// paths from each physical parent, stopping before the consumer's ancestors.
// Look up metadata directly even for packages that do not export package.json.
async function installedManifestPath(from, name, modules) {
  const paths = createRequire(join(from, "package.json")).resolve.paths(name) ?? [];
  for (const base of paths) {
    if (base !== modules && !base.startsWith(modules + sep)) break;
    let manifest;
    try {
      manifest = await realpath(join(base, name, "package.json"));
    } catch (error) {
      if (error.code === "ENOENT") continue;
      throw error;
    }
    ensure(manifest.startsWith(modules + sep), `Installed production dependency ${name} resolves outside the consumer.`);
    return manifest;
  }
  throw new Error(`Cannot resolve installed production dependency ${name} inside the consumer.`);
}

async function localManifestPath(name, bases) {
  for (const base of bases.filter(Boolean)) {
    try {
      const requireFrom = createRequire(join(base, "package.json"));
      return await realpath(requireFrom.resolve(`${name}/package.json`));
    } catch {
      try {
        return await realpath(join(base, "node_modules", name, "package.json"));
      } catch {
        // Try the next local packing root.
      }
    }
  }
  throw new Error(`Local replay cannot resolve production dependency ${name}; install production dependencies in --package-dir or provide --dependency-root.`);
}

async function collectProductionDependencies(packageDir, dependencyRoot, installedModules) {
  const manifest = await readJson(join(packageDir, "package.json"));
  const names = Object.keys({ ...(manifest.dependencies ?? {}), ...(manifest.optionalDependencies ?? {}) });
  const resolved = new Map();
  const queue = names.map((name) => ({ name, from: dependencyRoot }));
  while (queue.length > 0) {
    const { name, from } = queue.shift();
    if (!installedModules && resolved.has(name)) continue;
    const resolvedPath = installedModules
      ? await installedManifestPath(from, name, installedModules)
      : await localManifestPath(name, [from, dependencyRoot, packageDir]);
    const depDir = dirname(resolvedPath);
    const existing = resolved.get(name);
    if (existing && existing !== depDir) {
      throw new Error(`Found conflicting copies of production dependency ${name}.`);
    }
    if (existing) continue;
    const depManifest = await readJson(resolvedPath);
    resolved.set(name, depDir);
    for (const child of Object.keys({ ...(depManifest.dependencies ?? {}), ...(depManifest.optionalDependencies ?? {}) })) {
      queue.push({ name: child, from: depDir });
    }
  }
  return { manifest, dependencies: resolved };
}

export async function collectInstalledProductionVersions(consumerDir) {
  const modules = join(await realpath(consumerDir), "node_modules");
  const packageDir = await realpath(join(modules, "agentic-project-kit"));
  ensure(packageDir.startsWith(modules + sep), "Installed package resolves outside the consumer.");
  const { manifest, dependencies } = await collectProductionDependencies(packageDir, packageDir, modules);
  const versions = {};
  for (const [name, depDir] of [...dependencies.entries()].sort(([left], [right]) => left.localeCompare(right))) {
    const depManifest = await readJson(join(depDir, "package.json"));
    ensure(typeof depManifest.version === "string" && depManifest.version.length > 0, `Production dependency ${name} has no installed version.`);
    versions[name] = depManifest.version;
  }
  const directNames = Object.keys({ ...(manifest.dependencies ?? {}), ...(manifest.optionalDependencies ?? {}) }).sort();
  return {
    all: versions,
    direct: Object.fromEntries(directNames.map((name) => [name, versions[name]])),
  };
}

async function copyTreeWithoutNodeModules(source, destination) {
  await cp(source, destination, {
    recursive: true,
    dereference: true,
    filter: (input) => {
      const rel = relative(source, input);
      return !rel.split(sep).includes("node_modules") && !rel.split(sep).includes(".git");
    },
  });
}

export async function packLocalPackage(packageDir, options = {}) {
  const workRoot = options.workRoot ?? await mkdtemp(join(tmpdir(), "apk-local-pack-"));
  const dependencyRoot = options.dependencyRoot ?? packageDir;
  const artifactName = options.artifactName ?? "local-package";
  const manifest = await readJson(join(packageDir, "package.json"));
  ensure(manifest.name === "agentic-project-kit", `Unexpected package name: ${manifest.name}`);
  const stage = join(workRoot, "staging", artifactName);
  const destination = join(workRoot, "artifacts", artifactName);
  await rm(stage, { recursive: true, force: true });
  await rm(destination, { recursive: true, force: true });
  await mkdir(stage, { recursive: true });
  await mkdir(destination, { recursive: true });
  const files = Array.isArray(manifest.files) ? manifest.files : ["dist", "README.md"];
  const copied = new Set();
  const copyEntry = async (entry) => {
    const clean = String(entry).replace(/^\.\//, "");
    if (!clean || clean.startsWith("/") || clean.split("/").includes("..") || copied.has(clean)) return;
    const source = join(packageDir, clean);
    if (!(await pathExists(source))) return;
    await mkdir(dirname(join(stage, clean)), { recursive: true });
    await cp(source, join(stage, clean), { recursive: true, dereference: true });
    copied.add(clean);
  };
  await copyEntry("package.json");
  for (const entry of files) await copyEntry(entry);
  for (const entry of ["README.md", "LICENSE", "LICENSE.md"]) await copyEntry(entry);
  ensure(await pathExists(join(stage, "dist")), "Local replay package must contain dist/.");
  const { dependencies } = await collectProductionDependencies(packageDir, dependencyRoot);
  const dependencyVersions = {};
  for (const [name, depDir] of [...dependencies.entries()].sort(([left], [right]) => left.localeCompare(right))) {
    const depManifest = await readJson(join(depDir, "package.json"));
    ensure(typeof depManifest.version === "string" && depManifest.version.length > 0, `Production dependency ${name} has no installed version.`);
    dependencyVersions[name] = depManifest.version;
  }
  const directDependencyNames = Object.keys({ ...(manifest.dependencies ?? {}), ...(manifest.optionalDependencies ?? {}) }).sort();
  const directDependencyVersions = Object.fromEntries(directDependencyNames.map((name) => [name, dependencyVersions[name]]));
  const dependencyLockfile = await verifyLocalDependencyLockfile(packageDir, directDependencyVersions, directDependencyNames);
  for (const [name, depDir] of dependencies) {
    const depDestination = join(stage, "node_modules", name);
    await mkdir(dirname(depDestination), { recursive: true });
    await copyTreeWithoutNodeModules(depDir, depDestination);
  }
  const stageManifest = structuredClone(manifest);
  if (dependencies.size > 0) {
    stageManifest.bundledDependencies = [...dependencies.keys()].sort();
    stageManifest.bundleDependencies = undefined;
  }
  await writeFile(join(stage, "package.json"), `${JSON.stringify(stageManifest, null, 2)}\n`, "utf8");
  const packEnv = buildBaseEnvironment(options.envDirs ?? await createEnvironmentDirs(join(workRoot, "envs", "pack")), options.hostCorepackHome);
  const packResult = await runCommandBuffer(options.pnpmBin ?? "pnpm", [
    "--pm-on-fail=ignore", "pack", "--pack-destination", destination,
  ], { cwd: stage, env: { ...packEnv, npm_config_ignore_scripts: "true" }, timeoutMs: 180000 });
  if (packResult.exitCode !== 0 || packResult.timedOut || packResult.overflow) {
    throw new Error(`pnpm pack failed for ${manifest.name}@${manifest.version}: ${String(packResult.stderr || packResult.stdout).slice(-1000)}`);
  }
  const tarballs = (await readdir(destination)).filter((entry) => entry.endsWith(".tgz")).sort();
  ensure(tarballs.length > 0, "pnpm pack did not produce a tarball.");
  const tarballPath = join(destination, tarballs.at(-1));
  const tarballBytes = await readFile(tarballPath);
  return {
    tarballPath,
    manifest,
    version: manifest.version,
    bundledDependencies: [...dependencies.keys()].sort(),
    dependencyVersions,
    directDependencyVersions,
    dependencyLockfile,
    tarballIntegrity: `sha512-${hashBytes(tarballBytes)}`,
    tarballSha256: hashText(tarballBytes),
  };
}

async function createEnvironmentDirs(root) {
  const dirs = {
    root,
    home: join(root, "home"),
    xdgCache: join(root, "cache"),
    xdgData: join(root, "data"),
    xdgState: join(root, "state"),
    xdgConfig: join(root, "config"),
    tmp: join(root, "tmp"),
    pnpmHome: join(root, "pnpm-home"),
  };
  for (const directory of [dirs.home, dirs.xdgCache, dirs.xdgData, dirs.xdgState, dirs.xdgConfig, dirs.tmp, dirs.pnpmHome]) {
    await mkdir(directory, { recursive: true });
  }
  return dirs;
}

function hostCorepackHome() {
  if (process.env.COREPACK_HOME) return process.env.COREPACK_HOME;
  const candidate = join(homedir(), ".cache", "node", "corepack");
  return candidate;
}

function buildBaseEnvironment(dirs, corepackHome) {
  const env = {
    PATH: process.env.PATH ?? "/usr/local/bin:/usr/bin:/bin",
    LANG: "C",
    LC_ALL: "C",
    TZ: "UTC",
    HOME: dirs.home,
    XDG_CACHE_HOME: dirs.xdgCache,
    XDG_DATA_HOME: dirs.xdgData,
    XDG_STATE_HOME: dirs.xdgState,
    XDG_CONFIG_HOME: dirs.xdgConfig,
    TMPDIR: dirs.tmp,
    PNPM_HOME: dirs.pnpmHome,
    COREPACK_HOME: corepackHome ?? hostCorepackHome(),
    COREPACK_ENABLE_DOWNLOAD_PROMPT: "0",
    COREPACK_ENABLE_PROJECT_SPEC: "0",
    npm_config_userconfig: join(dirs.home, ".npmrc"),
    npm_config_update_notifier: "false",
    npm_config_manage_package_manager_versions: "false",
    GIT_CONFIG_GLOBAL: "/dev/null",
    GIT_CONFIG_SYSTEM: "/dev/null",
    GIT_TERMINAL_PROMPT: "0",
    GIT_AUTHOR_NAME: "APK Qualification Fixture",
    GIT_AUTHOR_EMAIL: "fixture@example.test",
    GIT_COMMITTER_NAME: "APK Qualification Fixture",
    GIT_COMMITTER_EMAIL: "fixture@example.test",
  };
  return env;
}

function buildOfflineEnvironment(baseEnv) {
  return {
    ...baseEnv,
    npm_config_offline: "true",
    npm_config_prefer_offline: "true",
    HTTP_PROXY: "http://127.0.0.1:9",
    HTTPS_PROXY: "http://127.0.0.1:9",
    ALL_PROXY: "http://127.0.0.1:9",
    NO_PROXY: "",
    http_proxy: "http://127.0.0.1:9",
    https_proxy: "http://127.0.0.1:9",
    all_proxy: "http://127.0.0.1:9",
    no_proxy: "",
  };
}

function buildNetworkDeniedEnvironment(baseEnv, isolation) {
  const offline = buildOfflineEnvironment(baseEnv);
  if (isolation.method === "ld-preload-socket-shim" && isolation.preloadPath) {
    return { ...offline, LD_PRELOAD: isolation.preloadPath };
  }
  return offline;
}

const NETWORK_BLOCK_SOURCE = String.raw`#define _GNU_SOURCE
#include <dlfcn.h>
#include <errno.h>
#include <sys/socket.h>
#include <netdb.h>

int socket(int domain, int type, int protocol) {
  static int (*real_socket)(int, int, int) = 0;
  if (domain == AF_INET || domain == AF_INET6) {
    errno = EACCES;
    return -1;
  }
  if (!real_socket) real_socket = dlsym(RTLD_NEXT, "socket");
  return real_socket(domain, type, protocol);
}

int connect(int sockfd, const struct sockaddr *addr, socklen_t addrlen) {
  static int (*real_connect)(int, const struct sockaddr *, socklen_t) = 0;
  if (addr && (addr->sa_family == AF_INET || addr->sa_family == AF_INET6)) {
    errno = EACCES;
    return -1;
  }
  if (!real_connect) real_connect = dlsym(RTLD_NEXT, "connect");
  return real_connect(sockfd, addr, addrlen);
}
`;

export async function detectNetworkIsolation(context) {
  const sourcePath = join(context.workRoot, "artifacts", "network-block.c");
  const libraryPath = join(context.workRoot, "artifacts", "network-block.so");
  await mkdir(dirname(sourcePath), { recursive: true });
  await writeFile(sourcePath, NETWORK_BLOCK_SOURCE, "utf8");
  const compilers = [...new Set([process.env.CC, "cc", "gcc"].filter(Boolean))];
  let compiler;
  let compileFailure;
  for (const candidate of compilers) {
    let compile;
    try {
      compile = await runCommandBuffer(candidate, [
        "-shared", "-fPIC", "-O2", "-o", libraryPath, sourcePath, "-ldl",
      ], { cwd: context.workRoot, env: context.baseEnv, timeoutMs: 60000 });
    } catch (error) {
      if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") {
        compileFailure = `${candidate} is not available`;
        continue;
      }
      throw error;
    }
    if (compile.exitCode === 0 && await pathExists(libraryPath)) {
      compiler = candidate;
      break;
    }
    compileFailure = String(compile.stderr || compile.stdout || `exit ${compile.exitCode}`).trim().slice(0, 300);
  }
  if (compiler) {
    const probe = await runCommandBuffer(context.nodeBin, ["-e", `
      const fs = require("node:fs");
      const net = require("node:net");
      const path = ${JSON.stringify(join(context.workRoot, "artifacts", "network-probe.txt"))};
      const socket = net.connect(80, "127.0.0.1");
      const timer = setTimeout(() => process.exit(3), 4000);
      socket.once("connect", () => process.exit(2));
      socket.once("error", (error) => {
        if (error.code !== "EACCES") process.exit(1);
        fs.writeFileSync(path, "ok");
        const fd = fs.openSync(path, "r+");
        fs.fsyncSync(fd);
        fs.closeSync(fd);
        clearTimeout(timer);
        process.exit(0);
      });
    `], {
      cwd: context.workRoot,
      env: { ...context.baseEnv, LD_PRELOAD: libraryPath },
      timeoutMs: 15000,
    });
    if (probe.exitCode === 0) {
      return {
        method: "ld-preload-socket-shim",
        enforced: true,
        preloadPath: libraryPath,
        compiler,
        detail: "Local commands run with a temporary LD_PRELOAD shim that rejects AF_INET/AF_INET6 socket/connect calls while fsync and local child checks remain available.",
      };
    }
    compileFailure = `network isolation probe failed with exit ${probe.exitCode}`;
  }
  return {
    method: "offline-env-proxy-only",
    enforced: false,
    detail: `Could not build the temporary network-block shim (${compileFailure ?? "no C compiler available"}); using offline npm config and a dead proxy only. Install a C compiler for enforced local-operation isolation or pass --allow-network-fallback for a non-authoritative replay.`,
  };
}

async function validateEngines(manifest, toolchain) {
  const engines = manifest.engines ?? {};
  const results = {};
  if (engines.node) {
    ensure(satisfiesRange(toolchain.node, engines.node), `Unsupported Node ${toolchain.node}; package requires ${engines.node}.`);
    results.node = { required: engines.node, actual: toolchain.node, satisfied: true };
  }
  if (engines.pnpm) {
    ensure(satisfiesRange(toolchain.pnpm, engines.pnpm), `Unsupported pnpm ${toolchain.pnpm}; package requires ${engines.pnpm}.`);
    results.pnpm = { required: engines.pnpm, actual: toolchain.pnpm, satisfied: true };
  }
  return results;
}

export async function validateLockfile(lockText, prepared, specifier, consumerDir) {
  ensure(typeof lockText === "string" && lockText.length > 0, "pnpm-lock.yaml is missing or empty.");
  ensure(lockText.includes(`specifier: ${specifier}`), `Lockfile importer does not pin the exact specifier ${specifier}.`);
  const packagesSection = lockText.split(/\npackages:\n/)[1]?.split(/\nsnapshots:\n/)[0] ?? "";
  const match = /agentic-project-kit@[^\n]+:\n\s+resolution:\s*\{([^}]+)\}/.exec(packagesSection);
  ensure(match, "Lockfile does not contain the Agentic Project Kit resolution.");
  const resolution = match[1];
  const integrity = /\bintegrity:\s*(sha512-[A-Za-z0-9+/]+={0,2})/.exec(resolution)?.[1];
  const tarball = /\btarball:\s*([^,}\s]+)/.exec(resolution)?.[1];
  ensure(integrity, "Lockfile resolution is missing sha512 integrity.");
  ensure(tarball, "Lockfile resolution is missing the tarball/source location.");
  let actualIntegrity;
  if (prepared.kind === "local") {
    ensure(tarball === specifier, `Local lockfile tarball ${tarball} does not match the exact specifier ${specifier}.`);
    const tarballPath = resolve(consumerDir, specifier.replace(/^file:/, ""));
    const bytes = await readFile(tarballPath);
    actualIntegrity = `sha512-${hashBytes(bytes)}`;
    ensure(actualIntegrity === integrity, "Lockfile integrity does not match the local package tarball bytes.");
  } else {
    ensure(tarball.includes(`/tar.gz/${prepared.expectedCommit}`), `Lockfile tarball ${tarball} does not resolve to the exact expected commit ${prepared.expectedCommit}.`);
    ensure(lockText.includes(`/tar.gz/${prepared.expectedCommit}`), "Lockfile does not bind the exact commit in its resolved version.");
  }
  return {
    specifierPinned: true,
    integrity,
    tarball,
    integrityVerifiedAgainstTarball: prepared.kind === "local",
    expectedCommitBound: prepared.kind === "remote" ? prepared.expectedCommit : undefined,
    sha256: hashText(lockText),
  };
}

// A changed manifest can redirect imports even with identical dist bytes.
// Conditional export order affects resolution, so compare it without sorting.
export function assertModuleSurface(expected, installed) {
  for (const key of ["type", "main", "files", "exports"]) {
    ensure(JSON.stringify(installed[key]) === JSON.stringify(expected[key]),
      `Installed package ${key} differs from the expected manifest.`);
  }
}

async function installQualifiedPackage(context, row, options) {
  const { name, prepared, offline = false, storeName = name } = options;
  const consumerDir = join(context.workRoot, "consumers", name);
  await mkdir(consumerDir, { recursive: true });
  const storeDir = join(context.workRoot, "stores", storeName);
  ensure(!(await pathExists(storeDir)), `Fresh store already exists for ${storeName}.`);
  const specifier = prepared.kind === "local"
    ? `file:${relative(consumerDir, prepared.tarballPath).split(sep).join("/")}`
    : prepared.specifier;
  await writeFile(join(consumerDir, "package.json"), `${JSON.stringify({
    name: `apk-qualification-${name}`,
    private: true,
    devDependencies: { "agentic-project-kit": specifier },
  }, null, 2)}\n`, "utf8");
  const envDirs = await createEnvironmentDirs(join(context.workRoot, "envs", `install-${name}`));
  const baseEnv = buildBaseEnvironment(envDirs, context.hostCorepackHome);
  const installEnv = prepared.kind === "local" ? buildOfflineEnvironment(baseEnv) : baseEnv;
  const initialArgs = [
    "install", "--no-frozen-lockfile", "--ignore-scripts", "--store-dir", storeDir, "--reporter=append-only",
  ];
  if (prepared.kind === "local") initialArgs.push("--offline");
  await executeStep(context, row, `${name}-install`, context.pnpmBin, initialArgs, {
    cwd: consumerDir, env: installEnv, timeoutMs: 300000, outputLimit: 300,
  });
  const lockPath = join(consumerDir, "pnpm-lock.yaml");
  const initialLock = await readFile(lockPath, "utf8");
  const lockEvidence = await validateLockfile(initialLock, prepared, specifier, consumerDir);
  ensure(await pathExists(join(storeDir, "v11")) || await pathExists(storeDir), "Fresh pnpm store was not created.");
  const frozenArgs = [
    "install", "--frozen-lockfile", "--ignore-scripts", "--store-dir", storeDir, "--reporter=append-only",
    prepared.kind === "local" ? "--offline" : "--prefer-offline",
  ];
  await executeStep(context, row, `${name}-frozen-reinstall`, context.pnpmBin, frozenArgs, {
    cwd: consumerDir, env: installEnv, timeoutMs: 300000, outputLimit: 300,
  });
  const frozenLock = await readFile(lockPath, "utf8");
  ensure(hashText(frozenLock) === lockEvidence.sha256, "Frozen reinstall changed pnpm-lock.yaml.");

  const installedDir = join(consumerDir, "node_modules", "agentic-project-kit");
  const installedManifest = await readJson(join(installedDir, "package.json"));
  const expectedManifest = await readJson(join(prepared.expectedPackageDir, "package.json"));
  ensure(installedManifest.name === expectedManifest.name, `Installed package name ${installedManifest.name} does not match ${expectedManifest.name}.`);
  ensure(installedManifest.version === prepared.expectedVersion, `Installed version ${installedManifest.version} does not match expected ${prepared.expectedVersion}.`);
  assertModuleSurface(expectedManifest, installedManifest);
  ensure(jsonEqual(installedManifest.bin, expectedManifest.bin), "Installed CLI alias map differs from the expected manifest.");
  ensure(jsonEqual(installedManifest.engines ?? {}, expectedManifest.engines ?? {}), "Installed engines differ from the expected manifest.");
  for (const [alias, target] of Object.entries(installedManifest.bin ?? {})) {
    ensure(typeof target === "string" && target.endsWith("dist/cli/index.js"), `Installed alias ${alias} does not target dist/cli/index.js.`);
  }
  ensure(installedManifest.files?.includes("dist"), "Installed package manifest does not ship dist.");
  ensure(!(await pathExists(join(installedDir, "src"))), "Installed package unexpectedly contains source files.");
  const installScripts = Object.keys(installedManifest.scripts ?? {}).filter((key) => /^(?:pre|post)?install$|^prepare$/.test(key));
  ensure(installScripts.length === 0, `Installed package declares install lifecycle scripts: ${installScripts.join(", ")}`);
  const engineCheck = await validateEngines(installedManifest, context.toolchain);
  const installedDependencyVersions = await collectInstalledProductionVersions(consumerDir);
  const dist = await compareDistTrees(join(prepared.expectedPackageDir, "dist"), join(installedDir, "dist"));
  const aliasEvidence = {};
  for (const alias of ["apk", "apkit", "agentic-project-kit"]) {
    const binPath = join(consumerDir, "node_modules", ".bin", alias);
    const expectedOutput = `agentic-project-kit ${installedManifest.version}`;
    const result = await executeStep(context, row, `${name}-alias-${alias}`, binPath, ["--version"], {
      cwd: consumerDir,
      env: buildOfflineEnvironment(baseEnv),
      expectedExit: 0,
    });
    ensure(result.stdout.trim() === expectedOutput, `Alias ${alias} reported ${result.stdout.trim()}, expected ${expectedOutput}.`);
    aliasEvidence[alias] = {
      exitCode: result.exitCode,
      output: result.stdout.trim(),
      target: installedManifest.bin[alias],
    };
  }
  const stableAliasOutputs = new Set(Object.values(aliasEvidence).map((entry) => entry.output));
  ensure(stableAliasOutputs.size === 1, "Installed aliases disagree on version output.");
  const defaultEnv = buildOfflineEnvironment(baseEnv);
  return {
    context,
    expectedPackageDir: prepared.expectedPackageDir,
    consumerDir,
    binDir: join(consumerDir, "node_modules", ".bin"),
    packageDir: installedDir,
    manifest: installedManifest,
    expectedManifest,
    lock: frozenLock,
    installEnv,
    baseEnv,
    defaultEnv,
    redactedConsumer: context.redactor(consumerDir),
    evidence: {
      mode: prepared.mode,
      packageSpecifier: prepared.kind === "local" ? specifier : prepared.specifier,
      sourceKind: prepared.kind,
      expectedVersion: prepared.expectedVersion,
      expectedCommit: prepared.expectedCommit,
      annotatedTagObject: prepared.tagObject,
      fixtureOrigins: prepared.fixtureOrigins,
      sourceRevision: prepared.sourceRevision,
      dependencyPreparation: prepared.dependencyPreparation,
      manifest: {
        name: installedManifest.name,
        version: installedManifest.version,
        engines: installedManifest.engines ?? {},
        packageManager: installedManifest.packageManager,
        bin: installedManifest.bin,
        files: installedManifest.files,
        dependencies: installedManifest.dependencies ?? {},
        exactDependencyVersions: installedDependencyVersions.all,
        directDependencyVersions: installedDependencyVersions.direct,
        installScripts,
        bundledDependencies: installedManifest.bundledDependencies,
      },
      toolchain: {
        node: context.toolchain.node,
        pnpm: context.toolchain.pnpm,
        git: context.toolchain.git,
        engines: engineCheck,
      },
      lockfile: { ...lockEvidence, frozenReinstallUnchanged: true },
      localDependencyLockfileCheck: prepared.dependencyLockfile ?? null,
      freshStore: {
        createdFresh: true,
        path: context.redactor(storeDir),
        independentFromHostStore: true,
      },
      frozenReinstall: {
        exitCode: 0,
        lockfileUnchanged: true,
        lockfileSha256: lockEvidence.sha256,
      },
      dist: {
        fileCount: dist.fileCount,
        expectedTreeHash: dist.treeHash,
        installedTreeHash: dist.installedTreeHash,
        allShippedFilesMatch: dist.treeHash === dist.installedTreeHash,
        files: dist.files,
      },
      aliases: aliasEvidence,
    },
  };
}

async function prepareLocalPrepared(context, {
  packageDir,
  dependencyRoot,
  artifactName,
  mode,
  prior = false,
  sourceCommit,
  annotatedTagObject,
  sourceRevision,
  dependencyPreparation,
}) {
  const packed = await packLocalPackage(packageDir, {
    workRoot: context.workRoot,
    dependencyRoot,
    artifactName,
    envDirs: context.envDirs,
    hostCorepackHome: context.hostCorepackHome,
    pnpmBin: context.pnpmBin,
  });
  return {
    kind: "local",
    mode,
    tarballPath: packed.tarballPath,
    tarballIntegrity: packed.tarballIntegrity,
    bundledDependencies: packed.bundledDependencies,
    dependencyVersions: packed.dependencyVersions,
    directDependencyVersions: packed.directDependencyVersions,
    dependencyLockfile: packed.dependencyLockfile,
    expectedPackageDir: packageDir,
    expectedVersion: packed.version,
    expectedCommit: sourceCommit,
    tagObject: annotatedTagObject,
    sourceRevision,
    dependencyPreparation: dependencyPreparation ?? "local-installed-dependencies",
    fixtureOrigins: prior ? "local-snapshot" : "local-checkout",
  };
}

async function installSnapshotProductionDependencies(context, snapshotDir, row, label) {
  ensure(await pathExists(join(snapshotDir, "pnpm-lock.yaml")), `Materialized ${label} snapshot has no pnpm-lock.yaml; supply a local snapshot directory with installed locked production dependencies.`);
  const storeDir = join(context.workRoot, "stores", `snapshot-${label}`);
  const envDirs = await createEnvironmentDirs(join(context.workRoot, "envs", `snapshot-${label}`));
  const env = buildBaseEnvironment(envDirs, context.hostCorepackHome);
  await executeStep(context, row, `snapshot-${label}-production-install`, context.pnpmBin, [
    "install", "--prod", "--frozen-lockfile", "--ignore-scripts", "--store-dir", storeDir, "--reporter=append-only",
  ], { cwd: snapshotDir, env, timeoutMs: 300000, outputLimit: 300 });
  return "frozen-production-install-of-snapshot-lockfile";
}

export async function prepareCurrentSource(input) {
  const { options } = input;
  // Observe the actual tag and commit objects, including during Git status.
  const context = options.mode === "post-tag-ref"
    ? { ...input, gitEnv: { ...input.gitEnv, GIT_NO_REPLACE_OBJECTS: "1" } }
    : input;
  const packageDir = options.packageDir;
  if (options.mode === "pre-tag-sha") {
    const preTagCheckout = await assertPreTagCheckout(context, packageDir, options.ref);
    const manifest = await readJson(join(packageDir, "package.json"));
    ensure(manifest.name === "agentic-project-kit", `Unexpected package in --package-dir: ${manifest.name}`);
    await assertGitDistClean(context, packageDir);
    const repoSlug = packageRepoSlug(manifest);
    ensure(repoSlug, "Package manifest repository URL is not a GitHub repository.");
    return {
      kind: "remote",
      mode: "pre-tag-sha",
      specifier: `github:${repoSlug}#${options.ref}`,
      expectedPackageDir: packageDir,
      expectedVersion: manifest.version,
      expectedCommit: options.ref,
      sourceRevision: preTagCheckout,
      fixtureOrigins: "github-pinned-sha",
    };
  }
  const manifest = await readJson(join(packageDir, "package.json"));
  ensure(manifest.name === "agentic-project-kit", `Unexpected package in --package-dir: ${manifest.name}`);
  await assertGitDistClean(context, packageDir);
  if (options.mode === "local") {
    const sourceRevision = await collectLocalSourceRevision(context, packageDir);
    return prepareLocalPrepared(context, {
      packageDir,
      dependencyRoot: packageDir,
      artifactName: "current-local",
      mode: "local-replay",
      sourceCommit: sourceRevision.headSha,
      sourceRevision,
    });
  }
  const repoSlug = packageRepoSlug(manifest);
  ensure(repoSlug, "Package manifest repository URL is not a GitHub repository.");
  // Resolve the annotated object once. Peel that object, never an ambiguous short ref.
  const tagRef = "refs/tags/" + options.ref;
  const observe = (args, stepId) => gitOutput(context, args, {
    cwd: packageDir, env: context.gitEnv, row: context.currentRow, stepId,
  });
  const tagObject = await observe(["show-ref", "--verify", "--hash", tagRef], "post-tag-object");
  ensure(/^[a-f0-9]{40}$/.test(tagObject)
    && await observe(["cat-file", "-t", tagObject], "post-tag-type") === "tag",
    `Post-tag ref ${options.ref} must exist locally as an annotated tag.`);
  const commit = await observe(["rev-parse", "--verify", tagObject + "^{commit}"], "post-tag-commit");
  ensure(/^[a-f0-9]{40}$/.test(commit), "Annotated tag did not resolve to one full commit SHA.");
  const checkout = await assertReleaseCheckout(context, packageDir, commit, "post-tag-ref");
  ensure(await observe(["show-ref", "--verify", "--hash", tagRef], "post-tag-object-confirm") === tagObject
    && await observe(["rev-parse", "--verify", "HEAD"], "post-tag-head-confirm") === commit,
    "Tag or checkout changed during post-tag inspection.");
  const tagVersion = expectedVersionFromTag(options.ref);
  ensure(manifest.version === tagVersion, `Expected package snapshot version ${manifest.version} does not match tag ${options.ref} (${tagVersion}).`);
  return {
    kind: "remote",
    mode: "post-tag-ref",
    specifier: `github:${repoSlug}#${options.ref}`,
    expectedPackageDir: packageDir,
    expectedVersion: tagVersion,
    expectedCommit: commit,
    tagObject,
    sourceRevision: { ...checkout, ref: options.ref, annotatedTagObject: tagObject },
    fixtureOrigins: "published-annotated-tag",
  };
}

async function prepareNamedRef(context, ref, explicitDir, label, row) {
  if (explicitDir) {
    const manifest = await readJson(join(explicitDir, "package.json"));
    ensure(manifest.name === "agentic-project-kit", `Unexpected prior package in ${explicitDir}: ${manifest.name}`);
    const sourceRevision = await collectLocalSourceRevision(context, explicitDir);
    return prepareLocalPrepared(context, {
      packageDir: explicitDir,
      dependencyRoot: explicitDir,
      artifactName: `${label}-local`,
      mode: "local-replay",
      prior: true,
      sourceCommit: sourceRevision.headSha,
      sourceRevision,
      dependencyPreparation: "explicit-local-snapshot",
    });
  }
  ensure(context.options.mode === "local" || context.options.mode === "pre-tag-sha" || context.options.mode === "post-tag-ref", "Unsupported install mode.");
  const destination = join(context.workRoot, "snapshots", `${label}-${ref.replace(/[^A-Za-z0-9._-]/g, "-")}`);
  const materialized = await materializeLocalRef(context, context.options.packageDir, ref, destination, row);
  if (context.options.mode === "local") {
    const dependencyPreparation = await installSnapshotProductionDependencies(context, materialized.dir, row, label);
    return prepareLocalPrepared(context, {
      packageDir: materialized.dir,
      dependencyRoot: materialized.dir,
      artifactName: `${label}-local`,
      mode: "local-replay",
      prior: true,
      sourceCommit: materialized.commit,
      annotatedTagObject: materialized.tagObject,
      sourceRevision: {
        repository: "git",
        ref,
        headSha: materialized.commit,
        annotatedTagObject: materialized.tagObject,
        clean: true,
      },
      dependencyPreparation,
    });
  }
  return {
    kind: "remote",
    mode: "remote-ref",
    specifier: `github:${packageRepoSlug(await readJson(join(context.options.packageDir, "package.json")))}#${ref}`,
    expectedPackageDir: materialized.dir,
    expectedVersion: materialized.manifest.version,
    expectedCommit: materialized.commit,
    tagObject: materialized.tagObject,
    sourceRevision: {
      repository: "git",
      ref,
      headSha: materialized.commit,
      annotatedTagObject: materialized.tagObject,
      clean: true,
    },
    fixtureOrigins: "remote-git-ref-with-local-expected-snapshot",
  };
}

async function initializeGitRepository(context, directory, row, stepId, env) {
  await mkdir(directory, { recursive: true });
  await executeStep(context, row, `${stepId}-init`, context.gitBin, ["init", "--quiet"], { cwd: directory, env });
  await executeStep(context, row, `${stepId}-email`, context.gitBin, ["config", "user.email", "fixture@example.test"], { cwd: directory, env });
  await executeStep(context, row, `${stepId}-name`, context.gitBin, ["config", "user.name", "APK Qualification Fixture"], { cwd: directory, env });
}

async function gitCommitAll(context, row, stepId, directory, message, env) {
  await executeStep(context, row, `${stepId}-add`, context.gitBin, ["add", "."], { cwd: directory, env });
  await executeStep(context, row, `${stepId}-commit`, context.gitBin, ["commit", "--quiet", "-m", message], { cwd: directory, env });
}

async function writeFixtureAliases(consumer, alias, args, options) {
  const context = consumer.context;
  if (!context) throw new Error("Qualification consumer is missing its execution context.");
  return executeStep(context, options.row, options.id, join(consumer.binDir, alias), args, {
    cwd: options.cwd,
    env: options.env ?? consumer.defaultEnv,
    expectedExit: options.expectedExit ?? 0,
    outputLimit: options.outputLimit ?? 500,
    timeoutMs: options.timeoutMs,
  });
}

function parseEvidenceId(output) {
  return /evidence-[A-Za-z0-9-]+/.exec(output)?.[0];
}

function parseRunId(output) {
  return (/"runId"\s*:\s*"([^"]+)"/.exec(output) ?? /Run:\s*([A-Za-z0-9._-]+)/.exec(output))?.[1];
}

async function journalEvidenceRecords(directory, taskId) {
  const path = join(directory, ".agentic", "evidence.jsonl");
  const text = await readFile(path, "utf8").catch((error) => {
    if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") return "";
    throw error;
  });
  return text.split(/\r?\n/).filter(Boolean).map((line) => JSON.parse(line)).filter((record) => !taskId || record.taskId === taskId);
}

async function journalEvidenceIds(directory, taskId) {
  return (await journalEvidenceRecords(directory, taskId)).map((record) => record.id).filter(Boolean);
}

async function writeTaskContract(directory, id, options = {}) {
  const title = options.title ?? `Qualification Task ${id}`;
  const risk = options.risk ?? "low";
  const tags = options.tags ?? "none";
  const allowed = options.allowed ?? `output-${id}.txt`;
  const profile = options.profile ?? "deterministic";
  const goal = options.goal ?? "Complete one bounded standalone local workflow task.";
  const taskPath = join(directory, ".tasks", `${id}-${title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "task"}.md`);
  await mkdir(dirname(taskPath), { recursive: true });
  const check = {
    id: options.checkId ?? `local-check-${id}`,
    type: "automated",
    required: true,
    environment: "local",
    profile,
    command: "node -e \"process.exit(0)\"",
    evidenceRef: options.evidenceRef ?? "docs/progress.md",
  };
  const markdown = [
    `# Task ${id} - ${title}`,
    "",
    "State: todo",
    "Owner: none",
    "Mode: mvp",
    "Lane: implementation",
    "Scope: local",
    `Risk: ${risk}`,
    "Parallel: true",
    "Depends on: none",
    `Tags: ${tags}`,
    "",
    "## Goal",
    "",
    goal,
    "",
    "## Context files",
    "",
    "- AGENTS.md",
    "",
    "## Files allowed to edit",
    "",
    `- ${allowed}`,
    "",
    "## Files forbidden to edit",
    "",
    "- .agentic/**",
    "",
    "## Steps",
    "",
    "1. Complete the bounded local task.",
    "",
    "## Acceptance criteria",
    "",
    "- The allowed local output exists.",
    "",
    "## Verification",
    "",
    `- \`${JSON.stringify(check)}\``,
    "",
    "## Documentation updates",
    "",
    "- None.",
    "",
    "## Notes",
    "",
    "- Disposable qualification fixture.",
    "",
  ].join("\n");
  await writeFile(taskPath, markdown, "utf8");
  await writeFile(join(directory, "AGENTS.md"), "# Qualification Fixture\n\nLocal disposable fixture.\n", "utf8");
  await writeFile(join(directory, ".gitignore"), ".agentic/\ntmp/\n", "utf8");
  return taskPath;
}

async function buildInitFixture(context, row) {
  const fixture = join(context.workRoot, "fixtures", "bootstrap-init");
  await initializeGitRepository(context, fixture, row, "bootstrap-init-git", context.fixtureEnv);
  await writeFixtureAliases(context.current, "apkit", ["init"], { row, id: "bootstrap-init", cwd: fixture });
  ensure(await pathExists(join(fixture, "AGENTS.md")), "init did not create AGENTS.md.");
  ensure(await pathExists(join(fixture, ".agentic", "config.json")), "init did not create .agentic/config.json.");
  ensure(await pathExists(join(fixture, ".tasks", "0001-start.md")), "init did not create the starter task.");
  await writeFixtureAliases(context.current, "apkit", ["sync", "--write"], { row, id: "bootstrap-init-sync-write", cwd: fixture });
  ensure(await pathExists(join(fixture, "CLAUDE.md")) && await pathExists(join(fixture, "GEMINI.md")), "Generated thin harness imports are missing after sync --write.");
  const generatedFirst = await hashDirectory(join(fixture, ".agentic"));
  const instructionsFirst = await hashDirectory(fixture);
  await writeFixtureAliases(context.current, "apkit", ["sync", "--write"], { row, id: "bootstrap-init-sync-write-repeat", cwd: fixture });
  const instructionsSecond = await hashDirectory(fixture);
  ensure(instructionsFirst.treeHash === instructionsSecond.treeHash, "Second init sync --write changed repository files.");
  await writeFixtureAliases(context.current, "apkit", ["sync"], { row, id: "bootstrap-init-sync-check", cwd: fixture });
  await writeFixtureAliases(context.current, "apkit", ["lint"], { row, id: "bootstrap-init-lint", cwd: fixture });
  await writeFixtureAliases(context.current, "apkit", ["doctor"], { row, id: "bootstrap-init-doctor", cwd: fixture });
  await writeFixtureAliases(context.current, "apkit", ["status"], { row, id: "bootstrap-init-status", cwd: fixture });
  return {
    init: { exitCode: 0, created: ["AGENTS.md", "CLAUDE.md", "GEMINI.md", ".agentic/config.json", ".tasks/0001-start.md"] },
    sync: {
      writeTwiceIdempotent: instructionsFirst.treeHash === instructionsSecond.treeHash,
      generatedTreeHash: generatedFirst.treeHash,
      checkExitCode: 0,
    },
    lint: { exitCode: 0 },
    doctor: { exitCode: 0 },
    status: { exitCode: 0 },
  };
}

async function buildAdoptFixture(context, row) {
  const fixture = join(context.workRoot, "fixtures", "bootstrap-adopt");
  await initializeGitRepository(context, fixture, row, "bootstrap-adopt-git", context.fixtureEnv);
  await mkdir(join(fixture, "docs"), { recursive: true });
  await writeFile(join(fixture, "README.md"), "# Existing Project\n\nExisting documentation.\n", "utf8");
  await writeFile(join(fixture, "docs", "index.md"), "# Existing Docs\n", "utf8");
  await gitCommitAll(context, row, "bootstrap-adopt-commit", fixture, "initial existing project", context.fixtureEnv);
  const beforePreview = await hashDirectory(fixture);
  await writeFixtureAliases(context.current, "apkit", ["adopt", "--preview"], { row, id: "bootstrap-adopt-preview", cwd: fixture });
  const afterPreview = await hashDirectory(fixture);
  ensure(beforePreview.treeHash === afterPreview.treeHash, "adopt --preview wrote to the repository.");
  await writeFixtureAliases(context.current, "apkit", ["adopt", "--apply"], { row, id: "bootstrap-adopt-apply", cwd: fixture });
  ensure(await pathExists(join(fixture, ".agentic", "config.json")), "adopt --apply did not write .agentic/config.json.");
  ensure(await pathExists(join(fixture, "AGENTS.md")), "adopt --apply did not write AGENTS.md.");
  const syncFirst = await hashDirectory(fixture);
  await writeFixtureAliases(context.current, "apkit", ["sync", "--write"], { row, id: "bootstrap-adopt-sync-write", cwd: fixture });
  const syncSecond = await hashDirectory(fixture);
  ensure(syncFirst.treeHash === syncSecond.treeHash, "adopt sync --write changed files on an already synced fixture.");
  await writeFixtureAliases(context.current, "apkit", ["sync"], { row, id: "bootstrap-adopt-sync-check", cwd: fixture });
  await writeFixtureAliases(context.current, "apkit", ["lint"], { row, id: "bootstrap-adopt-lint", cwd: fixture });
  await writeFixtureAliases(context.current, "apkit", ["doctor"], { row, id: "bootstrap-adopt-doctor", cwd: fixture });
  await writeFixtureAliases(context.current, "apkit", ["status"], { row, id: "bootstrap-adopt-status", cwd: fixture });
  return {
    adoptPreview: { exitCode: 0, repositoryUnchanged: true, treeHash: beforePreview.treeHash },
    adoptApply: { exitCode: 0, created: [".agentic/config.json", "AGENTS.md", "CLAUDE.md", "GEMINI.md"], syncIdempotent: true },
  };
}

async function buildSelfAdoptionFixture(context, row) {
  const expectedDir = context.current.expectedPackageDir;
  const fixture = join(context.workRoot, "fixtures", "apk-self-adoption");
  await mkdir(fixture, { recursive: true });
  for (const entry of ["package.json", "pnpm-lock.yaml", "README.md"]) {
    if (await pathExists(join(expectedDir, entry))) {
      await cp(join(expectedDir, entry), join(fixture, entry));
    }
  }
  for (const directory of ["dist", "src"]) {
    if (await pathExists(join(expectedDir, directory))) {
      await cp(join(expectedDir, directory), join(fixture, directory), { recursive: true });
    }
  }
  await initializeGitRepository(context, fixture, row, "self-adoption-git", context.fixtureEnv);
  await gitCommitAll(context, row, "self-adoption-commit", fixture, "disposable APK snapshot", context.fixtureEnv);
  const protectedPaths = ["package.json", "pnpm-lock.yaml", "dist", "src"];
  const pathHash = async (entry) => {
    const target = join(fixture, entry);
    const info = await stat(target).catch(() => undefined);
    if (!info) return undefined;
    if (info.isDirectory()) return hashDirectory(target);
    return { treeHash: hashText(await readFile(target)), fileCount: 1 };
  };
  const before = {};
  for (const entry of protectedPaths) before[entry] = await pathHash(entry);
  const fullBefore = await hashDirectory(fixture);
  await writeFixtureAliases(context.current, "apkit", ["adopt", "--preview"], { row, id: "self-adoption-preview", cwd: fixture });
  const fullAfterPreview = await hashDirectory(fixture);
  ensure(fullBefore.treeHash === fullAfterPreview.treeHash, "Self-adoption --preview wrote to the disposable APK copy.");
  await writeFixtureAliases(context.current, "apkit", ["adopt", "--apply"], { row, id: "self-adoption-apply", cwd: fixture });
  ensure(await pathExists(join(fixture, ".agentic", "config.json")), "Self-adoption did not create config.");
  const after = {};
  for (const entry of protectedPaths) after[entry] = await pathHash(entry);
  for (const entry of protectedPaths) {
    ensure(before[entry]?.treeHash === after[entry]?.treeHash, `Self-adoption modified protected ${entry}.`);
  }
  return {
    exitCode: 0,
    previewWroteFiles: false,
    sourceLockDistributionUnchanged: true,
    protectedHashes: Object.fromEntries(Object.entries(before).filter(([, value]) => value).map(([key, value]) => [key, value.treeHash])),
  };
}

async function runBootstrapRow(context) {
  const init = await buildInitFixture(context, context.rows.find((row) => row.key === "bootstrap"));
  const adopt = await buildAdoptFixture(context, context.rows.find((row) => row.key === "bootstrap"));
  const selfAdoption = await buildSelfAdoptionFixture(context, context.rows.find((row) => row.key === "bootstrap"));
  return { ...init, ...adopt, selfAdoption };
}

function taskPathById(directory, id) {
  return join(directory, ".tasks", `${id}-qualification-task-${id}.md`);
}

async function completeLocalTask(context, row, options) {
  const {
    directory, taskId, agent, alias = "apkit", env, useWorkerPackage = false, taskOptions = {},
    consumer = context.current, includeGateJson = true,
  } = options;
  const taskPath = await writeTaskContract(directory, taskId, {
    title: `Qualification Task ${taskId}`,
    ...taskOptions,
  });
  await gitCommitAll(context, row, `fixture-${taskId}-contract-commit`, directory, `add task ${taskId}`, env);
  const allowed = taskOptions.allowed ?? `output-${taskId}.txt`;
  let workerRunId;
  let evidenceId;
  if (useWorkerPackage) {
    const registered = await writeFixtureAliases(consumer, alias, [
      "agent", "register", "--id", agent, "--platform", "opencode", "--model", "local-model",
    ], { row, id: `register-${agent}`, cwd: directory, env });
    ensure(registered.exitCode === 0, "agent registration failed");
    const issued = await writeFixtureAliases(consumer, alias, [
      "work", taskId, "--owner", agent, "--target", "opencode", "--role", "implement", "--json",
    ], { row, id: `${taskId}-work-issue`, cwd: directory, env });
    const packageData = JSON.parse(issued.stdout);
    workerRunId = packageData.runId;
    ensure(packageData.workerPackage?.protocol === "apk-worker-v1", "Worker package protocol mismatch.");
    await writeFixtureAliases(consumer, alias, [
      "work", "result", taskId, "--owner", agent, "--run-id", workerRunId,
      "--role", "implement", "--status", "completed", "--json",
    ], { row, id: `${taskId}-work-result`, cwd: directory, env });
  } else {
    const registered = await writeFixtureAliases(consumer, alias, [
      "agent", "register", "--id", agent, "--platform", "manual", "--model", "local-human",
    ], { row, id: `register-${agent}`, cwd: directory, env });
    ensure(registered.exitCode === 0, "agent registration failed");
    await writeFixtureAliases(consumer, alias, ["claim", taskId, "--owner", agent], {
      row, id: `${taskId}-claim`, cwd: directory, env,
    });
  }
  await mkdir(join(directory, dirname(allowed)), { recursive: true });
  await writeFile(join(directory, allowed), `Completed by ${agent}.\n`, "utf8");
  await gitCommitAll(context, row, `${taskId}-output-commit`, directory, `complete task ${taskId}`, env);
  const verify = await writeFixtureAliases(consumer, alias, [
    "task", "verify", taskId, "--owner", agent,
  ], { row, id: `${taskId}-verify`, cwd: directory, env });
  ensure(/Result: pass/.test(verify.stdout), "Task verification did not pass.");
  const evidenceList = await writeFixtureAliases(consumer, alias, ["task", "evidence", taskId], {
    row, id: `${taskId}-evidence`, cwd: directory, env,
  });
  ensure(/Evidence:\s*[1-9]/.test(evidenceList.stdout), "task evidence did not list the recorded verification.");
  evidenceId = (await journalEvidenceIds(directory, taskId)).at(-1);
  const gate = await writeFixtureAliases(consumer, alias, ["task", "gate", taskId], {
    row, id: `${taskId}-gate`, cwd: directory, env,
  });
  ensure(/Gate: pass/.test(gate.stdout), "Expected passing gate text.");
  let gateJsonPassed;
  if (includeGateJson) {
    const gateJson = await writeFixtureAliases(consumer, alias, ["task", "gate", taskId, "--json"], {
      row, id: `${taskId}-gate-json`, cwd: directory, env,
    });
    const parsedGate = JSON.parse(gateJson.stdout);
    ensure(parsedGate.protocol === "apk-task-gate-v1" && parsedGate.passed === true, "Expected passing apk-task-gate-v1 JSON.");
    gateJsonPassed = true;
  }
  await writeFixtureAliases(consumer, alias, ["done", taskId, "--owner", agent], {
    row, id: `${taskId}-done`, cwd: directory, env,
  });
  ensure(/State: done/.test(await readFile(taskPath, "utf8")), "Owner completion did not mark the task done.");
  await gitCommitAll(context, row, `${taskId}-lifecycle-commit`, directory, `record completion for task ${taskId}`, env);
  return { taskId, agent, allowed, workerRunId, evidenceId, gatePassed: true, gateJsonSupported: gateJsonPassed, done: true, taskFile: context.redactor(taskPath) };
}

async function runLocalOperationRow(context) {
  const row = context.rows.find((entry) => entry.key === "local-operation");
  const fixture = join(context.workRoot, "fixtures", "local-operation");
  await initializeGitRepository(context, fixture, row, "local-op-git", context.fixtureEnv);
  const human = await completeLocalTask(context, row, {
    directory: fixture,
    taskId: "0001",
    agent: "local-human",
    alias: "apk",
    env: context.fixtureEnv,
    taskOptions: { title: "Human Local Task", allowed: "human-output.txt", checkId: "human-local-check" },
  });
  const worker = await completeLocalTask(context, row, {
    directory: fixture,
    taskId: "0002",
    agent: "local-worker",
    alias: "apkit",
    env: context.fixtureEnv,
    useWorkerPackage: true,
    taskOptions: { title: "Worker Local Task", allowed: "worker-output.txt", checkId: "worker-local-check" },
  });
  const dependencies = context.current.manifest.dependencies ?? {};
  const optionalDependencies = context.current.manifest.optionalDependencies ?? {};
  const peerDependencies = context.current.manifest.peerDependencies ?? {};
  const allDependencies = { ...dependencies, ...optionalDependencies, ...peerDependencies };
  const forbidden = Object.keys(allDependencies).filter((name) => FORBIDDEN_RUNTIME_DEPENDENCIES.test(name));
  ensure(forbidden.length === 0, `Runtime integration dependency is not allowed: ${forbidden.join(", ")}`);
  const integrationEnv = {};
  const integrationKeys = Object.keys(context.fixtureEnv).filter((key) => /orchestrator|herdr|rigops|factory|coordinator|daemon|client/i.test(key));
  ensure(integrationKeys.length === 0, `Qualification environment unexpectedly contains integration variables: ${integrationKeys.join(", ")}`);
  return {
    human: { ...human, command: "claim/verify/gate/done" },
    worker: { ...worker, command: "work/work result/verify/gate/done" },
    runtimeDependencies: {
      productionDependencies: Object.keys(dependencies).sort(),
      optionalDependencies: Object.keys(optionalDependencies).sort(),
      peerDependencies: Object.keys(peerDependencies).sort(),
      forbiddenIntegrationDependencies: forbidden,
      noCoordinatorOrDaemonRequired: true,
      integrationEnvironmentVariables: integrationKeys,
    },
    networkIsolation: {
      method: context.networkIsolation.method,
      enforced: context.networkIsolation.enforced,
      detail: context.networkIsolation.detail,
      ...(context.networkIsolation.compiler ? { compiler: context.networkIsolation.compiler } : {}),
    },
  };
}

async function runIndependentReviewRow(context) {
  const row = context.rows.find((entry) => entry.key === "independent-review");
  const fixture = join(context.workRoot, "fixtures", "independent-review");
  await initializeGitRepository(context, fixture, row, "review-git", context.fixtureEnv);
  const agentRegister = async (id, platform = "opencode", model = "local-model") => {
    await writeFixtureAliases(context.current, "apkit", [
      "agent", "register", "--id", id, "--platform", platform, "--model", model,
    ], { row, id: `review-register-${id}`, cwd: fixture, env: context.fixtureEnv });
  };
  for (const [id, platform, model] of [
    ["review-owner", "opencode", "local-model"],
    ["review-reviewer", "opencode", "local-model"],
    ["review-fixer", "opencode", "local-model"],
  ]) await agentRegister(id, platform, model);
  const taskPath = await writeTaskContract(fixture, "0001", {
    title: "Independent Review Flow",
    risk: "medium",
    tags: "worker",
    allowed: "src/change.txt",
    profile: "report",
    checkId: "review-local-check",
  });
  await gitCommitAll(context, row, "review-task-commit", fixture, "add review task", context.fixtureEnv);
  await writeFixtureAliases(context.current, "apkit", ["claim", "0001", "--owner", "review-owner"], {
    row, id: "review-claim", cwd: fixture, env: context.fixtureEnv,
  });
  await mkdir(join(fixture, "src"), { recursive: true });
  await writeFile(join(fixture, "src", "change.txt"), "initial\n", "utf8");
  await gitCommitAll(context, row, "review-impl-commit", fixture, "implementation candidate", context.fixtureEnv);
  const firstVerify = await writeFixtureAliases(context.current, "apkit", [
    "task", "verify", "0001", "--owner", "review-owner",
  ], { row, id: "review-verify-initial", cwd: fixture, env: context.fixtureEnv });
  ensure(/Result: pass/.test(firstVerify.stdout), "Initial review verification did not pass.");
  const prepare1 = await writeFixtureAliases(context.current, "apkit", [
    "review", "0001", "--reviewer", "review-reviewer", "--prompt",
  ], { row, id: "review-prepare-initial", cwd: fixture, env: context.fixtureEnv });
  const reviewRun1 = /Review run:\s*(\S+)/.exec(prepare1.stdout)?.[1];
  ensure(reviewRun1, "Initial review prompt did not print a review run ID.");
  const journalPath = join(fixture, ".agentic", "evidence.jsonl");
  const journalBeforeRefusal = await readFile(journalPath, "utf8");
  const ambiguous = await writeFixtureAliases(context.current, "apkit", [
    "review", "0001", "--reviewer", "review-reviewer", "--review-run", reviewRun1,
    "--result", "pass", "--finding", "Missing boundary coverage.",
  ], { row, id: "review-ambiguous-pass-refusal", cwd: fixture, env: context.fixtureEnv, expectedExit: 1 });
  ensure(/advisory:/.test(ambiguous.stderr + ambiguous.stdout), "Ambiguous pass did not explain the advisory: requirement.");
  ensure(await readFile(journalPath, "utf8") === journalBeforeRefusal, "Rejected ambiguous review changed the evidence journal.");
  const rejectedChanges = await writeFixtureAliases(context.current, "apkit", [
    "review", "0001", "--reviewer", "review-reviewer", "--review-run", reviewRun1,
    "--result", "changes_requested", "--finding", "Fix the boundary.",
  ], { row, id: "review-changes-requested", cwd: fixture, env: context.fixtureEnv, expectedExit: 1 });
  ensure(/Outcome: changes_requested/.test(rejectedChanges.stdout), "changes_requested review did not record its outcome.");
  const rejectionEvidence = parseEvidenceId(rejectedChanges.stdout)
    ?? (await journalEvidenceIds(fixture, "0001")).at(-1);
  ensure(rejectionEvidence, "changes_requested review did not publish evidence.");
  const moveReview = await writeFixtureAliases(context.current, "apkit", ["review", "0001", "--owner", "review-owner"], {
    row, id: "review-move-to-review", cwd: fixture, env: context.fixtureEnv,
  });
  ensure(/State: review/.test(moveReview.stdout), "review --owner did not move the task to review.");
  const fixIssue = await writeFixtureAliases(context.current, "apkit", [
    "work", "0001", "--owner", "review-fixer", "--target", "opencode", "--role", "fix", "--json",
  ], { row, id: "review-fix-issue", cwd: fixture, env: context.fixtureEnv });
  const fixPackage = JSON.parse(fixIssue.stdout);
  ensure(fixPackage.workerPackage?.handoff?.fromRunId === rejectionEvidence
    || fixPackage.workerPackage?.handoff?.fromRunId === reviewRun1
    || (fixPackage.workerPackage?.handoff?.findings ?? []).includes("Fix the boundary."), "Fix worker did not receive the current review handoff.");
  ensure(fixPackage.workerPackage?.handoff?.fromRole === "review", "Fix handoff did not come from the review role.");
  await writeFile(join(fixture, "src", "change.txt"), "fixed\n", "utf8");
  await gitCommitAll(context, row, "review-fix-commit", fixture, "apply review fix", context.fixtureEnv);
  const fixHead = await gitOutput(context, ["rev-parse", "HEAD"], { cwd: fixture, env: context.fixtureEnv, row, stepId: "review-fix-head" });
  await writeFixtureAliases(context.current, "apkit", [
    "work", "result", "0001", "--owner", "review-fixer", "--run-id", fixPackage.runId,
    "--role", "fix", "--status", "completed", "--commit-id", fixHead, "--json",
  ], { row, id: "review-fix-result", cwd: fixture, env: context.fixtureEnv });
  const staleGate = await writeFixtureAliases(context.current, "apkit", ["task", "gate", "0001", "--json"], {
    row, id: "review-stale-gate", cwd: fixture, env: context.fixtureEnv, expectedExit: 1,
  });
  const stalePayload = JSON.parse(staleGate.stdout);
  ensure(stalePayload.passed === false, "Pre-fix review evidence incorrectly passed the new candidate gate.");
  await writeFixtureAliases(context.current, "apkit", [
    "task", "verify", "0001", "--owner", "review-owner",
  ], { row, id: "review-verify-fixed", cwd: fixture, env: context.fixtureEnv });
  const prepare2 = await writeFixtureAliases(context.current, "apkit", [
    "review", "0001", "--reviewer", "review-reviewer", "--prompt",
  ], { row, id: "review-prepare-fresh", cwd: fixture, env: context.fixtureEnv });
  const reviewRun2 = /Review run:\s*(\S+)/.exec(prepare2.stdout)?.[1];
  ensure(reviewRun2 && reviewRun2 !== reviewRun1, "Fresh review did not allocate a new review run.");
  const freshPass = await writeFixtureAliases(context.current, "apkit", [
    "review", "0001", "--reviewer", "review-reviewer", "--review-run", reviewRun2,
    "--result", "pass", "--finding", "advisory: document follow-up",
  ], { row, id: "review-fresh-pass", cwd: fixture, env: context.fixtureEnv });
  const passEvidence = parseEvidenceId(freshPass.stdout)
    ?? (await journalEvidenceIds(fixture, "0001")).at(-1);
  ensure(passEvidence, "Fresh pass did not publish review evidence.");
  ensure(/advisory: document follow-up/.test(freshPass.stdout), "Fresh pass did not preserve its advisory finding.");
  const taskBeforeDone = await readFile(taskPath, "utf8");
  ensure(/State: review/.test(taskBeforeDone), "Passing review must not mark the task done.");
  const passingGate = await writeFixtureAliases(context.current, "apkit", ["task", "gate", "0001", "--json"], {
    row, id: "review-passing-gate", cwd: fixture, env: context.fixtureEnv,
  });
  const gatePayload = JSON.parse(passingGate.stdout);
  ensure(gatePayload.protocol === "apk-task-gate-v1" && gatePayload.passed === true, "Fresh pass did not yield a passing gate.");
  ensure(gatePayload.nextRole === null, "Expected null next role on a passing standalone review gate.");
  ensure(/State: review/.test(await readFile(taskPath, "utf8")), "Gate JSON null next role must not complete the task.");
  await writeFixtureAliases(context.current, "apkit", ["done", "0001", "--owner", "review-owner"], {
    row, id: "review-owner-done", cwd: fixture, env: context.fixtureEnv,
  });
  ensure(/State: done/.test(await readFile(taskPath, "utf8")), "Owner completion did not mark the reviewed task done.");
  return {
    ambiguousRefusal: { exitCode: 1, journalUnchanged: true, diagnosticMentionsAdvisory: true },
    changesRequested: { exitCode: 1, evidenceId: rejectionEvidence, finding: "Fix the boundary." },
    fixHandoff: { fromRole: "review", findings: fixPackage.workerPackage.handoff.findings, runId: fixPackage.runId },
    newVerification: { recorded: true },
    freshPass: { exitCode: 0, reviewRunId: reviewRun2, evidenceId: passEvidence, changedFrom: reviewRun1 },
    advisory: { preserved: true, finding: "advisory: document follow-up" },
    staleEvidenceRefused: { passed: false, blockers: stalePayload.blockers ?? [] },
    gate: {
      passed: true,
      nextRole: null,
      state: gatePayload.state,
      taskStillNotDoneBeforeOwner: true,
    },
    done: { owner: "review-owner", state: "done" },
  };
}

async function issueWorkerPackage(context, row, fixture, taskId, owner, idPrefix, env, target = "opencode") {
  const taskPath = await writeTaskContract(fixture, taskId, {
    title: `Worker Task ${taskId}`,
    allowed: `worker-output-${taskId}.txt`,
    checkId: `worker-check-${taskId}`,
    goal: `Complete worker fixture task ${taskId} with a bounded local package.`,
  });
  await gitCommitAll(context, row, `${idPrefix}-contract-commit`, fixture, `add worker task ${taskId}`, env);
  const register = await writeFixtureAliases(context.current, "apkit", [
    "agent", "register", "--id", owner, "--platform", "opencode", "--model", "local-model",
  ], { row, id: `${idPrefix}-register`, cwd: fixture, env });
  ensure(register.exitCode === 0, "Worker agent registration failed.");
  const issued = await writeFixtureAliases(context.current, "apkit", [
    "work", taskId, "--owner", owner, "--target", target, "--role", "implement", "--json",
  ], { row, id: `${idPrefix}-issue`, cwd: fixture, env });
  return { issued: JSON.parse(issued.stdout), taskPath };
}

async function runContractsRow(context, priorConsumer) {
  const row = context.rows.find((entry) => entry.key === "contracts");
  const fixture = join(context.workRoot, "fixtures", "contracts");
  await initializeGitRepository(context, fixture, row, "contracts-git", context.fixtureEnv);
  await writeFixtureAliases(context.current, "apkit", [
    "agent", "register", "--id", "contracts-worker", "--platform", "opencode", "--model", "local-model",
  ], { row, id: "contracts-register-worker", cwd: fixture, env: context.fixtureEnv });
  await writeFixtureAliases(context.current, "apkit", [
    "agent", "register", "--id", "contracts-worker-b", "--platform", "opencode", "--model", "local-model",
  ], { row, id: "contracts-register-worker-b", cwd: fixture, env: context.fixtureEnv });

  const longGoal = `Complete the contracts task and verify the bounded summary marker stays present while the full snapshot keeps every word of this intentionally long goal ${"detail ".repeat(55)}end-of-goal.`;
  const longTaskPath = await writeTaskContract(fixture, "0003", {
    title: "Contracts Worker",
    allowed: "contracts-output.txt",
    checkId: "contracts-check",
    goal: longGoal,
  });
  await gitCommitAll(context, row, "contracts-task-commit", fixture, "add contracts task", context.fixtureEnv);
  const issued = await writeFixtureAliases(context.current, "apkit", [
    "work", "0003", "--owner", "contracts-worker", "--target", "opencode", "--role", "implement", "--json",
  ], { row, id: "contracts-work-issue", cwd: fixture, env: context.fixtureEnv });
  const packageData = JSON.parse(issued.stdout);
  const workerPackage = packageData.workerPackage;
  ensure(workerPackage?.protocol === "apk-worker-v1", "Current build did not issue apk-worker-v1.");
  ensure(workerPackage.role === "implement" && workerPackage.task?.id === "0003", "Issued worker package identity mismatch.");
  ensure(typeof workerPackage.contractSnapshot === "string" && workerPackage.contractSnapshot.includes(longGoal), "Contract snapshot did not retain the complete task goal.");
  ensure(workerPackage.task.goal.endsWith("… [full goal: task contract]"), "Long goal summary did not use the documented omission marker.");
  ensure(workerPackage.handoff === undefined && workerPackage.review === undefined, "Unused optional worker package fields were not omitted.");
  ensure(Array.isArray(workerPackage.outputExpectations?.requiredFields)
    && workerPackage.outputExpectations.requiredFields.includes("taskId"), "Worker package required fields are incomplete.");
  const result = await writeFixtureAliases(context.current, "apkit", [
    "work", "result", "0003", "--owner", "contracts-worker", "--run-id", packageData.runId,
    "--role", "implement", "--status", "completed", "--json",
  ], { row, id: "contracts-work-result", cwd: fixture, env: context.fixtureEnv });
  const resultPayload = JSON.parse(result.stdout);
  ensure(resultPayload.result?.status === "completed" && resultPayload.result?.protocol === "apk-worker-v1", "Worker result did not preserve v1 fields.");
  ensure(resultPayload.evidence?.gateEligible === false, "Worker diagnostic result must not be gate-eligible.");
  const journalPath = join(fixture, ".agentic", "evidence.jsonl");
  const beforeDuplicate = await readFile(journalPath, "utf8");
  const duplicate = await writeFixtureAliases(context.current, "apkit", [
    "work", "result", "0003", "--owner", "contracts-worker", "--run-id", packageData.runId,
    "--role", "implement", "--status", "completed", "--json",
  ], { row, id: "contracts-duplicate-result-refusal", cwd: fixture, env: context.fixtureEnv, expectedExit: 1 });
  ensure(/already recorded|already/i.test(duplicate.stderr + duplicate.stdout), "Duplicate terminal result did not produce a bounded refusal.");
  ensure(await readFile(journalPath, "utf8") === beforeDuplicate, "Rejected duplicate result changed the journal.");

  const secondFixture = join(context.workRoot, "fixtures", "contracts-second-worker");
  await initializeGitRepository(context, secondFixture, row, "contracts-second-git", context.fixtureEnv);
  const issuer2 = await issueWorkerPackage(context, row, secondFixture, "0004", "contracts-worker-b", "contracts-second", context.fixtureEnv);
  const beforeRefusal = JSON.stringify(await journalEvidenceRecords(secondFixture, "0004"));
  const wrongRole = await writeFixtureAliases(context.current, "apkit", [
    "work", "result", "0004", "--owner", "contracts-worker-b", "--run-id", issuer2.issued.runId,
    "--role", "verify", "--status", "completed", "--json",
  ], { row, id: "contracts-wrong-role-refusal", cwd: secondFixture, env: context.fixtureEnv, expectedExit: 1 });
  ensure(/does not match issued role|role/i.test(wrongRole.stderr + wrongRole.stdout), "Mismatched worker role did not fail closed.");
  const mixed = await writeFixtureAliases(context.current, "apkit", [
    "work", "result", "0004", "--owner", "contracts-worker-b", "--run-id", issuer2.issued.runId,
    "--role", "implement", "--status", "completed", "--result-json", "{}",
  ], { row, id: "contracts-mixed-result-refusal", cwd: secondFixture, env: context.fixtureEnv, expectedExit: 1 });
  ensure(/Duplicate result option|cannot be combined/i.test(mixed.stderr + mixed.stdout), "Mixed result flag forms were not refused.");
  const duplicateRun = await writeFixtureAliases(context.current, "apkit", [
    "work", "result", "0004", "--owner", "contracts-worker-b", "--run-id", issuer2.issued.runId,
    "--run-id", issuer2.issued.runId, "--role", "implement", "--status", "completed",
  ], { row, id: "contracts-duplicate-scalar-refusal", cwd: secondFixture, env: context.fixtureEnv, expectedExit: 1 });
  ensure(/Duplicate result option/i.test(duplicateRun.stderr + duplicateRun.stdout), "Duplicate scalar result option was not refused.");
  ensure(JSON.stringify(await journalEvidenceRecords(secondFixture, "0004")) === beforeRefusal, "Rejected worker submissions changed the journal.");

  const selfReview = await writeFixtureAliases(context.current, "apkit", [
    "work", "0003", "--owner", "contracts-worker", "--target", "opencode", "--role", "review", "--json",
  ], { row, id: "contracts-self-review-refusal", cwd: fixture, env: context.fixtureEnv, expectedExit: 1 });
  ensure(/Independent review requires a reviewer|self|same/i.test(selfReview.stderr + selfReview.stdout), "Self-review role was not refused.");

  // Default text and versioned JSON gate behavior on blocked and passable states.
  const gateFixture = join(context.workRoot, "fixtures", "contracts-gates");
  await initializeGitRepository(context, gateFixture, row, "contracts-gates-git", context.fixtureEnv);
  await writeTaskContract(gateFixture, "0001", {
    title: "Blocked Gate Fixture",
    allowed: "blocked-output.txt",
    checkId: "blocked-gate-check",
  });
  await gitCommitAll(context, row, "contracts-blocked-task-commit", gateFixture, "add blocked gate task", context.fixtureEnv);
  const blockedText = await writeFixtureAliases(context.current, "apkit", ["task", "gate", "0001"], {
    row, id: "contracts-gate-blocked-text", cwd: gateFixture, env: context.fixtureEnv, expectedExit: 1,
  });
  ensure(/Gate: blocked/.test(blockedText.stdout), "Default blocked gate text changed unexpectedly.");
  const blockedJson = await writeFixtureAliases(context.current, "apkit", ["task", "gate", "0001", "--json"], {
    row, id: "contracts-gate-blocked-json", cwd: gateFixture, env: context.fixtureEnv, expectedExit: 1,
  });
  const blockedPayload = JSON.parse(blockedJson.stdout);
  ensure(blockedPayload.protocol === "apk-task-gate-v1" && blockedPayload.passed === false, "Blocked apk-task-gate-v1 JSON is invalid.");
  const passTask = await useQuickPassableTask(context, row, gateFixture, context.fixtureEnv);

  // Old-tag limitations on the prior stable build; only read-only probes.
  const oldHelp = await writeFixtureAliases(priorConsumer, "apk", ["--help"], {
    row, id: "contracts-prior-help", cwd: gateFixture, env: context.fixtureEnv,
  });
  ensure(/Usage:/i.test(oldHelp.stdout), "Prior stable help output is missing usage.");
  const oldWorkHelp = await writeFixtureAliases(priorConsumer, "apk", ["work", "--help"], {
    row, id: "contracts-prior-work-help", cwd: gateFixture, env: context.fixtureEnv,
  });
  const oldGateJson = await executeProbe(
    context,
    row,
    "contracts-prior-gate-json",
    join(priorConsumer.binDir, "apk"),
    ["task", "gate", "0001", "--json"],
    { cwd: gateFixture, env: context.fixtureEnv },
  );
  const oldGateProbe = parseGateJsonProbe(oldGateJson);
  ensure(oldGateProbe.valid, `Prior build gate JSON probe was neither versioned JSON nor a documented refusal: ${oldGateProbe.reason ?? oldGateProbe.exitCode}`);
  const oldSupportsGateJson = oldGateProbe.supported;
  const oldGateJsonExitCode = oldGateJson.exitCode;
  const oldTextGate = await writeFixtureAliases(priorConsumer, "apk", ["task", "gate", "0001"], {
    row, id: "contracts-prior-gate-text", cwd: gateFixture, env: context.fixtureEnv, expectedExit: 1,
  });
  ensure(/Gate: blocked/.test(oldTextGate.stdout), "Prior stable default gate text is unreadable.");
  const oldResultRead = await writeFixtureAliases(priorConsumer, "apk", ["task", "evidence", "0003"], {
    row, id: "contracts-prior-reads-current-evidence", cwd: fixture, env: context.fixtureEnv,
  });
  ensure(/Task:\s*0003/.test(oldResultRead.stdout) && /Evidence:\s*[1-9]/.test(oldResultRead.stdout), "Prior stable could not read current worker evidence.");

  // Bidirectional v1 replay: old package/result accepted by current and current package accepted by prior.
  const crossOldFixture = join(context.workRoot, "fixtures", "contracts-old-to-current");
  await initializeGitRepository(context, crossOldFixture, row, "contracts-old-to-current-git", context.fixtureEnv);
  await writeTaskContract(crossOldFixture, "0001", { title: "Old To Current", allowed: "cross-old.txt", checkId: "cross-old-check" });
  await gitCommitAll(context, row, "contracts-old-to-current-task", crossOldFixture, "add old-to-current task", context.fixtureEnv);
  await writeFixtureAliases(priorConsumer, "apk", [
    "agent", "register", "--id", "cross-old", "--platform", "codex", "--model", "gpt-5",
  ], { row, id: "contracts-old-register", cwd: crossOldFixture, env: context.fixtureEnv });
  const oldIssue = await writeFixtureAliases(priorConsumer, "apk", [
    "work", "0001", "--owner", "cross-old", "--target", "codex", "--role", "implement", "--json",
  ], { row, id: "contracts-old-issue-package", cwd: crossOldFixture, env: context.fixtureEnv });
  const oldIssued = JSON.parse(oldIssue.stdout);
  const currentAccepts = await writeFixtureAliases(context.current, "apkit", [
    "work", "result", "0001", "--owner", "cross-old", "--run-id", oldIssued.runId,
    "--role", "implement", "--status", "completed", "--json",
  ], { row, id: "contracts-current-accepts-old-package", cwd: crossOldFixture, env: context.fixtureEnv });
  ensure(JSON.parse(currentAccepts.stdout).result?.status === "completed", "Current build did not accept the prior v1 package/result.");
  const oldToCurrentRead = await writeFixtureAliases(context.current, "apkit", ["task", "provenance", "0001", "--json"], {
    row, id: "contracts-current-reads-old-run", cwd: crossOldFixture, env: context.fixtureEnv,
  });
  ensure(oldToCurrentRead.stdout.includes(oldIssued.runId), "Current provenance did not expose the prior worker run.");

  const crossCurrentFixture = join(context.workRoot, "fixtures", "contracts-current-to-old");
  await initializeGitRepository(context, crossCurrentFixture, row, "contracts-current-to-old-git", context.fixtureEnv);
  await writeTaskContract(crossCurrentFixture, "0001", { title: "Current To Old", allowed: "cross-current.txt", checkId: "cross-current-check" });
  await gitCommitAll(context, row, "contracts-current-to-old-task", crossCurrentFixture, "add current-to-old task", context.fixtureEnv);
  await writeFixtureAliases(context.current, "apkit", [
    "agent", "register", "--id", "cross-current", "--platform", "codex", "--model", "gpt-5",
  ], { row, id: "contracts-current-register", cwd: crossCurrentFixture, env: context.fixtureEnv });
  const currentIssue = await writeFixtureAliases(context.current, "apkit", [
    "work", "0001", "--owner", "cross-current", "--target", "codex", "--role", "implement", "--json",
  ], { row, id: "contracts-current-issue-package", cwd: crossCurrentFixture, env: context.fixtureEnv });
  const currentIssued = JSON.parse(currentIssue.stdout);
  const oldAccepts = await writeFixtureAliases(priorConsumer, "apk", [
    "work", "result", "0001", "--owner", "cross-current", "--run-id", currentIssued.runId,
    "--role", "implement", "--status", "completed", "--json",
  ], { row, id: "contracts-prior-accepts-current-package", cwd: crossCurrentFixture, env: context.fixtureEnv });
  ensure(JSON.parse(oldAccepts.stdout).result?.status === "completed", "Prior build did not accept the current v1 package/result.");
  const oldReadsCurrent = await writeFixtureAliases(context.current, "apkit", ["task", "provenance", "0001", "--json"], {
    row, id: "contracts-current-reads-prior-result", cwd: crossCurrentFixture, env: context.fixtureEnv,
  });
  ensure(oldReadsCurrent.stdout.includes(currentIssued.runId), "Current provenance did not expose the prior-accepted run.");

  const helpCurrent = {
    mainHasReviewMigration: /advisory:/.test((await writeFixtureAliases(context.current, "apkit", ["--help"], { row, id: "contracts-help-main", cwd: fixture, env: context.fixtureEnv })).stdout),
    workGuidance: /advisory:/.test((await writeFixtureAliases(context.current, "apkit", ["work", "--help"], { row, id: "contracts-help-work", cwd: fixture, env: context.fixtureEnv })).stdout),
    reviewGuidance: /advisory:/.test((await writeFixtureAliases(context.current, "apkit", ["review", "--help"], { row, id: "contracts-help-review", cwd: fixture, env: context.fixtureEnv })).stdout),
  };
  ensure(helpCurrent.mainHasReviewMigration && helpCurrent.workGuidance && helpCurrent.reviewGuidance, "Current CLI help is missing v1 review migration guidance.");
  return {
    help: { ...helpCurrent, aliases: ["apk", "apkit", "agentic-project-kit"] },
    gateText: { blocked: "Gate: blocked", passing: "Gate: pass", exitCodes: { blocked: 1, passing: 0 } },
    gateJson: {
      protocol: "apk-task-gate-v1",
      blockedPassed: false,
      passable: passTask.gate,
      nullNextRoleNotCompletion: passTask.nullNextRoleNotCompletion,
    },
    workerV1: {
      protocol: "apk-worker-v1",
      runId: packageData.runId,
      role: workerPackage.role,
      outputExpectations: workerPackage.outputExpectations,
      resultStatus: resultPayload.result.status,
      resultEvidence: resultPayload.evidence?.id,
      duplicateRefusedWithoutJournalChange: true,
    },
    omissionMarker: {
      goalMarker: "… [full goal: task contract]",
      fullGoalRetainedInSnapshot: true,
      omittedOptionalFields: ["handoff", "review"],
    },
    blockedRoles: {
      wrongRoleExitCode: wrongRole.exitCode,
      wrongRoleDiagnostic: /role/i.test(wrongRole.stderr + wrongRole.stdout),
      selfReviewExitCode: selfReview.exitCode,
    },
    refusals: {
      mixedResultFormsExitCode: mixed.exitCode,
      duplicateScalarExitCode: duplicateRun.exitCode,
      journalUnchanged: JSON.stringify(await journalEvidenceRecords(secondFixture, "0004")) === beforeRefusal,
      standaloneAmbiguousPassRecordedInReviewRow: true,
    },
    bidirectional: {
      oldPackageCurrentResult: { runId: oldIssued.runId, accepted: true },
      currentPackageOldResult: { runId: currentIssued.runId, accepted: true },
      oldEvidenceReadByCurrent: true,
      currentEvidenceReadByPrior: true,
    },
    oldTagLimits: {
      priorVersion: priorConsumer.manifest.version,
      supportsGateJson: oldSupportsGateJson,
      gateJsonExitCode: oldGateJsonExitCode,
      gateJsonRefusalRecorded: !oldSupportsGateJson,
      textGateReadable: true,
      helpReadable: hasWorkUsage(oldWorkHelp.stdout),
    },
  };
}

async function useQuickPassableTask(context, row, parentFixture, env) {
  const fixture = join(context.workRoot, "fixtures", "contracts-passable-gate");
  await initializeGitRepository(context, fixture, row, "contracts-passable-git", context.fixtureEnv);
  await writeTaskContract(fixture, "0002", {
    title: "Passing Gate Fixture",
    allowed: "passing-output.txt",
    checkId: "passing-gate-check",
  });
  await gitCommitAll(context, row, "contracts-passing-task-commit", fixture, "add passing gate task", env);
  await writeFixtureAliases(context.current, "apkit", ["agent", "register", "--id", "gate-worker", "--platform", "opencode", "--model", "local-model"], {
    row, id: "contracts-register-gate-worker", cwd: fixture, env,
  });
  await writeFixtureAliases(context.current, "apkit", ["claim", "0002", "--owner", "gate-worker"], {
    row, id: "contracts-passing-claim", cwd: fixture, env,
  });
  await writeFile(join(fixture, "passing-output.txt"), "passing output\n", "utf8");
  await gitCommitAll(context, row, "contracts-passing-output", fixture, "complete passing gate task", env);
  await writeFixtureAliases(context.current, "apkit", ["task", "verify", "0002", "--owner", "gate-worker"], {
    row, id: "contracts-passing-verify", cwd: fixture, env,
  });
  const text = await writeFixtureAliases(context.current, "apkit", ["task", "gate", "0002"], {
    row, id: "contracts-passing-gate-text", cwd: fixture, env,
  });
  ensure(/Gate: pass/.test(text.stdout), "Passing default gate text changed.");
  const json = await writeFixtureAliases(context.current, "apkit", ["task", "gate", "0002", "--json"], {
    row, id: "contracts-passing-gate-json", cwd: fixture, env,
  });
  const payload = JSON.parse(json.stdout);
  ensure(payload.protocol === "apk-task-gate-v1" && payload.passed === true, "Passing gate JSON is invalid.");
  const taskText = await readFile(join(fixture, ".tasks", "0002-passing-gate-fixture.md"), "utf8");
  ensure(/State: doing/.test(taskText), "Gate JSON nextRole null unexpectedly completed the task.");
  return {
    gate: {
      protocol: payload.protocol,
      passed: payload.passed,
      nextRole: payload.nextRole,
      state: payload.state,
    },
    nullNextRoleNotCompletion: payload.nextRole === null && /State: doing/.test(taskText),
  };
}

async function currentSpecForConsumer(context, consumerDir, prepared) {
  if (prepared.kind === "local") {
    return `file:${relative(consumerDir, prepared.tarballPath).split(sep).join("/")}`;
  }
  return prepared.specifier;
}

async function hashProtectedFixtureState(directory) {
  const entries = {};
  for (const relativePath of [".tasks", ".agentic"]) {
    entries[relativePath] = await hashDirectory(join(directory, relativePath));
  }
  return entries;
}

async function readOnlyChecks(context, row, binDir, alias, fixture, env, prefix, expectedOwner) {
  const tasks = await writeFixtureAliases({ context, binDir, defaultEnv: env }, alias, ["tasks", "--all", "--json"], {
    row, id: `${prefix}-tasks`, cwd: fixture, env,
  });
  ensure(tasks.stdout.includes("0001") && tasks.stdout.includes(expectedOwner), `${prefix} tasks projection did not retain task 0001 and owner ${expectedOwner}.`);
  const agents = await writeFixtureAliases({ context, binDir, defaultEnv: env }, alias, ["agent", "list"], {
    row, id: `${prefix}-agents`, cwd: fixture, env,
  });
  ensure(agents.stdout.includes(expectedOwner), `${prefix} agent registry did not retain identity ${expectedOwner}.`);
  const evidence = await writeFixtureAliases({ context, binDir, defaultEnv: env }, alias, ["task", "evidence", "0001"], {
    row, id: `${prefix}-evidence`, cwd: fixture, env,
  });
  ensure(/Evidence:\s*[1-9]/.test(evidence.stdout) && evidence.stdout.includes(expectedOwner), `${prefix} could not read the existing evidence record with its owner identity.`);
  const evidenceId = (await journalEvidenceIds(fixture, "0001")).at(-1);
  ensure(evidenceId, `${prefix} evidence journal is missing the existing record.`);
  const provenance = await writeFixtureAliases({ context, binDir, defaultEnv: env }, alias, ["task", "provenance", "0001", "--json"], {
    row, id: `${prefix}-provenance`, cwd: fixture, env,
  });
  ensure(provenance.stdout.includes("0001") && provenance.stdout.includes(expectedOwner), `${prefix} provenance did not retain task and owner identity ${expectedOwner}.`);
  const gate = await writeFixtureAliases({ context, binDir, defaultEnv: env }, alias, ["task", "gate", "0001"], {
    row, id: `${prefix}-gate`, cwd: fixture, env,
  });
  ensure(/Gate:/.test(gate.stdout), `${prefix} historical gate text was not readable.`);
  const status = await writeFixtureAliases({ context, binDir, defaultEnv: env }, alias, ["status"], {
    row, id: `${prefix}-status`, cwd: fixture, env,
  });
  ensure(/Tasks:/.test(status.stdout), `${prefix} status did not render task counts.`);
  return {
    evidenceId,
    gateOutcome: /Gate: pass/.test(gate.stdout) ? "pass" : "blocked",
    statusRendered: true,
    identities: {
      owner: expectedOwner,
      retainedInAgentRegistry: true,
      retainedInTasksProjection: true,
      retainedInEvidence: true,
      retainedInProvenance: true,
    },
  };
}

async function runUpgradeSource(context, row, options) {
  const { label, prepared, isPriorStable } = options;
  const priorBase = await installQualifiedPackage(context, row, {
    name: `upgrade-${label}-base`,
    prepared,
    offline: prepared.kind === "local",
    storeName: `upgrade-${label}-base`,
  });
  const priorConsumer = await installQualifiedPackage(context, row, {
    name: `upgrade-${label}-switch`,
    prepared,
    offline: prepared.kind === "local",
    storeName: `upgrade-${label}-switch`,
  });
  const fixture = join(context.workRoot, "fixtures", `upgrade-${label}`);
  await initializeGitRepository(context, fixture, row, `upgrade-${label}-git`, context.fixtureEnv);
  const priorTask = await completeLocalTask(context, row, {
    directory: fixture,
    taskId: "0001",
    agent: `upgrade-${label}-old`,
    alias: "apk",
    env: context.fixtureEnv,
    consumer: priorConsumer,
    includeGateJson: false,
    taskOptions: { title: "Upgrade Old Task", allowed: `old-${label}.txt`, checkId: `upgrade-old-${label}` },
  });
  const before = await hashProtectedFixtureState(fixture);
  const existingEvidence = await writeFixtureAliases(priorConsumer, "apk", ["task", "evidence", "0001"], {
    row, id: `upgrade-${label}-prior-evidence`, cwd: fixture, env: context.fixtureEnv,
  });
  ensure(/Evidence:\s*[1-9]/.test(existingEvidence.stdout), "Prior build could not read its own evidence.");
  const priorEvidenceId = priorTask.evidenceId ?? (await journalEvidenceIds(fixture, "0001")).at(-1);
  ensure(priorEvidenceId, "Prior evidence id was unavailable.");

  // Upgrade the consumer from the prior package to the current candidate.
  const consumerDir = priorConsumer.consumerDir;
  const specifier = await currentSpecForConsumer(context, consumerDir, context.currentPrepared);
  const packageJsonPath = join(consumerDir, "package.json");
  const manifest = await readJson(packageJsonPath);
  manifest.devDependencies = { "agentic-project-kit": specifier };
  await writeFile(packageJsonPath, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
  const storeDir = join(context.workRoot, "stores", `upgrade-${label}-switch`);
  const upgradeEnvDirs = await createEnvironmentDirs(join(context.workRoot, "envs", `upgrade-${label}-current`));
  const upgradeBaseEnv = buildBaseEnvironment(upgradeEnvDirs, context.hostCorepackHome);
  const installEnv = selectUpgradeInstallEnvironment(context.currentPrepared, {
    offlineEnv: buildOfflineEnvironment(upgradeBaseEnv),
    networkEnv: upgradeBaseEnv,
  });
  const args = ["install", "--no-frozen-lockfile", "--ignore-scripts", "--store-dir", storeDir, "--reporter=append-only"];
  if (context.currentPrepared.kind === "local") args.push("--offline");
  await executeStep(context, row, `upgrade-${label}-install-current`, context.pnpmBin, args, {
    cwd: consumerDir, env: installEnv, timeoutMs: 300000, outputLimit: 300,
  });
  const currentManifest = await readJson(join(consumerDir, "node_modules", "agentic-project-kit", "package.json"));
  ensure(currentManifest.version === context.currentPrepared.expectedVersion, `Upgrade installed ${currentManifest.version}, expected ${context.currentPrepared.expectedVersion}.`);
  const upgradedLock = await readFile(join(consumerDir, "pnpm-lock.yaml"), "utf8");
  await validateLockfile(upgradedLock, context.currentPrepared, specifier, consumerDir);
  const currentBin = join(consumerDir, "node_modules", ".bin");
  const currentConsumer = { ...priorConsumer, binDir: currentBin, manifest: currentManifest };

  const readReadOnly = await readOnlyChecks(context, row, currentBin, "apkit", fixture, context.fixtureEnv, `upgrade-${label}-current-read`, `upgrade-${label}-old`);
  const afterReadOnly = await hashProtectedFixtureState(fixture);
  ensure(before[".tasks"].treeHash === afterReadOnly[".tasks"].treeHash
    && before[".agentic"].treeHash === afterReadOnly[".agentic"].treeHash, "Read-only upgrade inspection mutated task or journal files.");

  // Current build writes one more task in the upgraded repository.
  const currentWrite = await completeLocalTask(context, row, {
    directory: fixture,
    taskId: "0002",
    agent: `upgrade-${label}-new`,
    alias: "apkit",
    env: context.fixtureEnv,
    consumer: currentConsumer,
    taskOptions: { title: "Upgrade New Task", allowed: `new-${label}.txt`, checkId: `upgrade-new-${label}` },
  });
  const afterCurrentWrite = await hashProtectedFixtureState(fixture);

  // Rollback reading happens only on a disposable copy with the prior binary.
  const rollbackDir = join(context.workRoot, "fixtures", `upgrade-${label}-rollback`);
  await cp(fixture, rollbackDir, { recursive: true });
  const rollbackBefore = await hashProtectedFixtureState(rollbackDir);
  const rollbackTasks = await writeFixtureAliases(priorBase, "apk", ["tasks", "--all", "--json"], {
    row, id: `upgrade-${label}-rollback-tasks`, cwd: rollbackDir, env: context.fixtureEnv,
  });
  ensure(rollbackTasks.stdout.includes("0002") && rollbackTasks.stdout.includes(`upgrade-${label}-new`), "Rollback prior build did not list the current-written task and owner identity.");
  const rollbackEvidence = await writeFixtureAliases(priorBase, "apk", ["task", "evidence", "0002"], {
    row, id: `upgrade-${label}-rollback-evidence`, cwd: rollbackDir, env: context.fixtureEnv,
  });
  ensure(/Evidence:\s*[1-9]/.test(rollbackEvidence.stdout) && rollbackEvidence.stdout.includes(`upgrade-${label}-new`), "Rollback prior build could not read current-written evidence with its owner identity.");
  const rollbackStatus = await writeFixtureAliases(priorBase, "apk", ["status"], {
    row, id: `upgrade-${label}-rollback-status`, cwd: rollbackDir, env: context.fixtureEnv,
  });
  ensure(/Tasks:/.test(rollbackStatus.stdout), "Rollback prior build could not render status.");
  const rollbackGate = await writeFixtureAliases(priorBase, "apk", ["task", "gate", "0002"], {
    row, id: `upgrade-${label}-rollback-gate`, cwd: rollbackDir, env: context.fixtureEnv,
  });
  ensure(/Gate:/.test(rollbackGate.stdout), "Rollback prior build could not render historical gate.");
  const rollbackGateJson = await executeProbe(
    context,
    row,
    `upgrade-${label}-rollback-gate-json`,
    join(priorBase.binDir, "apk"),
    ["task", "gate", "0002", "--json"],
    { cwd: rollbackDir, env: context.fixtureEnv },
  );
  const rollbackGateProbe = parseGateJsonProbe(rollbackGateJson);
  ensure(rollbackGateProbe.valid, `Rollback gate JSON probe was neither versioned JSON nor a documented refusal: ${rollbackGateProbe.reason ?? rollbackGateProbe.exitCode}`);
  const rollbackSupportsGateJson = rollbackGateProbe.supported;
  const rollbackAfter = await hashProtectedFixtureState(rollbackDir);
  ensure(rollbackBefore[".tasks"].treeHash === rollbackAfter[".tasks"].treeHash
    && rollbackBefore[".agentic"].treeHash === rollbackAfter[".agentic"].treeHash, "Rollback reading mutated the disposable copy.");
  return {
    priorConsumer: priorBase,
    evidence: {
      label,
      priorRef: options.ref,
      priorVersion: prepared.expectedVersion,
      priorCommit: prepared.expectedCommit ?? null,
      priorAnnotatedTagObject: prepared.tagObject ?? null,
      priorSourceRevision: prepared.sourceRevision,
      priorDependencyPreparation: prepared.dependencyPreparation,
      priorExactDependencyVersions: priorBase.evidence.manifest.exactDependencyVersions,
      priorDirectDependencyVersions: priorBase.evidence.manifest.directDependencyVersions,
      priorTaskEvidenceId: priorEvidenceId,
      priorState: { taskId: "0001", done: true },
      readExisting: {
        ...readReadOnly,
        taskFileUnchanged: true,
        journalUnchanged: true,
        noBulkConversion: true,
        originalJournalSha256: before[".agentic"].treeHash,
      },
      currentWrite: {
        ...currentWrite,
        currentJournalSha256: afterCurrentWrite[".agentic"].treeHash,
        upgradedVersion: currentManifest.version,
        lockSpecifierUpdated: true,
      },
      rollbackRead: {
        tasksReadable: true,
        evidenceReadable: true,
        statusReadable: true,
        textGateReadable: true,
        supportsGateJson: rollbackSupportsGateJson,
        gateJsonExitCode: rollbackGateJson.exitCode,
        gateJsonLimitation: rollbackSupportsGateJson ? null : "Prior rollback binary lacks apk-task-gate-v1; text gate remains readable.",
        identitiesReadable: true,
        disposableCopyUnchanged: true,
      },
    },
  };
}

async function runUpgradeRow(context) {
  const row = context.rows.find((entry) => entry.key === "upgrade-and-recovery");
  const priorPrepared = await prepareNamedRef(context, context.options.priorRef, context.options.priorPackageDir, "prior", row);
  const prior = await runUpgradeSource(context, row, {
    label: "stable",
    ref: context.options.priorRef,
    prepared: priorPrepared,
    isPriorStable: true,
  });
  let preceding;
  if (context.options.precedingRef) {
    const precedingPrepared = await prepareNamedRef(
      context,
      context.options.precedingRef,
      context.options.precedingPackageDir,
      "preceding",
      row,
    );
    preceding = await runUpgradeSource(context, row, {
      label: "preceding",
      ref: context.options.precedingRef,
      prepared: precedingPrepared,
      isPriorStable: false,
    });
  } else {
    preceding = {
      evidence: {
        status: "unavailable",
        reason: "No preceding intermediate build was supplied; this is expected before the first validated intermediate release.",
      },
    };
  }
  return {
    priorConsumer: prior.priorConsumer,
    evidence: {
      priorStable: prior.evidence,
      preceding: preceding.evidence,
      readExisting: prior.evidence.readExisting,
      currentWrite: prior.evidence.currentWrite,
      rollbackRead: prior.evidence.rollbackRead,
      mixedWriterPolicy: {
        oneWriterVersionPerCommonDirectory: true,
        tested: "Sequential prior-to-current upgrade only; rollback reading uses a disposable copy.",
        concurrentMixedWriters: "unsupported and not exercised",
      },
    },
  };
}

// A redacted root owns only its slash-separated path components. Never
// exempt a whole command or JSON field containing a placeholder.
function containsAbsolutePath(text) {
  const remaining = text.replace(/<(?:fixture|path-[1-9]\d*)>(?:\/[A-Za-z0-9_.@+-]+)+/g, "");
  return /\/(?:tmp|home)\/|\\Users\\/i.test(remaining)
    || /(?:^|[\s'"=])(?:\/(?![\/\s])|[A-Za-z]:[\\/]|\\\\[^\\\s]+\\)/.test(remaining)
    || (tmpdir().length > 1 && remaining.includes(tmpdir() + "/"));
}

export function validateEvidenceReport(report) {
  const issues = [];
  if (!isRecord(report)) return ["evidence report must be an object"];
  if (report.protocol !== QUALIFICATION_PROTOCOL) issues.push(`protocol must be ${QUALIFICATION_PROTOCOL}`);
  if (report.outcome !== "pass") issues.push(`outcome must be pass (found ${String(report.outcome)})`);
  if (!isRecord(report.toolchain) || !report.toolchain.node || !report.toolchain.pnpm || !report.toolchain.git) {
    issues.push("toolchain evidence is incomplete");
  }
  if (!Array.isArray(report.rows)) {
    issues.push("rows must be an array");
    return issues;
  }
  const seen = new Set();
  for (const row of report.rows) {
    if (!isRecord(row) || typeof row.key !== "string") {
      issues.push("row is malformed");
      continue;
    }
    if (seen.has(row.key)) issues.push(`duplicate row ${row.key}`);
    seen.add(row.key);
    if (!REQUIRED_ROWS.includes(row.key)) issues.push(`unexpected row ${row.key}`);
    if (row.status !== "pass") issues.push(`${row.key} status is ${String(row.status)}`);
    if (!Array.isArray(row.observations) || row.observations.length === 0) issues.push(`${row.key} has no command observations`);
    for (const [index, observation] of (row.observations ?? []).entries()) {
      if (!isRecord(observation) || typeof observation.command !== "string" || !observation.command) {
        issues.push(`${row.key} observation ${index} is missing a redacted command`);
      }
      if (!Number.isInteger(observation?.exitCode) || !Number.isInteger(observation?.expectedExit)) {
        issues.push(`${row.key} observation ${index} is missing exit codes`);
      }
      if (!/^[a-f0-9]{64}$/.test(observation?.stdoutSha256 ?? "") || !/^[a-f0-9]{64}$/.test(observation?.stderrSha256 ?? "")) {
        issues.push(`${row.key} observation ${index} is missing output hashes`);
      }
      if (typeof observation?.command === "string" && containsAbsolutePath(observation.command)) {
        issues.push(`${row.key} observation ${index} contains an unredacted absolute path`);
      }
    }
    const required = REQUIRED_ROW_EVIDENCE[row.key] ?? [];
    if (!isRecord(row.evidence)) {
      issues.push(`${row.key} is missing structured evidence`);
    } else {
      for (const key of required) {
        const value = row.evidence[key];
        if (value === undefined || value === null || value === "") issues.push(`${row.key} evidence is missing ${key}`);
        if (Array.isArray(value) && value.length === 0) issues.push(`${row.key} evidence ${key} is empty`);
      }
    }
  }
  for (const key of REQUIRED_ROWS) {
    if (!seen.has(key)) issues.push(`missing required row ${key}`);
  }
  if (!Array.isArray(report.limitations) || report.limitations.length === 0) {
    issues.push("limitations must be recorded");
  }
  let absolute = false;
  let sensitive = false;
  function inspect(text) {
    absolute ||= containsAbsolutePath(text);
    sensitive ||= redactText(text) !== text;
  }
  try {
    // Inspect keys and decoded strings before JSON escapes turn a newline
    // followed by a token into a word starting with the letter n.
    JSON.stringify(report, (key, value) => {
      inspect(key);
      if (typeof value === "string") inspect(value);
      return value;
    });
  } catch {
    issues.push("evidence report is not JSON serializable");
  }
  if (absolute) issues.push("evidence report contains an unredacted absolute path");
  if (sensitive) issues.push("evidence report contains an unredacted sensitive value");
  return issues;
}

function assertEvidenceComplete(report) {
  const issues = validateEvidenceReport(report);
  if (issues.length > 0) {
    throw new Error(`Qualification evidence is incomplete: ${issues.join("; ")}`);
  }
}

async function collectToolchain(context) {
  const node = await executeStep(context, null, "toolchain-node", context.nodeBin, ["--version"], { env: context.baseEnv });
  const pnpm = await executeStep(context, null, "toolchain-pnpm", context.pnpmBin, ["--version"], { env: context.baseEnv });
  const git = await executeStep(context, null, "toolchain-git", context.gitBin, ["--version"], { env: context.baseEnv });
  context.toolchain = {
    node: node.stdout.trim().replace(/^v/, ""),
    pnpm: pnpm.stdout.trim(),
    git: git.stdout.trim(),
    platform: platform(),
    arch: arch(),
    nodePath: process.version,
  };
  return context.toolchain;
}

function createPendingRows() {
  const titles = {
    "install-and-provenance": "Install and provenance",
    "bootstrap": "Bootstrap and self-adoption",
    "local-operation": "Local operation",
    "independent-review": "Independent review",
    "contracts": "Worker v1 and CLI contracts",
    "upgrade-and-recovery": "Upgrade and recovery",
  };
  return REQUIRED_ROWS.map((key) => ({
    key,
    title: titles[key],
    status: "pending",
    summary: "",
    observations: [],
    evidence: {},
  }));
}

export async function runQualification(options) {
  const workRoot = await mkdtemp(join(tmpdir(), "apk-standalone-qualification-"));
  const startedAt = new Date().toISOString();
  const rows = createPendingRows();
  const report = {
    protocol: QUALIFICATION_PROTOCOL,
    outcome: "pass",
    startedAt,
    completedAt: undefined,
    toolchain: {},
    install: {},
    rows,
    limitations: [],
    releaseCheckRequirement: "Run alongside pnpm release:check; neither check replaces the other.",
    publicationPerformed: false,
  };
  const context = {
    options,
    workRoot,
    rows,
    currentRow: null,
    nodeBin: process.execPath,
    pnpmBin: process.env.PNPM_BIN || "pnpm",
    gitBin: process.env.GIT_BIN || "git",
    hostCorepackHome: hostCorepackHome(),
    toolchain: {},
    baseEnv: undefined,
    gitEnv: undefined,
    fixtureEnv: undefined,
    networkIsolation: undefined,
    redactor: createRedactor([
      workRoot,
      options.packageDir,
      options.priorPackageDir,
      options.precedingPackageDir,
      homedir(),
    ]),
  };
  try {
    context.envDirs = await createEnvironmentDirs(join(workRoot, "envs", "base"));
    context.baseEnv = buildBaseEnvironment(context.envDirs, context.hostCorepackHome);
    context.gitEnv = context.baseEnv;
    context.fixtureEnv = buildOfflineEnvironment(context.baseEnv);
    await collectToolchain(context);
    report.toolchain = { ...context.toolchain };
    context.networkIsolation = await detectNetworkIsolation(context);
    ensure(context.networkIsolation.enforced || options.allowNetworkFallback,
      `Network isolation is unavailable on Node ${context.toolchain.node}: ${context.networkIsolation.detail} Use a supported isolated Node/OS environment, or pass --allow-network-fallback for a non-authoritative local replay.`);
    report.toolchain.networkIsolation = {
      method: context.networkIsolation.method,
      enforced: context.networkIsolation.enforced,
      detail: context.networkIsolation.detail,
      ...(context.networkIsolation.compiler ? { compiler: context.networkIsolation.compiler } : {}),
    };
    if (!context.networkIsolation.enforced) {
      report.limitations.push(`Local-operation network isolation fell back to ${context.networkIsolation.method}; this run is not authoritative for the isolation requirement.`);
    } else {
      context.fixtureEnv = buildNetworkDeniedEnvironment(context.baseEnv, context.networkIsolation);
    }
    context.redactor = createRedactor([
      workRoot,
      options.packageDir,
      options.priorPackageDir,
      options.precedingPackageDir,
      homedir(),
      ...Object.values(context.envDirs).filter((entry) => typeof entry === "string"),
    ]);

    const installRow = rows.find((row) => row.key === "install-and-provenance");
    context.currentRow = installRow;
    installRow.status = "running";
    context.currentPrepared = await prepareCurrentSource(context);
    const current = await installQualifiedPackage(context, installRow, {
      name: "current",
      prepared: context.currentPrepared,
      offline: options.mode === "local",
    });
    context.current = current;
    report.install = current.evidence;
    report.package = {
      name: current.manifest.name,
      version: current.manifest.version,
      mode: context.currentPrepared.mode,
    };
    installRow.evidence = current.evidence;
    installRow.summary = `Installed ${current.manifest.name}@${current.manifest.version} from ${current.evidence.sourceKind} with fresh store, frozen reinstall, matching dist hashes and all three aliases.`;
    installRow.status = "pass";

    context.currentRow = rows.find((row) => row.key === "bootstrap");
    context.currentRow.status = "running";
    context.currentRow.evidence = await runBootstrapRow(context);
    context.currentRow.summary = "Init, adopt preview/apply, generated instructions, repeated sync, lint, doctor, status and self-adoption fixture passed.";
    context.currentRow.status = "pass";

    context.currentRow = rows.find((row) => row.key === "local-operation");
    context.currentRow.status = "running";
    context.currentRow.evidence = await runLocalOperationRow(context);
    context.currentRow.summary = "Human and single-worker local tasks completed through native verification and owner gates with no integration dependency.";
    context.currentRow.status = "pass";

    context.currentRow = rows.find((row) => row.key === "independent-review");
    context.currentRow.status = "running";
    context.currentRow.evidence = await runIndependentReviewRow(context);
    context.currentRow.summary = "Separate reviewer rejected ambiguity, handed off the fix, re-verified the new candidate, preserved advisory notes and completed after gate.";
    context.currentRow.status = "pass";

    context.currentRow = rows.find((row) => row.key === "upgrade-and-recovery");
    context.currentRow.status = "running";
    const upgrade = await runUpgradeRow(context);
    context.currentRow.evidence = upgrade.evidence;
    context.currentRow.summary = `Prior build upgraded sequentially; historical tasks/evidence remained readable, current writes were read back on a rollback copy, and preceding intermediate is ${upgrade.evidence.preceding?.status ?? (context.options.precedingRef ? "covered" : "unavailable")}.`;
    context.currentRow.status = "pass";
    context.priorConsumer = upgrade.priorConsumer;

    context.currentRow = rows.find((row) => row.key === "contracts");
    context.currentRow.status = "running";
    context.currentRow.evidence = await runContractsRow(context, upgrade.priorConsumer);
    context.currentRow.summary = "CLI help, v1 packages/results in both directions, omission markers, blocked roles, text/JSON gates and documented refusals behaved as required.";
    context.currentRow.status = "pass";

    report.limitations.push(
      "Qualification runs on Linux; macOS, Windows, and other container layouts are not blanket-supported by this harness.",
      "Local replay packs the current checkout with its installed locked production dependencies; materialized prior/preceding refs use a frozen production-only install of their own lockfile and may access the registry when exact packages are not cached. Supply --prior-package-dir/--preceding-package-dir with installed locked dependencies for fully offline replay. Remote pre-tag SHA and post-tag ref modes install from GitHub.",
      "One writer version per Git common directory is required. Rollback reading runs only on a disposable copy with the prior binary; concurrent mixed writers are unsupported.",
      "The harness creates no tags, pushes no refs, and edits no consumer repository.",
    );
    if (upgrade.evidence.preceding?.status === "unavailable") {
      report.limitations.push("No preceding intermediate build was supplied; upgrade coverage applies to the prior stable build only.");
    }
    if (!context.networkIsolation.enforced) {
      report.limitations.push("Network isolation was not enforced in this run.");
    }
    assertEvidenceComplete(report);
  } catch (error) {
    report.outcome = "fail";
    const redactor = context.redactor;
    const message = redactor(error instanceof Error ? error.message : String(error));
    report.error = message;
    if (context.currentRow) {
      context.currentRow.status = "fail";
      context.currentRow.summary = message;
      if (context.currentRow.observations.length === 0) {
        context.currentRow.observations.push({
          id: "failure",
          command: "internal-qualification-step",
          cwd: "<fixture>",
          exitCode: 1,
          expectedExit: 0,
          durationMs: 0,
          stdoutSha256: hashText(""),
          stderrSha256: hashText(message),
          stdoutBytes: 0,
          stderrBytes: Buffer.byteLength(message),
          stderrSummary: message.slice(0, 500),
        });
      }
    }
  } finally {
    report.completedAt = new Date().toISOString();
    report.toolchain = { ...context.toolchain, ...(report.toolchain ?? {}) };
    if (options.keepFixtures) {
      report.fixtureRetained = true;
      process.stderr.write(`Qualification fixtures retained at ${workRoot}\n`);
    } else {
      await rm(workRoot, { recursive: true, force: true, maxRetries: 5, retryDelay: 20 });
    }
  }
  return report;
}

function usageText() {
  return [
    "Agentic Project Kit standalone qualification harness",
    "",
    "Usage:",
    "  node scripts/standalone-qualification.mjs --mode local --package-dir <dir> [--prior-ref v0.6.6] [--prior-package-dir <dir>] [--output <json>] [--json]",
    "  node scripts/standalone-qualification.mjs --mode pre-tag-sha --ref <40-hex-sha> --package-dir <candidate-checkout> [--prior-ref v0.6.6] [--output <json>]",
    "  node scripts/standalone-qualification.mjs --mode post-tag-ref --ref <vX.Y.Z[letter]> --package-dir <checkout> [--prior-ref v0.6.6] [--output <json>]",
    "",
    "Modes:",
    "  local          Offline replay from a local package snapshot (bundles production dependencies into a local tarball).",
    "  pre-tag-sha    Exact full-SHA GitHub install from a clean candidate checkout at that SHA.",
    "  post-tag-ref   Exact annotated tag GitHub install at its clean local peeled commit. Verify the remote object separately.",
    "",
    "Options:",
    "  --package-dir <dir>            Expected package snapshot and checkout (default: current directory).",
    "  --prior-ref <ref>              Prior stable ref to qualify for upgrade/recovery (default: v0.6.6).",
    "  --prior-package-dir <dir>      Local prior package snapshot instead of a GitHub ref.",
    "  --preceding-ref <ref>          Optional preceding intermediate build ref (also upgraded when available).",
    "  --preceding-package-dir <dir>  Local preceding intermediate package snapshot.",
    "  --output <path>                Write the redacted JSON evidence file.",
    "  --json                         Print the complete redacted JSON evidence to stdout.",
    "  --keep-fixtures                Retain disposable fixtures for post-failure inspection (never authoritative evidence).",
    "  --allow-network-fallback       Allow non-authoritative local-operation replay without enforced network denial.",
    "  -h, --help                     Show this help.",
    "",
    "Examples:",
    "  node scripts/standalone-qualification.mjs --mode local --package-dir . --prior-ref v0.6.6 --output tmp/apk/standalone-local.json",
    "  node scripts/standalone-qualification.mjs --mode pre-tag-sha --ref <full-candidate-sha> --package-dir . --prior-ref v0.6.6 --output tmp/apk/standalone-pretag.json",
    "  node scripts/standalone-qualification.mjs --mode post-tag-ref --ref v0.6.8 --package-dir . --prior-ref v0.6.6 --output tmp/apk/standalone-posttag.json",
    "",
    "Run this harness alongside `pnpm release:check`; neither replaces the other.",
    "The harness writes no tags, pushes no refs, and edits no consumer repository.",
  ].join("\n");
}

function printSummary(report, options) {
  const lines = [
    `Standalone qualification: ${report.outcome}`,
    `Protocol: ${report.protocol}`,
    `Package: ${report.package?.name ?? "unknown"}@${report.package?.version ?? "unknown"} (${report.package?.mode ?? report.install?.mode ?? "unknown"})`,
    `Toolchain: Node ${report.toolchain?.node ?? "?"}, pnpm ${report.toolchain?.pnpm ?? "?"}, ${report.toolchain?.git ?? "git ?"}`,
    `Network isolation: ${report.toolchain?.networkIsolation?.method ?? "?"} (${report.toolchain?.networkIsolation?.enforced ? "enforced" : "not enforced"})`,
    "Rows:",
  ];
  for (const row of report.rows ?? []) {
    lines.push(`  - ${row.key}: ${row.status}${row.summary ? ` — ${row.summary}` : ""}`);
  }
  if (report.error) lines.push(`Error: ${report.error}`);
  if (report.limitations?.length) {
    lines.push("Limitations:");
    for (const limitation of report.limitations) lines.push(`  - ${limitation}`);
  }
  if (options.output) lines.push(`Evidence: ${options.output}`);
  return lines.join("\n");
}

async function main(argv) {
  let options;
  try {
    options = parseQualificationArgs(argv);
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    return 1;
  }
  if (options.help) {
    console.log(usageText());
    return 0;
  }
  const report = await runQualification(options);
  if (options.output) {
    await mkdir(dirname(options.output), { recursive: true });
    await writeFile(options.output, `${JSON.stringify(report, null, 2)}\n`, "utf8");
  }
  if (options.json) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    console.log(printSummary(report, options));
  }
  return report.outcome === "pass" ? 0 : 1;
}

const invokedDirectly = process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === pathToFileURL(SCRIPT_PATH).href;
if (invokedDirectly) {
  main(process.argv.slice(2)).then((code) => {
    process.exitCode = code;
  }).catch((error) => {
    console.error(error instanceof Error ? error.stack ?? error.message : String(error));
    process.exitCode = 1;
  });
}
