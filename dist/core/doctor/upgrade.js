import { execFileSync } from "node:child_process";
import { join, relative, resolve } from "node:path";
import { inspectTaskContracts } from "../config/compatibility.js";
import { CONFIG_PATH, readAgenticConfigFile } from "../config/file.js";
import { resolveContainedRepositoryPath } from "../config/paths.js";
import { APK_OPERATIONAL_IGNORE_ENTRIES, parseCheckIgnoreOutput, TRACKED_OPERATIONAL_SPECS } from "../init/operational-paths.js";
import { inspectLifecycleWriterProtocol } from "../repository/lifecycle-removal.js";
import { lifecycleGitArgs, lifecycleGitEnvironment, readPendingLifecycleRemoval } from "../repository/lifecycle-sources.js";
import { syncAgentExports } from "../sync/index.js";
import { getTaskVerification, validateTaskDependencies } from "../tasks/index.js";
import { readTaskEvidenceWithSources, TASK_EVIDENCE_COMMAND_MAX_LENGTH } from "../tasks/evidence.js";
import { readVerificationRunRecords } from "../tasks/verification-runs.js";
import { inspectInstallationIdentity } from "./identity.js";
import { manifestObject, readRegular } from "./installation.js";
const supervisedPin = "773b69aee32ba1882299dcc8db797da3dbfa6eaa";
const restore = "Preserve the original manifest, lock, reviewed archive, Git common directory and journals. Test frozen rollback and historical gates in isolation.";
async function optional(root, file) {
    try {
        return new TextDecoder("utf-8", { fatal: true }).decode(await readRegular(await resolveContainedRepositoryPath(root, file, "file"), 65536));
    }
    catch (error) {
        if (error.code === "ENOENT")
            return undefined;
        throw error;
    }
}
async function contracts(root, report) {
    const text = await optional(root, CONFIG_PATH);
    if (!text || !manifestObject(text))
        throw new Error("Missing or ambiguous configuration");
    const { taskDirectory } = await readAgenticConfigFile(root);
    await resolveContainedRepositoryPath(root, join(taskDirectory, "archive"));
    const { inspection, parsed } = await inspectTaskContracts(root, taskDirectory);
    if (!inspection.coverage.complete)
        report("task-inspection-incomplete", "Resolve unreadable files or inspection bounds before switching.");
    for (const entry of inspection.entries) {
        if (entry.status !== "parseable")
            report("task-" + entry.status, "Inspect this contract with the target reader and agree on a repair.", { path: entry.path });
    }
    const ids = new Set();
    for (const { path, task, archived } of parsed) {
        const taskId = task.id;
        if (ids.has(taskId))
            report("duplicate-task-id", "Reconcile duplicate identities and dependencies.", { taskId, path });
        ids.add(taskId);
        if (archived || task.state === "done" || task.state === "canceled")
            continue;
        if (task.state === "doing" || task.state === "review") {
            report("active-owner", "Settle the claim and outstanding work on the original writer.", { taskId, path });
        }
        for (const { id, command } of getTaskVerification(task)) {
            if (command !== undefined && (command.length > TASK_EVIDENCE_COMMAND_MAX_LENGTH || /[\r\n]/.test(command))) {
                report("verification-command-invalid", "Use an equivalent tracked script and a short single-line invocation. For a pinned task obtain an operator-approved amendment before task epoch. Keep lint enabled.", { taskId, path, checkId: id, units: command.length });
            }
        }
    }
    for (const issue of validateTaskDependencies(parsed.filter(f => !f.archived), parsed.filter(f => f.archived))) {
        report("dependency-" + issue.kind, "Repair the dependency graph before switching.", { taskId: issue.taskId });
    }
    return { ...inspection.coverage, taskDirectory };
}
// Use only plumbing, with no refresh of the index or fsmonitor hook. Never run
// the inspected repository's APK, package manager, aliases or hook scripts.
async function gitChecks(root, report, taskLock) {
    const git = (args, input) => execFileSync("git", lifecycleGitArgs(args), {
        cwd: root, env: lifecycleGitEnvironment(false, false), input, encoding: "utf8",
        timeout: 5000, maxBuffer: 1024 * 1024, stdio: ["pipe", "pipe", "pipe"],
    });
    if (git(["rev-parse", "--show-prefix"]) !== "\n")
        throw new Error("Expected project root");
    const common = resolve(root, git(["rev-parse", "--git-common-dir"]).trimEnd());
    if (await inspectLifecycleWriterProtocol(common))
        report("writer-incompatible", "Keep the writer marker. Settle all linked checkouts on one compatible writer.");
    if (await readPendingLifecycleRemoval(root))
        report("cleanup-pending", "Finish workspace recovery on the original writer.");
    const hooks = new Set([".husky/pre-commit", ".husky/pre-push"]);
    for (const name of ["pre-commit", "pre-push"]) {
        const hook = resolve(root, git(["rev-parse", "--git-path", "hooks/" + name]).trimEnd());
        hooks.add(relative(root, hook));
    }
    for (const path of hooks) {
        try {
            const text = await optional(root, path);
            if (text)
                report(/\blint\b/.test(text) ? "lint-hook" : "hook-present", "Inspect the hook and run target lint before the pin change. Preserve existing checks.", { path, level: "notice" });
        }
        catch {
            report("hook-unknown", "Inspect the external or unreadable hook separately.");
        }
    }
    const configuredPath = (path) => path === ".tasks/.apk.lock" ? taskLock : path;
    const indexed = git(["--literal-pathspecs", "ls-files", "-z", "--", ...TRACKED_OPERATIONAL_SPECS.map(configuredPath)]);
    if (indexed.split("\0").some(path => path && ![".agentic/agents/.gitkeep", ".agentic/runs/.gitkeep"].includes(path))) {
        report("operational-index", "Inspect tracked operational paths with doctor. Preserve local evidence before changing the index.");
    }
    const probes = [...APK_OPERATIONAL_IGNORE_ENTRIES.map(configuredPath), ".agentic/verify/apk-probe.log", "!.agentic/config.json"];
    const paths = probes.map(entry => entry === taskLock ? entry : entry.replace(/^[!\/]/, "").replace(/\/\*?$/, "/apk-probe"));
    let output;
    try {
        output = git(["check-ignore", "--no-index", "--verbose", "--non-matching", "-z", "--stdin"], paths.join("\0") + "\0");
    }
    catch (error) {
        const failure = error;
        if (failure.status !== 1 || !failure.stdout)
            throw error;
        output = failure.stdout;
    }
    const matches = parseCheckIgnoreOutput(output, paths);
    if (!matches)
        throw new Error("Unrecognized Git output");
    for (const [i, path] of paths.entries()) {
        const rule = matches.get(path);
        const ok = path === taskLock ? rule && !rule.pattern.startsWith("!")
            : probes[i] === "!.agentic/config.json" ? !rule || rule.pattern.startsWith("!")
                : rule && rule.pattern.startsWith("!") === probes[i].startsWith("!");
        if (!ok)
            report("ignore-incompatible", "Preview apk adopt. Check effective rules and later negations on a fresh checkout.", { path });
    }
}
export async function checkUpgrade(root, entrypoint = process.argv[1]) {
    const findings = [];
    const report = (code, action, details) => { findings.push({ code, action, level: "block", ...details }); };
    const identity = await inspectInstallationIdentity(root, entrypoint);
    const { declared, installed, locked, launcher } = identity;
    if (declared.status !== "pinned")
        report("declaration-" + declared.status, "Confirm the project root and exact APK source.");
    if (locked.status !== "matched")
        report(locked.reason === "missing-integrity" ? locked.reason : "lock-" + locked.status, "Regenerate the lock with compatible pnpm in isolation. Check the archive SHA-512 and frozen install.", { path: "pnpm-lock.yaml" });
    if (installed.status !== "observed")
        report("installation-" + installed.status, "Verify a contained frozen installation of the original version.");
    if (launcher.status !== "observed")
        report("target-unknown", "Invoke the reviewed target by absolute path.");
    if (identity.reasons.includes("installed-version-disagrees"))
        report("installed-version-conflict", restore);
    if (installed.status === "observed" && launcher.status === "observed" && launcher.version === installed.version &&
        identity.reasons.includes("different-launcher-bytes"))
        report("same-version-conflict", "Compare both distributions and manifests with separately reviewed archive fingerprints.");
    for (const code of identity.diagnostics.filter(code => code.startsWith("launcher-"))) {
        report(code, "Inspect the project wrapper and reconcile its target without executing it.");
    }
    const [major, minor, patch] = process.versions.node.split(".").map(Number);
    if (major < 22 || (major === 22 && (minor < 22 || (minor === 22 && patch < 1))))
        report("node-incompatible", "Use Node >=22.22.1.");
    const manifest = manifestObject(await optional(root, "package.json").catch(() => undefined) ?? "");
    const manager = typeof manifest?.packageManager === "string" && /^pnpm@12\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)(?:\+sha\d+\.[a-f0-9]+)?$/.test(manifest.packageManager)
        ? manifest.packageManager.split("+")[0] : null;
    if (!manager || Number(manager.split(".")[1]) < 29)
        report("pnpm-unconfirmed", "Check project pnpm ^12.29.0 and align the manager pin and CI.");
    const tasks = await contracts(root, report).catch(() => {
        report("contracts-unknown", "Check configuration and task directory containment.", { path: CONFIG_PATH });
        return null;
    });
    let exports = null;
    if (tasks) {
        try {
            for (const file of ["AGENTS.md", "CLAUDE.md", "GEMINI.md"])
                await optional(root, file);
            exports = await syncAgentExports(root);
            for (const key of ["missing", "stale"]) {
                for (const path of exports[key])
                    report("export-" + key, "Review a generated copy separately. Merge custom instructions by hand and recheck sync.", { path });
            }
        }
        catch {
            report("exports-unknown", "Inspect agent export paths, size and permissions.");
        }
    }
    const taskLock = (tasks?.taskDirectory ?? ".tasks") + "/.apk.lock";
    try {
        await gitChecks(root, report, taskLock);
    }
    catch {
        report("git-unknown", "Run at the project Git root with trusted Git. Inspect the index, hooks and ignore rules.");
    }
    let priorReader = "unknown";
    let records = 0;
    try {
        const runs = await readVerificationRunRecords(root);
        const ended = new Set(runs.filter(row => row.event === "terminal").map(row => row.runId));
        if (runs.some(row => !ended.has(row.runId)))
            report("verification-unsettled", "Settle interrupted verification with the original writer.");
        for (const path of [taskLock, ".agentic/verification-runs.append.lock", ".agentic/evidence.append.lock"]) {
            if (await optional(root, path) !== undefined)
                report("writer-lock", "Confirm writer ownership and settle the operation. Preserve the lock.", { path });
        }
        const evidence = await readTaskEvidenceWithSources(root);
        records = evidence.records.length;
        if (!evidence.complete)
            throw new Error("Incomplete history");
        const oversized = evidence.records.some(({ subject }) => (subject.excludedFiles?.length ?? 0) > 128 || (subject.excludedCommitShas?.length ?? 0) > 64);
        priorReader = oversized ? "unsupported" : records ? "within-exclusion-limits" : "unproven";
        if (oversized)
            report("prior-reader-unsupported", "Keep the newer reader and original evidence. Never truncate exclusions for v0.6.6 or 0392.", {
                level: installed.status === "observed" && installed.version === "0.6.6" ? "block" : "notice",
            });
    }
    catch {
        report("journals-unknown", "Resolve incomplete or incompatible lifecycle sources before upgrading.");
    }
    const rollbackMetadata = declared.status === "pinned" && locked.status === "matched" && installed.status === "observed" &&
        !identity.reasons.includes("installed-version-disagrees");
    report(rollbackMetadata ? "rollback-unverified" : "rollback-missing", restore, { level: rollbackMetadata ? "notice" : "block" });
    report("writer-inventory", "Stop writers in all linked checkouts and verify a single version before switching.", { level: "notice" });
    const blockers = findings.filter(f => f.level === "block").length;
    return {
        protocol: "apk-upgrade-check-v1", readiness: blockers ? "blocked" : "local-checks-passed", blockers,
        identity, runtime: { node: process.versions.node, declaredManager: manager, actualManager: "unverified" },
        commandLimitUtf16: TASK_EVIDENCE_COMMAND_MAX_LENGTH, tasks, exports, findings,
        rollback: { metadata: rollbackMetadata ? "observed" : "missing", priorReader, records, replay: "unverified" },
        supervised: { requiredCommit: supervisedPin, declaredPin: declared.source?.commit === supervisedPin && declared.source.type === "github",
            target: "ineligible-without-reviewed-profile", admission: "unknown" },
    };
}
