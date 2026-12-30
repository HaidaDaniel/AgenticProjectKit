import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { CURRENT_CONFIG_SCHEMA_VERSION, DEFAULT_CONFIG, detectCompatibility, parseAgenticConfigJson, readAgenticConfigFile, serializeAgenticConfig, } from "../config/index.js";
import { resolveContainedRepositoryPath } from "../config/paths.js";
import { CONFIG_PATH } from "../config/file.js";
import { renderTaskContractInspection } from "../config/compatibility.js";
import { styleRulesFor, BRANCH_WORKFLOW_RULES, DEFAULT_AGENT_POLICY, renderAgentExportFiles, } from "../exporters/index.js";
import { GITIGNORE_PATH, ensureApkScratchDirectory, inspectApkScratchDirectory, planApkGitignore, } from "../init/index.js";
import { scanRepository } from "../scanners/index.js";
import { renderTaskMarkdown } from "../tasks/index.js";
import { inspectApkInstallation, renderInstallationFinding } from "../doctor/installation.js";
async function fileExists(path) {
    try {
        await readFile(path);
        return true;
    }
    catch (error) {
        if (error &&
            typeof error === "object" &&
            "code" in error &&
            error.code === "ENOENT") {
            return false;
        }
        throw error;
    }
}
function renderProjectMap(scan) {
    const renderList = (items) => (items.length > 0 ? items.map((item) => `- ${item}`) : ["- none"]);
    return [
        "# Project Map",
        "",
        `Repository: ${scan.rootName}`,
        "",
        "## Detected Stack",
        "",
        ...(scan.detectedStack.length > 0
            ? scan.detectedStack.map((item) => `- ${item}`)
            : ["- unknown"]),
        "",
        "## Application Runtime",
        "",
        ...renderList(scan.runtime.applicationRuntimes),
        "",
        "## Repository Tooling",
        "",
        ...renderList(scan.runtime.toolingStack),
        "",
        "## Ambiguous Runtime Evidence",
        "",
        ...renderList(scan.runtime.ambiguousRuntimes),
        "",
        "## Runtime Components",
        "",
        ...(scan.runtime.components.length > 0
            ? scan.runtime.components.map((component) => (`- ${component.path}: ${component.runtime} (${component.role}; evidence=${component.evidence.join(",") || "none"})`))
            : ["- none"]),
        "",
        "## Runtime Discovery Diagnostics",
        "",
        ...renderList(scan.runtime.diagnostics),
        "",
        "## Top-level Directories",
        "",
        ...(scan.topLevelDirectories.length > 0
            ? scan.topLevelDirectories.map((item) => `- ${item}`)
            : ["- none"]),
        "",
        "## Top-level Files",
        "",
        ...(scan.topLevelFiles.length > 0
            ? scan.topLevelFiles.map((item) => `- ${item}`)
            : ["- none"]),
        "",
    ].join("\n");
}
function renderAdoptionReport(scan, compatibility, existingTaskCount) {
    return [
        "# Adoption Report",
        "",
        "Agentic Project Kit was added in adopt mode.",
        "",
        "## Guardrails",
        "",
        "- Existing files were not overwritten.",
        "- Application source files were not rewritten.",
        "- Follow-up work should happen through task files.",
        "",
        "## Observed Repository",
        "",
        `- Name: ${scan.rootName}`,
        `- Stack: ${scan.detectedStack.length > 0 ? scan.detectedStack.join(", ") : "unknown"}`,
        `- Application runtime: ${scan.runtime.applicationRuntimes.length > 0 ? scan.runtime.applicationRuntimes.join(", ") : "unknown"}`,
        `- Repository tooling: ${scan.runtime.toolingStack.length > 0 ? scan.runtime.toolingStack.join(", ") : "none"}`,
        "",
        "## Pre-adoption Gaps",
        "",
        `- Missing kit docs: ${scan.kitDocs.missing.length}`,
        `- Missing agent exports: ${scan.agentExports.missing.length}`,
        `- Agentic config present: ${scan.hasAgenticConfig ? "yes" : "no"}`,
        `- Existing task files: ${existingTaskCount}`,
        "",
        "## Compatibility",
        "",
        `- Contract: ${compatibility.overall}`,
        `- Config schema: ${compatibility.config.state}${compatibility.config.schemaVersion ? ` v${compatibility.config.schemaVersion}` : ""}`,
        `- Task contract: ${compatibility.tasks.contract} (legacy=${compatibility.tasks.legacy}, gated=${compatibility.tasks.gated}, unknown=${compatibility.tasks.unknown})`,
        `- Config schema-marker migration required: ${compatibility.migrationRequired ? "yes" : "no"}`,
        `- Task-contract repair required: ${compatibility.taskRepairRequired ? "yes" : "no known incompatibilities (see coverage)"}`,
        ...renderTaskContractInspection(compatibility.tasks.inspection).slice(0, 2).map((line) => `- ${line}`),
        ...compatibility.diagnostics.map((diagnostic) => `- ${diagnostic}`),
        "",
        "## Missing Kit Docs",
        "",
        ...(scan.kitDocs.missing.length > 0
            ? scan.kitDocs.missing.map((item) => `- ${item}`)
            : ["- none"]),
        "",
        "## Missing Agent Exports",
        "",
        ...(scan.agentExports.missing.length > 0
            ? scan.agentExports.missing.map((item) => `- ${item}`)
            : ["- none"]),
        "",
    ].join("\n");
}
const ADOPTION_TASK_SLUG = "document-adopted-repository";
async function listMarkdownFiles(directory) {
    try {
        return (await readdir(directory, { withFileTypes: true }))
            .filter((entry) => entry.isFile() && entry.name.endsWith(".md"))
            .map((entry) => entry.name)
            .sort();
    }
    catch (error) {
        if (error
            && typeof error === "object"
            && "code" in error
            && error.code === "ENOENT") {
            return [];
        }
        throw error;
    }
}
function nextAdoptionTaskId(taskFiles) {
    const maxId = taskFiles.reduce((max, file) => {
        const match = /(?:^|\/)(\d+)(?:-|\.md$)/.exec(file);
        const value = match ? Number.parseInt(match[1], 10) : 0;
        return Number.isNaN(value) ? max : Math.max(max, value);
    }, 0);
    return String(maxId + 1).padStart(4, "0");
}
function resolveAdoptionTask(activeTaskFiles, allTaskFiles = activeTaskFiles) {
    for (const file of activeTaskFiles) {
        const match = new RegExp(`(?:^|/)(\\d+)-${ADOPTION_TASK_SLUG}\\.md$`).exec(file);
        if (match) {
            return { id: match[1], fileName: `${match[1]}-${ADOPTION_TASK_SLUG}.md` };
        }
    }
    const id = nextAdoptionTaskId(allTaskFiles);
    return { id, fileName: `${id}-${ADOPTION_TASK_SLUG}.md` };
}
function createDocumentationCleanupTask(id, taskDirectory, docsDirectory) {
    const doc = (name) => `${docsDirectory}/${name}`;
    return {
        id,
        title: "Document Adopted Repository",
        state: "todo",
        owner: "none",
        mode: "adopt",
        lane: "adoption",
        scope: ["docs", "adoption"],
        risk: "low",
        parallel: false,
        dependsOn: [],
        tags: ["adopt", "docs"],
        goal: "Review generated adoption docs and fill in project-specific details.",
        contextFiles: [
            "AGENTS.md",
            doc("project-map.md"),
            doc("adoption-report.md"),
            doc("project.md"),
            doc("scope.md"),
            doc("architecture.md"),
        ],
        allowedFiles: [
            doc("project.md"),
            doc("scope.md"),
            doc("architecture.md"),
            doc("progress.md"),
            `${taskDirectory}/${id}-document-adopted-repository.md`,
        ],
        forbiddenFiles: ["application source files"],
        steps: [
            "Read the generated project map.",
            "Replace placeholder documentation with observed project facts.",
            "Update progress after documentation cleanup.",
        ],
        acceptanceCriteria: [
            "Project docs describe the adopted repository.",
            "No application source files are changed.",
        ],
        verificationCommands: ["echo \"Documentation-only task\""],
        documentationUpdates: [`Update ${doc("progress.md")}.`],
        notes: ["Keep adoption conservative."],
    };
}
async function migrateConfigContent(rootDirectory) {
    const path = join(rootDirectory, CONFIG_PATH);
    const text = await readFile(path, "utf8");
    const parsed = JSON.parse(text);
    parseAgenticConfigJson(text);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        throw new Error(`${CONFIG_PATH} must contain a JSON object.`);
    }
    return `${JSON.stringify({
        ...parsed,
        schemaVersion: CURRENT_CONFIG_SCHEMA_VERSION,
    }, null, 2)}\n`;
}
async function buildAdoptionPlan(rootDirectory, includeMigration) {
    const scan = await scanRepository(rootDirectory);
    const compatibility = await detectCompatibility(rootDirectory);
    const installation = await inspectApkInstallation(rootDirectory);
    const skipped = [];
    const operations = [];
    if (includeMigration
        && (compatibility.config.state === "invalid" || compatibility.config.state === "unsupported")) {
        throw new Error(compatibility.diagnostics[0] ?? `Cannot migrate ${CONFIG_PATH}: unsupported compatibility state.`);
    }
    const config = compatibility.config.state === "invalid" || compatibility.config.state === "unsupported"
        ? DEFAULT_CONFIG
        : await readAgenticConfigFile(rootDirectory);
    const taskDirectory = config.taskDirectory;
    const docsDirectory = config.docsDirectory;
    await resolveContainedRepositoryPath(rootDirectory, taskDirectory, "directory");
    await resolveContainedRepositoryPath(rootDirectory, docsDirectory, "directory");
    const doc = (name) => `${docsDirectory}/${name}`;
    const activeTaskFiles = await listMarkdownFiles(join(rootDirectory, taskDirectory));
    const archivedTaskFiles = await listMarkdownFiles(join(rootDirectory, taskDirectory, "archive"));
    const allTaskFiles = [
        ...activeTaskFiles,
        ...archivedTaskFiles.map((file) => `${taskDirectory}/archive/${file}`),
    ];
    const adoptionTask = resolveAdoptionTask(activeTaskFiles, allTaskFiles);
    const exportFiles = await renderAgentExportFiles({
        ...DEFAULT_AGENT_POLICY,
        projectName: scan.rootName,
        defaultStyle: DEFAULT_CONFIG.agentStyle,
        styleRules: styleRulesFor(DEFAULT_CONFIG.agentStyle),
    });
    const files = [
        {
            path: ".agentic/config.json",
            content: serializeAgenticConfig({
                ...DEFAULT_CONFIG,
                schemaVersion: CURRENT_CONFIG_SCHEMA_VERSION,
                projectName: scan.rootName,
                defaultMode: "adopt",
            }),
        },
        {
            path: ".agentic/agents/.gitkeep",
            content: "",
        },
        {
            path: ".agentic/runs/.gitkeep",
            content: "",
        },
        {
            path: doc("project-map.md"),
            content: renderProjectMap(scan),
        },
        {
            path: doc("adoption-report.md"),
            content: renderAdoptionReport(scan, compatibility, activeTaskFiles.length),
        },
        {
            path: doc("project.md"),
            content: [
                "# Project",
                "",
                `Adopted repository: ${scan.rootName}.`,
                "",
                "Fill in users, goals, and durable project context here.",
                "",
            ].join("\n"),
        },
        {
            path: doc("scope.md"),
            content: [
                "# Scope",
                "",
                "## Current scope",
                "",
                "- Describe the useful current behavior of the adopted repository.",
                "",
                "## Non-goals",
                "",
                "- Keep explicit exclusions here.",
                "",
            ].join("\n"),
        },
        {
            path: doc("architecture.md"),
            content: [
                "# Architecture",
                "",
                "Document the main layers, data flow, and important constraints of the adopted repository.",
                "",
            ].join("\n"),
        },
        {
            path: doc("progress.md"),
            content: [
                "# Progress",
                "",
                "## Current status",
                "",
                "Agentic Project Kit adopted into this repository.",
                "",
                "## Next step",
                "",
                `Complete \`${taskDirectory}/${adoptionTask.fileName}\`.`,
                "",
            ].join("\n"),
        },
        {
            path: doc("task-system.md"),
            content: [
                "# Task System",
                "",
                "The task system is the unit of execution for Agentic Project Kit.",
                "",
                "Tasks use compact metadata so agents can coordinate without spending much context.",
                "",
                "## States",
                "",
                "- `todo` - ready to claim.",
                "- `doing` - claimed by one registered agent.",
                "- `review` - implementation done, waiting for review.",
                "- `done` - verified and complete.",
                "- `blocked` - waiting on a decision or dependency.",
                "- `canceled` - no longer planned.",
                "",
                "## Owner rules",
                "",
                "- `Owner` is a compact registered agent id.",
                "- `Owner: none` is allowed for `todo`, `blocked`, and `canceled`.",
                "- `doing` and `review` require a registered owner.",
                "- `claim`, `release`, `block`, `review`, `done`, and `cancel` require `--owner`.",
                `- Task state changes are protected by transient \`${taskDirectory}/.apk.lock\`.`,
                "",
                "## Agent registry",
                "",
                "Agents register before task work:",
                "",
                "```bash",
                "pnpm exec apk agent register --id codex-a --platform codex --model gpt-5.5",
                "```",
                "",
                "Registry path:",
                "",
                "```txt",
                ".agentic/agents/<agent-id>.json",
                "```",
                "",
                "Run log path:",
                "",
                "```txt",
                ".agentic/runs/YYYY-MM-DD_<developer-id>_<agent-id>.jsonl",
                "```",
                "",
                "Legacy `.agentic/agents.jsonl` and `.agentic/runs.jsonl` are migration inputs only.",
                "",
                "## Git workflow",
                "",
                ...BRANCH_WORKFLOW_RULES.map((rule) => "- " + rule),
                "",
                "Example opt-in field for `.agentic/config.json` with existing local refs. Commit through your approved workflow.",
                "",
                '`"branchPolicy": {"mode":"warn","stable":"main","integration":"stage"}`',
                "",
                "Use full history. Repeat explicit --intent or --target values when preparing. Without a policy, legacy preparation uses HEAD and apk/workspace/<workspace-id> unless overridden.",
                "",
                "## Task rules",
                "",
                "- Use one task file per unit of work.",
                "- Keep allowed files narrow.",
                "- Keep forbidden files explicit.",
                "- Include exact context files.",
                "- Include concrete verification commands.",
                "- Choose checks from this repository's tools and the task's changed behavior; APK does not impose its own quality pipeline.",
                "- Match CI to the project stage and explicit policy: discovery and MVP use relevant local checks; recommend hosted CI only when justified; preserve quality.required and approved CI contracts.",
                "- Keep durable future ideas in the backlog only when explicitly requested; backlog cards are not executable tasks and are never auto-promoted.",
                "- Use focused feedback during edits and a non-overlapping final verification set on the committed candidate; coverage already runs its measured tests.",
                "- Documentation-only tasks need applicable contract, link, or example checks rather than unrelated application suites.",
                "- Independent review inspects current trusted evidence and focused counterexamples; rerun broader checks when evidence is stale, failed, missing, or insufficient.",
                "- Do not mark a task done until verification passes.",
                "- Update `docs/progress.md` when task status changes.",
                "- Use `Lane`, `Scope`, `Tags`, and `Parallel` to split work across agents.",
                "",
            ].join("\n"),
        },
        {
            path: doc("context-system.md"),
            content: [
                "# Context System",
                "",
                "The context system tells an agent exactly which files to read before working on a task.",
                "",
                "## Context levels",
                "",
                "### Level 1",
                "",
                "Minimum context:",
                "",
                "- `AGENTS.md`",
                "- the current task file",
                "- `docs/project.md`",
                "- `docs/scope.md`",
                "- `docs/architecture.md`",
                "",
                "### Level 2",
                "",
                "Add the relevant design docs:",
                "",
                "- `docs/decisions.md`",
                "- engineering docs related to the task;",
                "- product docs related to the task;",
                "- delivery docs related to the task.",
                "",
                "### Level 3",
                "",
                "Add source files and supporting repository files:",
                "",
                "- likely affected modules;",
                "- tests;",
                "- configuration;",
                "- migrations;",
                "- generated files if relevant.",
                "",
                "## Exclusions",
                "",
                "The following operational files are not prompt context by default:",
                "",
                `- \`${taskDirectory}/.apk.lock\`;`,
                "- `.agentic/agents.jsonl`;",
                "- `.agentic/runs.jsonl`;",
                "- `.agentic/agents/**`;",
                "- `.agentic/runs/**`.",
                "",
                "## Selection rules",
                "",
                "- Prefer the smallest context set that still makes the task safe.",
                "- Do not dump the entire repository into the prompt unless the task truly needs it.",
                "- For local models, be stricter about exact file lists and allowed edits.",
                "",
            ].join("\n"),
        },
        {
            path: doc("decisions.md"),
            content: [
                "# Decisions",
                "",
                "Record architecture and dependency decisions here.",
                "",
                "## Format",
                "",
                "Each decision:",
                "",
                "- **Date**: YYYY-MM-DD",
                "- **Status**: proposed | accepted | deprecated | superseded",
                "- **Title**: brief description",
                "- **Context**: what problem are we solving?",
                "- **Decision**: what we decided to do",
                "- **Consequences**: what happens as a result?",
                "",
                "## Decisions",
                "",
                "- none yet",
                "",
            ].join("\n"),
        },
        {
            path: `${taskDirectory}/${adoptionTask.fileName}`,
            content: renderTaskMarkdown(createDocumentationCleanupTask(adoptionTask.id, taskDirectory, docsDirectory)),
        },
        ...exportFiles.map((file) => ({
            path: file.outputPath,
            content: file.content,
        })),
    ];
    let migrationOperation;
    if (includeMigration && compatibility.config.state === "legacy") {
        migrationOperation = {
            action: "update",
            path: CONFIG_PATH,
            reason: `mark legacy config as gated schema v${CURRENT_CONFIG_SCHEMA_VERSION}; preserve all existing keys`,
            content: await migrateConfigContent(rootDirectory),
        };
    }
    for (const file of files) {
        if (await fileExists(join(rootDirectory, file.path))) {
            skipped.push(file.path);
        }
        else {
            operations.push({
                action: "create",
                path: file.path,
                reason: "missing adoption file",
                content: file.content,
            });
        }
    }
    if (migrationOperation)
        operations.push(migrationOperation);
    const gitignorePlan = await planApkGitignore(rootDirectory);
    if (gitignorePlan.content !== undefined) {
        operations.push({
            action: gitignorePlan.result.action === "created" ? "create" : "update",
            path: GITIGNORE_PATH,
            reason: "canonical APK operational/generated ignore rules",
            content: gitignorePlan.content,
        });
    }
    const scratchDirectory = await inspectApkScratchDirectory(rootDirectory);
    if (scratchDirectory.state === "missing") {
        operations.push({
            action: "create",
            kind: "directory",
            path: scratchDirectory.path,
            reason: "canonical agent scratch directory",
            content: "",
        });
    }
    return {
        plan: {
            installation,
            scan,
            compatibility,
            changes: operations.map(({ action, kind, path, reason }) => ({
                action,
                ...(kind ? { kind } : {}),
                path,
                reason,
            })),
            skipped,
            gitignore: gitignorePlan.result,
            diagnostics: [
                ...compatibility.diagnostics,
                ...gitignorePlan.result.diagnostics,
                ...scratchDirectory.diagnostics,
                ...installation.findings.map(renderInstallationFinding),
            ],
        },
        operations,
    };
}
export async function planAdoption(rootDirectory, options = {}) {
    return (await buildAdoptionPlan(rootDirectory, options.includeMigration ?? true)).plan;
}
export async function adoptRepository(rootDirectory, options = {}) {
    const built = await buildAdoptionPlan(rootDirectory, options.applyMigration ?? false);
    if (built.plan.compatibility.config.state === "invalid" || built.plan.compatibility.config.state === "unsupported") {
        throw new Error(`${built.plan.compatibility.diagnostics[0] ?? "Invalid .agentic/config.json."} Refusing to adopt because the configured task directory is not trustworthy.`);
    }
    const created = [];
    const updated = [];
    const skipped = [...built.plan.skipped];
    for (const operation of built.operations) {
        if (operation.kind === "directory") {
            await resolveContainedRepositoryPath(rootDirectory, operation.path, "directory");
            await ensureApkScratchDirectory(rootDirectory);
            continue;
        }
        await resolveContainedRepositoryPath(rootDirectory, operation.path, "file");
        const path = join(rootDirectory, operation.path);
        await mkdir(dirname(path), { recursive: true });
        if (operation.action === "create" && await fileExists(path)) {
            skipped.push(operation.path);
            continue;
        }
        await writeFile(path, operation.content, "utf8");
        if (operation.action === "create")
            created.push(operation.path);
        else
            updated.push(operation.path);
    }
    const gitignore = built.plan.gitignore;
    const diagnostics = built.plan.diagnostics.filter((message) => !gitignore.diagnostics.includes(message));
    if (created.includes(GITIGNORE_PATH) || updated.includes(GITIGNORE_PATH)) {
        gitignore.diagnostics = (await planApkGitignore(rootDirectory)).result.diagnostics;
    }
    return {
        installation: built.plan.installation,
        scan: built.plan.scan,
        created,
        skipped,
        updated,
        compatibility: built.plan.compatibility,
        gitignore,
        diagnostics: [...diagnostics, ...gitignore.diagnostics],
    };
}
