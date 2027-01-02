import { resolve } from "node:path";
import { createWorkspace, prepareWorkspace, listCommonGitWorktreeInventory, listWorkspaceStatuses, removeWorkspace, reclaimWorkspaces, preserveWorkspaceLifecycle, renderCreateWorkspaceResult, renderRemoveWorkspaceResult, renderWorkspaceStatuses, renderWorktreeInventory, } from "../../core/workspaces/index.js";
import { resolveBranchPlan, BRANCH_PLAN_PROTOCOL } from "../../core/workspaces/branch-plan.js";
import { adoptWorkspace, adoptionFactDigest, renderAdoptionResult } from "../../core/workspaces/adoption.js";
const WORKSPACES_HELP_TEXT = [
    "Agentic Project Kit",
    "",
    "Usage:",
    "  apk workspaces plan [--task <task-id>] [--intent <intent>] [--topic <topic>] [--target <branch>] [--branch <name>] [--baseline <ref>] [--json]",
    "  apk workspaces create --task <task-id> --owner <agent-id> [--resource <worker-id>] [--run <run-id>] [--branch <name>] [--name <dir>] [--baseline <ref>] [--intent task|hotfix] [--target <branch>] [--expect-plan <plan-id>] [--json]",
    "  apk workspaces prepare --task <task-id> --owner <agent-id> [--branch <name>] [--name <dir>] [--baseline <ref>] [--intent task|hotfix] [--target <branch>] [--expect-plan <plan-id>] [--json]",
    "  apk workspaces list [--json]",
    "  apk workspaces status [--json]",
    "  apk workspaces inventory [--json] [--paths]",
    "  apk workspaces adopt <workspace-id> --task <task-id> --owner <agent-id> --actor <operator-id> [--authorization <sha256>] [--apply] [--json]",
    "  apk workspaces preserve <workspace-id> [--apply] [--json]",
    "  apk workspaces cleanup --at-capacity --target <local-branch> [--local-reboot] [--apply] [--json]",
    "  apk workspaces cleanup <workspace-id> [--apply [--rollback] [--expect-proof <digest>]] [--target <local-branch>] [--json]",
    "",
    "Safe Git worktree lifecycle for parallel top-level workers.",
    "Plan previews task, hotfix, idea, research, planning, sprint, release, contracts, integration or recovery without writing.",
    "Use the returned planId with --expect-plan to guard a planned create or prepare.",
    "Successful creation prints the usable checkout path; failures print bounded diagnostics and no success receipt.",
    "list and status take no positional arguments. --baseline pins a ref; --base is not supported.",
    "Creation validates repository root, path containment, ownership, and collisions before mutation.",
    "--run proves the task/run binding against canonical session state before mutation and automatically captures that session's resource identity.",
    "--resource requires --run and must equal the canonical session resource exactly; omit it to inherit the canonical resource.",
    "Preserve previews or publishes an immutable lifecycle snapshot without authorizing cleanup.",
    "Use --expect-proof <digest> with cleanup --apply to require the same preview inputs.",
    "At capacity preview the oldest verified workspaces first. Authorized --apply aims for eight free slots.",
    "Use --local-reboot only for settled checks on the same Linux host with a trusted persistent system journal.",
    "Inventory reports live Git slots, capacity limits and pending cleanup. Counts alone never establish eligibility.",
    "Cleanup is dry-run and read-only by default; --apply removes only an exact APK-owned worktree after terminal task proof, retained candidate and integration into a named local target branch (default: the primary checkout's current branch).",
    "APK never deletes a repository root, foreign/user worktree, dirty worktree, unmarked path, branch ref or unrelated Git registration, and never runs a global prune.",
].join("\n");
function hasHelpFlag(argv) {
    return argv.includes("--help") || argv.includes("-h");
}
function parseFlag(argv, flag) {
    const index = argv.indexOf(flag);
    if (index !== argv.lastIndexOf(flag))
        throw new Error(`Duplicate option: ${flag}`);
    if (index === -1)
        return undefined;
    if (index === argv.length - 1 || argv[index + 1].startsWith("-")) {
        throw new Error(`${flag} requires a value.`);
    }
    return argv[index + 1];
}
function positionalArgs(argv, valueFlags) {
    const positional = [];
    for (let index = 0; index < argv.length; index += 1) {
        const arg = argv[index];
        if (arg.startsWith("-"))
            continue;
        if (valueFlags.includes(argv[index - 1] ?? ""))
            continue;
        positional.push(arg);
    }
    return positional;
}
function rejectUnknown(argv, known) {
    const allowed = new Set([...known, "--help", "-h"]);
    for (const arg of argv) {
        if (arg.startsWith("-") && !allowed.has(arg)) {
            throw new Error(`Unknown option: ${arg}`);
        }
    }
}
function branchOptions(argv) {
    return {
        intent: parseFlag(argv, "--intent"),
        target: parseFlag(argv, "--target"),
        branch: parseFlag(argv, "--branch"),
        baseline: parseFlag(argv, "--baseline"),
    };
}
async function runPlan(argv) {
    const json = argv.includes("--json");
    try {
        const flags = ["--task", "--intent", "--topic", "--target", "--branch", "--baseline"];
        rejectUnknown(argv, [...flags, "--json"]);
        if (positionalArgs(argv, flags).length)
            throw new Error("workspaces plan takes no positional arguments.");
        const plan = await resolveBranchPlan({
            rootDirectory: resolve(process.cwd()),
            taskId: parseFlag(argv, "--task"),
            topic: parseFlag(argv, "--topic"),
            ...branchOptions(argv),
        });
        console.log(json ? JSON.stringify(plan, null, 2) : [
            `Policy: v${plan.policyVersion} ${plan.mode} (${plan.intent})`,
            `Current: ${plan.currentRef ?? "detached"}`,
            `Base: ${plan.baseRef ?? "none"} ${plan.baselineHeadSha ?? ""}`,
            `Branch: ${plan.branch ?? "none"}`,
            `Target: ${plan.target ?? "none"}`,
            `Plan: ${plan.planId}`,
            ...plan.reasons, ...plan.warnings, plan.nextAction,
        ].join("\n"));
        return 0;
    }
    catch (error) {
        if (!json)
            throw error;
        console.log(JSON.stringify({ protocol: BRANCH_PLAN_PROTOCOL, planId: null,
            reasons: [error instanceof Error ? error.message : "Branch plan unavailable."], nextAction: "Resolve the reported conflict and preview again." }));
        return 1;
    }
}
async function runCreate(argv) {
    const known = ["--task", "--owner", "--resource", "--run", "--branch", "--name", "--baseline", "--intent", "--target", "--expect-plan", "--json"];
    if (argv.includes("--base")) {
        throw new Error("--base is not supported; managed workspaces stay inside the configured repository base. Use --name for the directory name.");
    }
    rejectUnknown(argv, known);
    if (positionalArgs(argv, ["--task", "--owner", "--resource", "--run", "--branch", "--name", "--baseline", "--intent", "--target", "--expect-plan"]).length > 0) {
        throw new Error("workspaces create takes no positional arguments.");
    }
    const taskId = parseFlag(argv, "--task");
    const owner = parseFlag(argv, "--owner");
    if (!taskId || !owner) {
        throw new Error("--task and --owner are required for workspace create.");
    }
    const result = await createWorkspace({
        rootDirectory: resolve(process.cwd()),
        taskId,
        owner,
        resourceId: parseFlag(argv, "--resource"),
        runId: parseFlag(argv, "--run"),
        ...branchOptions(argv),
        name: parseFlag(argv, "--name"),
        expectPlan: parseFlag(argv, "--expect-plan"),
        onBranchWarning: (message) => console.error(message),
    });
    if (argv.includes("--json")) {
        console.log(renderCreateWorkspaceResult(result, true));
    }
    else {
        console.log([
            `Workspace: ${result.record.id}`,
            `Task: ${result.record.taskId}`,
            `Branch: ${result.record.branch}`,
            `Worktree id: ${result.record.worktreeId}`,
            `Checkout: ${result.record.worktreePath}`,
            `Baseline: ${result.record.baselineHeadSha ?? "unknown"}`,
            `Candidate: ${result.record.candidateRevision ?? "unknown"}`,
            "",
        ].join("\n"));
    }
    return 0;
}
async function runPrepare(argv) {
    const known = ["--task", "--owner", "--branch", "--name", "--baseline", "--intent", "--target", "--expect-plan", "--json"];
    if (argv.includes("--base")) {
        throw new Error("--base is not supported; managed workspaces stay inside the canonical primary base. Use --name for the directory name.");
    }
    rejectUnknown(argv, known);
    if (positionalArgs(argv, ["--task", "--owner", "--branch", "--name", "--baseline", "--intent", "--target", "--expect-plan"]).length > 0) {
        throw new Error("workspaces prepare takes no positional arguments.");
    }
    const taskId = parseFlag(argv, "--task");
    const owner = parseFlag(argv, "--owner");
    if (!taskId || !owner)
        throw new Error("--task and --owner are required for workspace prepare.");
    const result = await prepareWorkspace({
        rootDirectory: resolve(process.cwd()),
        taskId,
        owner,
        ...branchOptions(argv),
        name: parseFlag(argv, "--name"),
        expectPlan: parseFlag(argv, "--expect-plan"),
        onBranchWarning: (message) => console.error(message),
    });
    if (argv.includes("--json")) {
        console.log(JSON.stringify({
            protocol: "apk-workspace-state-v1",
            workspace: result.record,
            checkoutPath: result.checkoutPath,
            claimed: result.claimed,
        }, null, 2));
    }
    else {
        console.log([
            `Workspace: ${result.record.id}`,
            `Task: ${result.record.taskId}`,
            `Branch: ${result.record.branch}`,
            `Checkout: ${result.checkoutPath}`,
            `Claimed: ${result.claimed}`,
            "",
        ].join("\n"));
    }
    return 0;
}
async function runListOrStatus(argv) {
    rejectUnknown(argv, ["--json"]);
    if (positionalArgs(argv, []).length > 0) {
        throw new Error("workspaces list and status take no positional arguments.");
    }
    const entries = await listWorkspaceStatuses(resolve(process.cwd()));
    console.log(renderWorkspaceStatuses(entries, argv.includes("--json")));
    return 0;
}
async function runAdopt(argv) {
    const known = ["--task", "--owner", "--actor", "--authorization", "--apply", "--json"];
    rejectUnknown(argv, known);
    const positional = positionalArgs(argv, ["--task", "--owner", "--actor", "--authorization"]);
    if (positional.length !== 1) {
        throw new Error("Usage: apk workspaces adopt <workspace-id> --task <task-id> --owner <agent-id> --actor <operator-id> [--authorization <sha256>] [--apply] [--json]");
    }
    const taskId = parseFlag(argv, "--task");
    const owner = parseFlag(argv, "--owner");
    const actor = parseFlag(argv, "--actor");
    if (!taskId || !owner || !actor) {
        throw new Error("workspaces adopt requires --task, --owner and --actor.");
    }
    const result = await adoptWorkspace({
        rootDirectory: resolve(process.cwd()),
        id: positional[0],
        taskId,
        owner,
        actor,
        authorization: parseFlag(argv, "--authorization"),
        apply: argv.includes("--apply"),
    });
    const json = argv.includes("--json");
    if (json && !result.applied) {
        console.log(`${JSON.stringify({
            protocol: "apk-workspace-adoption-proof-v1",
            applied: false,
            reason: result.reason,
            preview: result.preview,
            expectedDigest: adoptionFactDigest(result.preview),
        }, null, 2)}\n`);
    }
    else {
        console.log(renderAdoptionResult(result, json));
    }
    return 0;
}
async function runInventory(argv) {
    rejectUnknown(argv, ["--json", "--paths"]);
    const inventory = await listCommonGitWorktreeInventory(resolve(process.cwd()), {
        includePaths: argv.includes("--paths"),
    });
    console.log(renderWorktreeInventory(inventory, argv.includes("--json")));
    return inventory.complete ? 0 : 1;
}
async function runPreserve(argv) {
    rejectUnknown(argv, ["--apply", "--json"]);
    const positional = positionalArgs(argv, []);
    if (positional.length !== 1)
        throw new Error("Usage: apk workspaces preserve <workspace-id> [--apply] [--json]");
    const result = await preserveWorkspaceLifecycle({
        rootDirectory: resolve(process.cwd()), id: positional[0], apply: argv.includes("--apply"),
    });
    if (argv.includes("--json"))
        console.log(JSON.stringify(result, null, 2));
    else
        console.log([
            `Workspace: ${result.workspaceId}`,
            `Lifecycle files: ${result.files.length}`,
            `Snapshot digest: ${result.digest}`,
            ...(result.applied ? [`Saved: ${result.path}${result.reused ? " (existing identical receipt)" : ""}`] : ["No snapshot was written."]),
            "Cleanup authorized: no",
        ].join("\n"));
    return 0;
}
async function runCleanup(argv) {
    if (argv.includes("--at-capacity")) {
        rejectUnknown(argv, ["--at-capacity", "--apply", "--target", "--local-reboot", "--json"]);
        const target = parseFlag(argv, "--target");
        if (!target || positionalArgs(argv, ["--target"]).length || new Set(argv).size !== argv.length) {
            throw new Error("Capacity cleanup requires one --target <local-branch> and no workspace id or duplicate options.");
        }
        const result = await reclaimWorkspaces({
            rootDirectory: resolve(process.cwd()), target,
            apply: argv.includes("--apply"), localReboot: argv.includes("--local-reboot"),
        });
        if (argv.includes("--json"))
            console.log(JSON.stringify(result, null, 2));
        else
            console.log([
                result.apply ? "Authorized capacity cleanup" : "Capacity preview (read-only)",
                ...result.steps.map(step => [step.id, step.taskId, step.status, step.reason].filter(Boolean).join(" ")),
                `Live worktrees: ${result.before} -> ${result.after ?? "unknown"} (goal ${result.goal})`,
                result.stopped,
            ].filter(Boolean).join("\n"));
        return result.stopped || (result.apply && (result.after === null || result.after >= result.operatingLimit)) ? 1 : 0;
    }
    rejectUnknown(argv, ["--apply", "--rollback", "--target", "--expect-proof", "--json"]);
    const positional = positionalArgs(argv, ["--target", "--expect-proof"]);
    const expectedProof = parseFlag(argv, "--expect-proof");
    if (expectedProof !== undefined && (!argv.includes("--apply") || !/^[a-f0-9]{64}$/.test(expectedProof))) {
        throw new Error("--expect-proof requires --apply and the preview's full proof digest.");
    }
    const target = parseFlag(argv, "--target");
    if (positional.length !== 1) {
        throw new Error("Usage: apk workspaces cleanup <workspace-id> [--apply [--rollback] [--expect-proof <digest>]] [--target <local-branch>] [--json]");
    }
    const result = await removeWorkspace({
        rootDirectory: resolve(process.cwd()),
        id: positional[0],
        apply: argv.includes("--apply"),
        rollback: argv.includes("--rollback"),
        expectedProof,
        target,
    });
    console.log(renderRemoveWorkspaceResult(result, argv.includes("--json")));
    return 0;
}
export async function runWorkspacesCommand(argv) {
    try {
        if (argv.length === 0 || hasHelpFlag(argv)) {
            console.log(WORKSPACES_HELP_TEXT);
            return argv.length === 0 && argv[0] !== "--help" && argv[0] !== "-h" ? 1 : 0;
        }
        const [subcommand, ...subArgs] = argv;
        if (subcommand === "plan")
            return await runPlan(subArgs);
        if (subcommand === "create")
            return await runCreate(subArgs);
        if (subcommand === "prepare")
            return await runPrepare(subArgs);
        if (subcommand === "list" || subcommand === "status")
            return await runListOrStatus(subArgs);
        if (subcommand === "inventory")
            return await runInventory(subArgs);
        if (subcommand === "adopt")
            return await runAdopt(subArgs);
        if (subcommand === "preserve")
            return await runPreserve(subArgs);
        if (subcommand === "cleanup")
            return await runCleanup(subArgs);
        console.error(`Unknown workspaces subcommand: ${subcommand}`);
        return 1;
    }
    catch (error) {
        console.error(error instanceof Error ? error.message : String(error));
        return 1;
    }
}
