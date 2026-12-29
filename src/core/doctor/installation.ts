import { lstat, open, realpath } from "node:fs/promises";
import { constants } from "node:fs";
import { isAbsolute, join, relative, resolve } from "node:path";

import { exactSource, inspectLock, type LockObservation } from "./pnpm.js";

export interface InstallationFinding {
  code: string;
  level: "pass" | "warn";
  message: string;
  paths: string[];
}

export interface InstallationReport {
  declared: "pinned" | "unfixed" | "absent" | "source-checkout" | "unknown";
  locked: "matched" | "mismatch" | "absent" | "unknown" | "not-applicable";
  present: "present" | "absent" | "unknown";
  findings: InstallationFinding[];
  source?: { type: "registry" | "github" | "other-github"; tag?: string; commit?: string; version?: string };
  resolution?: LockObservation;
}

type ReadResult = { status: "present"; text: string } | { status: "absent" | "unknown" };
const PACKAGE = "agentic-project-kit";
const LOCAL_PAYLOAD = `node_modules/${PACKAGE}/dist/cli/index.js`;

async function localPath(root: string, path: string): Promise<"present" | "absent" | "unknown"> {
  if (isAbsolute(path) || path.split(/[\\/]/).includes("..") || path.includes("\0")) return "unknown";
  try {
    const base = await realpath(root);
    const resolved = await realpath(join(root, path));
    const within = relative(base, resolved);
    if (isAbsolute(within) || /^\.\.(?:[/\\]|$)/.test(within)) return "unknown";
    return (await lstat(resolved)).isFile() ? "present" : "unknown";
  } catch (error: unknown) {
    return error && typeof error === "object" && "code" in error && error.code === "ENOENT" ? "absent" : "unknown";
  }
}

export async function readRegular(path: string, limit: number): Promise<Buffer> {
  const file = await open(path, constants.O_RDONLY | constants.O_NONBLOCK | constants.O_NOFOLLOW);
  try {
    const info = await file.stat();
    if (!info.isFile() || info.size > limit) throw new Error("Unsupported file or size");
    const data = Buffer.alloc(info.size + 1);
    let size = 0;
    while (size < data.length) {
      const { bytesRead } = await file.read(data, size, data.length - size, size);
      if (!bytesRead) break;
      size += bytesRead;
    }
    if (size !== info.size) throw new Error("File changed during inspection");
    return data.subarray(0, size);
  } finally { await file.close(); }
}

async function readBounded(root: string, path: string, limit = 64 * 1024): Promise<ReadResult> {
  const status = await localPath(root, path);
  if (status !== "present") return { status };
  try {
    const bytes = await readRegular(join(root, path), limit);
    return { status: "present", text: new TextDecoder("utf-8", { fatal: true }).decode(bytes) };
  } catch { return { status: "unknown" }; }
}

export function manifestObject(text: string): Record<string, unknown> | undefined {
  try {
    const value: unknown = JSON.parse(text);
    // JSON.parse keeps the last duplicate. Walk just the structural tokens of
    // the validated JSON to reject repeated keys, including escaped spellings.
    const stack: Set<string>[] = [];
    for (const match of text.matchAll(/"(?:\\.|[^"\\])*"(\s*:)?|[{}]/g)) {
      if (match[0] === "{") stack.push(new Set());
      else if (match[0] === "}") stack.pop();
      else if (match[1]) {
        const key = JSON.parse(match[0].slice(0, -match[1].length));
        const fields = stack[stack.length - 1];
        if (fields.has(key)) return undefined;
        fields.add(key);
      }
    }
    return value !== null && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : undefined;
  } catch { return undefined; }
}

export function renderInstallationFinding(finding: InstallationFinding): string {
  return `${finding.code}: ${finding.message} Evidence: ${finding.paths.join(", ")}.`;
}

export async function inspectApkInstallation(rootDirectory: string): Promise<InstallationReport> {
  const root = resolve(rootDirectory);
  const findings: InstallationFinding[] = [];
  const add = (code: string, message: string, paths: string[], level: "pass" | "warn" = "warn") => findings.push({ code, level, message, paths });
  const report: InstallationReport = { declared: "absent", locked: "not-applicable", present: await localPath(root, LOCAL_PAYLOAD), findings };
  const manifestRead = await readBounded(root, "package.json");
  const manifest = manifestRead.status === "present" ? manifestObject(manifestRead.text) : undefined;
  if (manifestRead.status === "unknown" || (manifestRead.status === "present" && !manifest)) {
    report.declared = "unknown";
    add("manifest-unknown", "Package declaration is malformed, external, unreadable, or exceeds 64 KiB; inspect it manually.", ["package.json"]);
  }
  const declarations: unknown[] = [];
  let section = "";
  for (const field of ["dependencies", "devDependencies", "optionalDependencies", "peerDependencies"]) {
    const group = manifest?.[field];
    if (group !== undefined && (!group || typeof group !== "object" || Array.isArray(group))) {
      report.declared = "unknown";
      add("declaration-unknown", "Dependency sections are malformed; inspect package metadata before choosing an installation path.", ["package.json"]);
    }
    if (group && typeof group === "object" && !Array.isArray(group) && PACKAGE in group) {
      declarations.push((group as Record<string, unknown>)[PACKAGE]);
      section = field;
    }
  }
  let pin: string | undefined;
  if (report.declared !== "unknown" && section !== "peerDependencies" && declarations.length === 1 && typeof declarations[0] === "string") {
    pin = declarations[0];
    const source = exactSource(pin);
    report.declared = source ? "pinned" : "unfixed";
    if (source) {
      const { repo, ...ref } = source;
      report.source = { ...ref, type: !repo ? "registry" : repo.toLowerCase() === "haidadaniel/agenticprojectkit" ? "github" : "other-github" };
    }
  } else if (declarations.length > 0) {
    report.declared = "unknown";
    add("declaration-unknown", "APK declaration is duplicated or not a string; reconcile package metadata.", ["package.json"]);
  } else if (manifest?.name === PACKAGE && await localPath(root, "dist/cli/index.js") === "present") {
    report.declared = "source-checkout";
    add("source-checkout", "APK source checkout: validate its committed build and dependency lock through the repository release workflow.", ["package.json"], "pass");
  }
  if (pin) {
    const lock = await readBounded(root, "pnpm-lock.yaml", 1024 * 1024);
    if (lock.status === "present") {
      report.resolution = inspectLock(lock.text, pin, section);
      report.locked = report.resolution.status;
    } else report.locked = lock.status;
    const otherLocks = await Promise.all(["package-lock.json", "yarn.lock", "bun.lock", "bun.lockb"].map((path) => localPath(root, path)));
    if (otherLocks.some((status) => status !== "absent") || (typeof manifest?.packageManager === "string" && !manifest.packageManager.startsWith("pnpm@"))) {
      report.locked = "unknown";
      report.resolution = { status: "unknown", reason: "conflicting-managers" };
    }
    if (report.declared === "pinned" && report.locked === "matched") {
      add("pinned-declaration", "Exact APK declaration matches the supported root lock entry. This is reproducible metadata, not an observed install or launch.", ["package.json", "pnpm-lock.yaml"], "pass");
    } else {
      add("pin-unresolved", `APK declaration is ${report.declared}; lock evidence is ${report.locked}. Reconcile an exact source/version pin and lockfile manually; only pnpm v9 root importer metadata is inspected.`, ["package.json", "pnpm-lock.yaml"]);
    }
    if (report.present !== "present") add("local-payload-unavailable", `Local CLI payload is ${report.present}; perform the documented pinned install or inspect the external/symlinked target.`, [LOCAL_PAYLOAD]);
    const installed = await readBounded(root, `node_modules/${PACKAGE}/package.json`);
    const installedManifest = installed.status === "present" ? manifestObject(installed.text) : undefined;
    const version = installedManifest?.version;
    if (report.present === "present" && (installedManifest?.name !== PACKAGE || typeof version !== "string")) add("installed-identity-unknown", "CLI payload is present but package identity is not established; inspect installed metadata.", [LOCAL_PAYLOAD, `node_modules/${PACKAGE}/package.json`]);
    const expected = report.source?.version ?? report.resolution?.version;
    if (expected && typeof version === "string" && version !== expected) add("installed-version-mismatch", "Installed APK version disagrees with the exact declared version/tag; reconcile the local installation before using it.", ["package.json", `node_modules/${PACKAGE}/package.json`]);
  }

  let localInvocation = false;
  let wrapperInvocation = false;
  let externalPrerequisite = false;
  let externalPin = false;
  const docs: string[] = [];
  for (const path of ["README.md", "AGENTS.md"]) {
    const document = await readBounded(root, path);
    if (document.status === "unknown") add("instructions-unknown", "Installation instructions are unreadable, external, or exceed 64 KiB; inspect manually.", [path]);
    if (document.status !== "present") continue;
    docs.push(path);
    localInvocation ||= /\bpnpm\s+exec\s+(?:apk|apkit|agentic-project-kit)\b/.test(document.text);
    wrapperInvocation ||= /scripts\/apk\.sh/.test(document.text);
    externalPrerequisite ||= /(?:after installing (?:the )?(?:kit|APK|AgenticProjectKit)|(?:install|installed)\s+(?:APK|AgenticProjectKit)\s+(?:separately|globally)|(?:external|global)\s+(?:APK|AgenticProjectKit)\s+(?:installation|prerequisite))/i.test(document.text);
    externalPin ||= /(?:AgenticProjectKit|agentic-project-kit)[^\r\n]{0,100}(?:#v?\d+\.\d+\.\d+|\bv\d+\.\d+\.\d+)/i.test(document.text);
  }
  if (report.declared === "absent") {
    if (externalPrerequisite) add("external-prerequisite", `Instructions require a separate APK installation; ${externalPin ? "a version/source reference is present but acquisition is unverified" : "no supported exact version/source reference was found"}. Document a repeatable prerequisite or repository pin.`, docs);
    else add("installation-undeclared", "No repository APK declaration or recognized external prerequisite was found. Document a pinned installation; the running CLI or PATH is not clean-checkout evidence.", ["package.json", ...docs]);
  }
  if (docs.length === 0 && report.declared !== "source-checkout") add("installation-instructions-missing", "No readable README.md or AGENTS.md installation guidance was inspected; document the acquisition and invocation steps.", ["README.md", "AGENTS.md"]);
  if (localInvocation && report.declared !== "source-checkout" && (report.declared === "absent" || report.present !== "present")) add("local-invocation-unresolved", "Instructions use pnpm exec APK but a declared local CLI installation is not established; reconcile instructions and the pinned installation.", docs);

  const wrapper = await readBounded(root, "scripts/apk.sh");
  if (wrapper.status === "unknown") add("launcher-unknown", "Wrapper is unreadable, external, or exceeds 64 KiB; its target is unknown.", ["scripts/apk.sh"]);
  if (wrapper.status === "absent" && wrapperInvocation) add("launcher-missing", "Instructions reference an absent wrapper; restore it or update the documented invocation.", ["scripts/apk.sh", ...docs]);
  if (wrapper.status === "present") {
    const commands = wrapper.text.split(/\r?\n/).filter((line) => line.trim() && !line.trim().startsWith("#"));
    const literal = commands.length === 1 ? commands[0].match(/^\s*(?:exec\s+)?node\s+(?:"([^"$`]+)"|'([^']+)'|([^\s"'$`]+))(?:\s+"\$@")?\s*$/) : undefined;
    const target = literal?.slice(1).find(Boolean);
    if (!target) add("launcher-dynamic", "Wrapper target is dynamic or outside the supported single literal node command; inspect it manually without executing it.", ["scripts/apk.sh"]);
    else {
      const present = await localPath(root, target);
      if (present !== "present") add("launcher-payload-unavailable", `Literal wrapper payload is ${present}; restore the declared payload or reconcile the launcher.`, ["scripts/apk.sh", /^[A-Za-z0-9_. /-]{1,240}$/.test(target) ? target : "literal node target"]);
      if (localInvocation && resolve(root, target) !== resolve(root, LOCAL_PAYLOAD)) add("launcher-disagreement", "Instructions use pnpm exec APK while the wrapper targets a different path; establish one documented source/version and reconcile both paths.", ["scripts/apk.sh", ...docs]);
    }
  }
  return report;
}
