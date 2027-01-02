import { reviewContinuation } from "../../core/tasks/review-continuation.js";
import { readFile } from "node:fs/promises";
import { join, relative, resolve } from "node:path";
import { readTaskTimeline, renderTaskTimeline } from "../../core/tasks/timeline.js";
import { readAgenticConfigFile } from "../../core/config/index.js";
import { resolveContainedAgenticPath, resolveContainedRepositoryPath } from "../../core/config/paths.js";
import { getTaskTemplate, resolveTaskTemplateType, TASK_TEMPLATE_TYPES, } from "../../core/templates/task-templates.js";
import { TASK_HUMAN_DECISIONS, MAX_HUMAN_REVIEW_GRANT_PASSES, recordTaskHumanDecision, renderTaskHumanDecisionResult, cancelTask, previewTaskContractAmendment, startTaskEpoch, recordTaskOutcome, } from "../../core/tasks/index.js";
import { archiveAllTasks, archiveTask, previewArchiveTask, previewArchiveTasks, buildTaskProvenance, buildTaskDeps, createTask, evaluateTaskCompletionGate, findTaskFile, listArchivedTaskFiles, listTaskFiles, loadTaskFile, readTaskEvidence, renderTaskPolicy, renderTaskDeps, renderTaskEvidence, evaluateTaskDependencyAdmission, renderTaskCompletionGate, projectTaskGateJson, renderTaskProvenance, renderTaskVerifyResult, renderRecordManualVerificationResult, recordManualVerification, renderDogfoodResult, renderDogfoodSession, recordDogfoodResult, resolveTaskPolicy, startDogfoodSession, TASK_MODES, TASK_OUTCOMES, TASK_RISKS, TASK_VERIFICATION_PROFILES, PACKAGED_DIST_CHECK_ID, mayIncludePackagedSource, repositoryPackagedDistContract, normalizeVerificationCommands, taskPathPatternMayMatchDistOutput, planTaskVerification, verifyTask, } from "../../core/tasks/index.js";
import { TASK_EVIDENCE_LOCK_PATH } from "../../core/tasks/evidence.js";
import { applyHistoricalReconciliation, previewHistoricalReconciliation, renderTaskReconciliation, } from "../../core/tasks/reconciliation.js";
import { classifyDuplicateTaskCompletions, inspectTaskClaim, recoverTaskClaim, renderDuplicateCompletionClassification, renderTaskClaimInspection, renderTaskClaimRecovery, } from "../../core/tasks/claim-recovery.js";
import { inspectLocalMutationLock, recoverLocalLock, renderLocalLockInspection, } from "../../core/tasks/lock.js";
import { resolveWorkerRoleFromGate } from "../../core/work/index.js";
const TASK_CONTINUATION_USAGE = "  apk task continuation <task-id> [--authorize --actor <human-owner> --owner <recorder> --approval-ref <ref> --reason <reason> --expect <digest> --exclusive-build <id>]";
const TASK_HELP_TEXT = [
    "Agentic Project Kit",
    "",
    "Usage:",
    "  apk task archive [<task-id>] [--all] [--preview|--apply]",
    "  apk task deps <task-id>",
    "  apk task evidence <task-id>",
    "  apk task lock status [--kind <task|evidence>] [--json]",
    "  apk task lock recover --kind <task|evidence> [--force]",
    "  apk task policy <task-id>",
    "  apk task gate <task-id> [--json]",
    TASK_CONTINUATION_USAGE,
    "  apk task amendment preview <task-id> --actor <human-id> --reason <text> [--prior-snapshot <path>]",
    "  apk task epoch <task-id> --owner <agent-id> --reason <text> [--prior-snapshot <path> --actor <human-id> --approval-digest <sha256>]",
    "  apk task decision <task-id> --actor <human-id> --result <decision> --reason <text> [--passes <1-2>] [--commits <sha,sha,...>] [--owner <agent-id>]",
    "  apk task reconcile <task-id> --base <ref> --head <ref> --actor <human-id> --reason <text> [--operator-confirm] [--apply] [--json]",
    "  apk task recover <task-id> [--from-owner <agent-id>] [--to-owner <agent-id>] [--keep-run-id <run-id>] [--actor <human-id>] [--reason <text>] [--apply] [--json]",
    "  apk task provenance <task-id> [--json]",
    "  apk task timeline <task-id> [--json]",
    "  apk task dogfood start <task-id> --owner <agent-id> --tool <tool> --scenario <text>",
    "  apk task dogfood result <task-id> --owner <agent-id> --session <session-id> --outcome <pass|fail>",
    "  apk task verify <task-id> --expect-plan <plan-id> --owner <agent-id> [--resume] [--profile <profile|all>]",
    "  apk task verify <task-id> --plan --owner <agent-id> [--resume] [--profile <profile|all>] [--output-log <path>] [--json]",
    "  apk task verify <task-id> [--check-files-only] [--profile <profile|all>] [--owner <agent-id>]",
    "  apk task verify <task-id> --record --owner <agent-id> --check <check-id> --result <pass|fail> --evidence <reference> [--summary <text>]",
    "  apk task receipt <task-id> [--candidate <full-sha>]",
    "  apk task receipt check <file> --rev <revision> --identity <identity> [--branch <local-ref>] [--json]",
    "  apk task create --title <title> --scope <csv> --allowed <csv> [--type <name>|--template <name>] [--mode <mode>] [--lane <lane>] [--risk <risk>] [--context <csv>] [--verification <csv>] [--verification-json <json>] [--lists-json <json>] [--goal <text>]",
    "",
    "Subcommands:",
    "  archive Archive a done or canceled task, or preview/archive all terminal tasks.",
    "  deps    Inspect task prerequisites, dependents, and graph problems.",
    "  evidence List append-only evidence records for a task.",
    "  lock    Inspect or explicitly recover local mutation locks.",
    "  policy  Resolve deterministic risk and tag requirements.",
    "  gate    Preview completion blockers for the current candidate.",
    "  continuation Inspect or authorize a single repair and review after ten objections.",
    "  epoch   Start an append-only verification epoch with carried-forward scope.",
    "  decision Record an operator-asserted human decision for review-budget exhaustion.",
    "  reconcile Record a validated historical implementation range for already-integrated work.",
    "  recover Inspect or explicitly recover a stale claim, or classify duplicate completion records (--keep-run-id), with an operator audit record.",
    "  timeline   Show recorded phases and local verification time.",
    "  provenance Show bounded task/run/evidence provenance.",
    "  dogfood Start a bounded agent usability session or record its result.",
    "  verify  Check files, resolve profiles, and record per-check evidence.",
    "  create  Generate a new task file with validated metadata.",
].join("\n");
const TASK_LOCK_HELP_TEXT = [
    "Agentic Project Kit",
    "",
    "Usage:",
    "  apk task lock status [--kind <task|evidence>] [--json]",
    "  apk task lock recover --kind <task|evidence> [--force]",
    "",
    "Dead local owners recover automatically on the next mutation.",
    "Use --force for malformed or uncertain ownership only after verifying no owner is running.",
    "A live local owner is never recovered, even with --force.",
].join("\n");
const TASK_DEPS_HELP_TEXT = [
    "Agentic Project Kit",
    "",
    "Usage:",
    "  apk task deps <task-id>",
    "",
    "Print task prerequisites, dependents, missing deps, and cycle issues.",
].join("\n");
const TASK_EVIDENCE_HELP_TEXT = [
    "Agentic Project Kit",
    "",
    "Usage:",
    "  apk task evidence <task-id>",
    "",
    "List append-only task evidence records from .agentic/evidence.jsonl.",
].join("\n");
const TASK_POLICY_HELP_TEXT = [
    "Agentic Project Kit",
    "",
    "Usage:",
    "  apk task policy <task-id>",
    "",
    "Resolve deterministic requirements from task risk and tags.",
    "Reports blockers and diagnostics without changing task state.",
].join("\n");
const TASK_GATE_HELP_TEXT = [
    "Agentic Project Kit",
    "",
    "Usage:",
    "  apk task gate <task-id> [--json]",
    "",
    "Preview verification, scope, dependency, policy, evidence, and review gates.",
    "The command is read-only and reports blockers for the current candidate.",
    "--json emits the versioned apk-task-gate-v1 projection with candidate identity, verification, review verdict, evidence IDs, blockers, and next role.",
    "A null next role never means the task is done; only the owner completion gate can mark it done.",
].join("\n");
const TASK_EPOCH_HELP_TEXT = [
    "Agentic Project Kit",
    "",
    "Usage:",
    "  apk task epoch <task-id> --owner <agent-id> --reason <text> [--prior-snapshot <path> --actor <human-id> --approval-digest <sha256>]",
    "",
    "Start a fresh verification baseline without deleting the predecessor history.",
    "The full discoverable predecessor delta is carried forward conservatively; scope violations remain visible.",
    "A material task-contract change requires a prior `task amendment preview` and an exact operator-approved digest; the original claim baseline remains append-only history.",
].join("\n");
const TASK_AMENDMENT_HELP_TEXT = [
    "Agentic Project Kit",
    "",
    "Usage:",
    "  apk task amendment preview <task-id> --actor <human-id> --reason <text> [--prior-snapshot <path>]",
    "",
    "Print the complete normalized before/after contract and exact approval digest without writing evidence. The digest binds the actor and reason as well as the contract change.",
    "For legacy claims without stored snapshots, provide --prior-snapshot only when APK cannot recover the claim contract from its Git anchor; any supplied snapshot must match the recorded contract hash.",
].join("\n");
const TASK_PROVENANCE_HELP_TEXT = [
    "Agentic Project Kit",
    "",
    "Usage:",
    "  apk task provenance <task-id> [--json]",
    "",
    "Show baseline, commits/diff, run identities, evidence freshness, superseded links, and completion evidence.",
    "Output is bounded and excludes raw logs.",
].join("\n");
const TASK_DOGFOOD_HELP_TEXT = [
    "Agentic Project Kit",
    "",
    "Usage:",
    "  apk task dogfood start <task-id> --owner <agent-id> --tool <tool> --scenario <text> [--session <id>] [--started-at <ISO timestamp>]",
    "  apk task dogfood result <task-id> --owner <agent-id> --session <session-id> --outcome <pass|fail> [--ended-at <ISO timestamp>] [--failures <csv>] [--retries <n>] [--observations <csv>] [--issues <csv>] [--metrics-json <json>]",
    "",
    "Start writes a reproducible prompt and session metadata without launching a model.",
    "Result writes distinct bounded dogfood evidence; failed sessions remain fail.",
].join("\n");
const TASK_CREATE_HELP_TEXT = [
    "Agentic Project Kit",
    "",
    "Usage:",
    "  apk task create --title <title> --scope <csv> --allowed <csv> [--type <name>|--template <name>] [--mode <mode>] [--lane <lane>] [--risk <risk>] [--context <csv>] [--verification <csv>] [--verification-json <json>] [--lists-json <json>] [--goal <text>]",
    "",
    "Required flags:",
    "  --title <title>         Task title.",
    "  --scope <csv>           Comma-separated scope areas (e.g. cli,tasks,docs).",
    "  --allowed <csv>         Comma-separated allowed file paths.",
    "",
    "Optional flags:",
    "  --type <name>           Typed contract: feature, bugfix, refactor, migration, async-worker, provider-integration, deployment, benchmark, security, release (or existing docs, audit, test).",
    "  --template <name>       Alias for --type; existing generic templates remain supported.",
    "  --mode <mode>           Task mode: discovery, mvp, product, production, maintenance, audit, adopt.",
    "  --lane <lane>           Work lane (e.g. implementation, planning, adoption).",
    "  --risk <risk>           Risk level: low, medium, high, critical.",
    "  --context <csv>         Comma-separated context file paths.",
    "  --verification <csv>    Comma-separated legacy verification commands; normalized to required local deterministic checks.",
    "  --verification-json <json>  Structured checks; use apkOperation lint|doctor|sync-check|status for local read-only APK checks, or command for host tools; use short evidenceRef (legacy evidence alias) for locators and summary for bounded narrative.",
    "  --goal <text>           Task goal text (default: title).",
    "  --depends <csv>         Comma-separated dependency task ids; use <id>:<qualified|rejected|inconclusive> for a conditional outcome requirement.",
    "  --tags <csv>            Comma-separated tags.",
    "  --parallel              Mark task as parallel (default: false).",
    "  --forbidden <csv>       Comma-separated forbidden file paths.",
    "  --steps <csv>           Comma-separated numbered steps.",
    "  --acceptance <csv>      Comma-separated acceptance criteria.",
    "  --assumptions <csv>     Correctness assumptions to challenge.",
    "  --invariants <csv>      Invariants that must remain true.",
    "  --required-evidence <csv>  Evidence references required by the task.",
    "  --review-questions <csv>  Questions for an independent reviewer.",
    "  --counterexample-searches <csv>  Counterexamples the reviewer should seek.",
    "  --outcome <qualified|rejected|inconclusive>  Declare the explicit outcome required from this investigation.",
    "  --docs <csv>            Comma-separated documentation updates.",
    "  --notes <csv>           Comma-separated notes.",
    "  Supply each option once. Choose --verification or --verification-json.",
    "  --lists-json <json>     JSON object of string arrays for scope/context/allowed/forbidden/steps/acceptance/docs/notes/tags/depends; do not combine with the same CSV flag.",
    "",
    "Example:",
    '  apk task create --title "Check docs" --type docs --lists-json \'{"scope":["docs"],"allowed":["README.md"],"steps":["Read, then edit","Check links"]}\' --verification-json \'[{"id":"check","type":"automated","required":true,"environment":"local","profile":"deterministic","command":"git diff --check"}]\'',
    '  apk task create --title "Add Feature" --mode mvp --lane implementation --scope api,docs --risk low --context "AGENTS.md,docs/task-system.md" --allowed "src/api/index.ts" --verification "pnpm test"',
].join("\n");
const TASK_VERIFY_HELP_TEXT = [
    "Agentic Project Kit",
    "",
    "Usage:",
    "  apk task verify <task-id> --expect-plan <plan-id> --owner <agent-id> [--resume] [--profile <profile|all>]",
    "  apk task verify <task-id> --plan --owner <agent-id> [--resume] [--profile <profile|all>] [--output-log <path>] [--json]",
    "  apk task verify <task-id> [--check-files-only] [--profile <profile|all>] [--owner <agent-id>] [--resume] [--command-timeout-ms <ms>] [--max-output-bytes <bytes>] [--output-log <path>]",
    "  apk task verify <task-id> --record --owner <agent-id> --check <check-id> --result <pass|fail> --evidence <reference> [--summary <text>]",
    "  apk task receipt <task-id> [--candidate <full-sha>]",
    "  apk task receipt check <file> --rev <revision> --identity <identity> [--branch <local-ref>] [--json]",
    "",
    "Checks changed files against task allowed/forbidden files.",
    "Runs selected eligible automated checks and records per-check evidence.",
    "The default per-command timeout is 10 minutes (600000 ms); override it with --command-timeout-ms or taskVerification.commandTimeoutMs, bounded from 1000 ms to 24 hours.",
    "Plan with the same --output-log path used at execution. Git must ignore this untracked file. Preview apk adopt to inspect missing rules.",
    "Command output is drained and bounded at 2 MiB by default; a verbose command is never failed solely for output volume. Use --max-output-bytes (1024 to 64 MiB) or --output-log <repository .agentic/verify/... path> for explicit bounded capture.",
    "Timeout, output overflow, external signal, cancellation, spawn failure, and observed exit are reported distinctly with duration and configured limits.",
    "Manual/live and unselected checks remain visible as unavailable or not-run.",
    "Use --expect-plan with the same owner, profile and resume choice to reject changes before verification.",
    "After confirming a local Linux reboot, use --check-files-only --owner <agent-id> --recover-reboot <run-id> to settle one interrupted run. Then verify normally.",
    "Use --plan with the active owner to inspect scope and check selection without starting or settling a run. Add --resume for reuse decisions.",
    "Use --resume to reuse existing gate-eligible PASS evidence for the unchanged current candidate instead of rerunning expensive checks; stale, changed, unknown, or failed checks still run.",
    "Every verification run is journaled in .agentic/verification-runs.jsonl: a started record (runId, task, owner, PID plus process-start identity, checkout identity) is appended before checks execute and a terminal pass/fail record after. A run killed abnormally leaves its started record unsettled, and per-check evidence appended before the terminal record can remain on disk after such a crash. That evidence is gate-eligible only while bound to the current candidate and is honored by gate and --resume; the next verify of the same task names any such evidence in its settlement diagnostics, classifies provably dead runs as interrupted, and reruns safely. Runs whose recorded process is still alive or whose liveness cannot be proven are left unsettled.",
    "On Linux, each shell check has a journaled process-group guardian. Losing the APK control pipe stops guard-owned processes; rerun verify for interrupted-run settlement. An unresolved group is reported and never signalled from a saved PID.",
    "Use --record for an externally observed manual/live result or a check explicitly declared evidenceType=benchmark; records bind to the current candidate.",
    "For a check with artifact, --record stores the declared artifact reference separately from the required --evidence observer reference; references are short single-line locators (at most 240 characters), while --summary carries bounded narrative.",
    "APK records artifact references but does not verify external artifact existence or integrity.",
].join("\n");
const TASK_ARCHIVE_HELP_TEXT = [
    "Agentic Project Kit",
    "",
    "Usage:",
    "  apk task archive [<task-id>] [--all] [--preview|--apply]",
    "  apk task archive <task-id>",
    "  apk task archive --all",
    "",
    "Archive a done or canceled task by moving it to .tasks/archive/.",
    "Use --preview to inspect moves, dependents, and literal path references without mutation.",
    "Use --all to archive all eligible terminal tasks; unsafe tasks are skipped with reasons.",
    "--apply is an explicit spelling of the default mutation mode.",
    "",
    "Only tasks in state 'done' or 'canceled' can be archived.",
].join("\n");
function archiveProgress(scan) {
    console.error(`Archive scan: ${scan.files} files, ${scan.bytes} bytes, ${scan.reused} repeated inputs.`);
}
function renderArchivePlan(plan, prefix) {
    console.log(`${prefix}: ${plan.taskId} [${plan.state}] ${plan.sourcePath} -> ${plan.archivePath}`);
    console.log(`  Dependents: ${plan.dependents.length === 0 ? "none" : plan.dependents.map((dependent) => `${dependent.id} [${dependent.state}]${dependent.archived ? " (archived)" : ""}`).join(", ")}`);
    console.log(`  Literal references: ${!plan.scan.complete ? "incomplete" : plan.references.length === 0 ? "none" : plan.references.map((reference) => `${reference.path}:${reference.line} (${reference.kind})`).join(", ")}`);
    if (plan.blockers.length === 0) {
        console.log("  Decision: archive");
    }
    else {
        for (const blocker of plan.blockers)
            console.log(`  Skip reason: ${blocker}`);
    }
}
function hasHelpFlag(argv) {
    return argv.includes("--help") || argv.includes("-h");
}
function rejectUnknownOptions(argv) {
    for (const arg of argv) {
        if (arg.startsWith("-") && arg !== "--help" && arg !== "-h") {
            throw new Error(`Unknown option: ${arg}`);
        }
    }
}
function parseFlag(argv, flag) {
    const index = argv.indexOf(flag);
    if (index === -1) {
        return undefined;
    }
    if (index === argv.length - 1 || argv[index + 1].startsWith("-")) {
        throw new Error(`${flag} requires a value.`);
    }
    return argv[index + 1];
}
function parseBoundedIntegerFlag(argv, flag, min, max, unit) {
    const value = parseFlag(argv, flag);
    if (value === undefined)
        return undefined;
    if (!/^[0-9]+$/.test(value)) {
        throw new Error(`${flag} must be an integer number of ${unit}.`);
    }
    const parsed = Number(value);
    if (!Number.isSafeInteger(parsed) || parsed < min || parsed > max) {
        throw new Error(`${flag} must be an integer between ${min} and ${max} ${unit}.`);
    }
    return parsed;
}
function parseCsvFlag(value) {
    if (!value)
        return [];
    return value.split(",").map((s) => s.trim()).filter((s) => s.length > 0);
}
const LIST_JSON_KEYS = [
    "scope", "context", "allowed", "forbidden", "steps", "acceptance", "docs", "notes", "tags", "depends",
];
function parseListsJson(value) {
    if (value === undefined)
        return {};
    let parsed;
    try {
        parsed = JSON.parse(value);
    }
    catch (error) {
        throw new Error(`--lists-json must be valid JSON: ${error instanceof Error ? error.message : String(error)}`);
    }
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        throw new Error("--lists-json must contain a JSON object.");
    }
    const result = {};
    for (const [key, raw] of Object.entries(parsed)) {
        if (!LIST_JSON_KEYS.includes(key))
            throw new Error(`--lists-json contains unknown field: ${key}`);
        if (!Array.isArray(raw) || raw.some((item) => typeof item !== "string")) {
            throw new Error(`--lists-json.${key} must be an array of strings.`);
        }
        result[key] = raw;
    }
    return result;
}
function hasFlag(argv, flag) {
    return argv.includes(flag);
}
function parseTemplate(name, flag = "--template") {
    if (name === undefined)
        return undefined;
    try {
        const type = resolveTaskTemplateType(name);
        return { type, defaults: getTaskTemplate(type) };
    }
    catch {
        throw new Error(`${flag} must be one of: ${TASK_TEMPLATE_TYPES.join(", ")}.`);
    }
}
async function runCreateSubcommand(argv) {
    if (hasHelpFlag(argv)) {
        console.log(TASK_CREATE_HELP_TEXT);
        return 0;
    }
    const knownFlags = new Set([
        "--title", "--mode", "--lane", "--scope", "--risk", "--parallel",
        "--goal", "--template", "--type",
        "--depends", "--tags", "--context", "--allowed", "--forbidden",
        "--steps", "--acceptance", "--verification", "--verification-json", "--docs", "--notes",
        "--assumptions", "--invariants", "--required-evidence", "--review-questions", "--counterexample-searches", "--outcome", "--lists-json",
    ]);
    const options = new Map();
    for (let i = 0; i < argv.length; i++) {
        const flag = argv[i];
        if (!knownFlags.has(flag)) {
            if (flag.startsWith("-"))
                throw new Error(`Unknown option: ${flag}`);
            throw new Error("Unexpected positional argument. Supply one value per option and quote values containing spaces.");
        }
        if (options.has(flag)) {
            throw new Error(`Repeated option ${flag}. Supply it once. Combine list items in one CSV value or JSON array.`);
        }
        if (flag === "--parallel") {
            options.set(flag, "true");
            continue;
        }
        const value = argv[++i];
        if (value === undefined || value.startsWith("-"))
            throw new Error(`${flag} requires a value.`);
        options.set(flag, value);
    }
    if (options.has("--verification") && options.has("--verification-json")) {
        throw new Error("Use either --verification or --verification-json, not both.");
    }
    const lists = parseListsJson(options.get("--lists-json"));
    const list = (key) => {
        const flag = `--${key}`;
        if (options.has(flag) && lists[key] !== undefined) {
            throw new Error(`Use either ${flag} or --lists-json.${key}, not both.`);
        }
        return lists[key] ?? parseCsvFlag(options.get(flag));
    };
    const title = options.get("--title");
    if (!title) {
        throw new Error("--title is required.");
    }
    const templateFlag = options.get("--template");
    const typeFlag = options.get("--type");
    const templateFromFlag = parseTemplate(templateFlag);
    const typeFromFlag = parseTemplate(typeFlag, "--type");
    if (templateFromFlag && typeFromFlag && templateFromFlag.type !== typeFromFlag.type) {
        throw new Error("--type and --template must name the same task template.");
    }
    const template = typeFromFlag ?? templateFromFlag;
    const modeRaw = options.get("--mode");
    const mode = modeRaw ?? template?.defaults.mode;
    if (!mode || !TASK_MODES.includes(mode)) {
        throw new Error(`--mode must be one of: ${TASK_MODES.join(", ")}.`);
    }
    const lane = options.get("--lane") ?? template?.defaults.lane;
    if (!lane) {
        throw new Error("--lane is required.");
    }
    const riskRaw = options.get("--risk");
    const risk = riskRaw ?? template?.defaults.risk;
    if (!risk || !TASK_RISKS.includes(risk)) {
        throw new Error(`--risk must be one of: ${TASK_RISKS.join(", ")}.`);
    }
    const verificationCommands = parseCsvFlag(options.get("--verification"));
    const correctnessAssumptions = parseCsvFlag(options.get("--assumptions"));
    const invariants = parseCsvFlag(options.get("--invariants"));
    const requiredEvidence = parseCsvFlag(options.get("--required-evidence"));
    const reviewQuestions = parseCsvFlag(options.get("--review-questions"));
    const counterexampleSearches = parseCsvFlag(options.get("--counterexample-searches"));
    const outcomeRaw = options.get("--outcome");
    if (outcomeRaw !== undefined && !TASK_OUTCOMES.includes(outcomeRaw)) {
        throw new Error(`--outcome must be one of: ${TASK_OUTCOMES.join(", ")}.`);
    }
    const resolvedCorrectnessAssumptions = correctnessAssumptions.length > 0
        ? correctnessAssumptions : template?.defaults.correctnessAssumptions ?? [];
    const resolvedInvariants = invariants.length > 0 ? invariants : template?.defaults.invariants ?? [];
    const resolvedRequiredEvidence = requiredEvidence.length > 0
        ? requiredEvidence : template?.defaults.requiredEvidence ?? [];
    const resolvedReviewQuestions = reviewQuestions.length > 0
        ? reviewQuestions : template?.defaults.reviewQuestions ?? [];
    const resolvedCounterexampleSearches = counterexampleSearches.length > 0
        ? counterexampleSearches : template?.defaults.counterexampleSearches ?? [];
    const resolvedScope = list("scope");
    const resolvedAllowedBase = list("allowed");
    const resolvedForbiddenFiles = list("forbidden");
    const resolvedSteps = list("steps");
    const resolvedAcceptance = list("acceptance");
    const resolvedDocs = list("docs");
    const resolvedNotes = list("notes");
    const resolvedTags = list("tags");
    const resolvedDepends = list("depends");
    const resolvedListsContext = list("context");
    const resolvedContextFiles = resolvedListsContext.length > 0 ? resolvedListsContext : template?.defaults.contextFiles ?? [];
    const verificationJson = options.get("--verification-json");
    let structuredVerification;
    if (verificationJson !== undefined) {
        let parsed;
        try {
            parsed = JSON.parse(verificationJson);
        }
        catch (error) {
            throw new Error(`--verification-json must be valid JSON: ${error instanceof Error ? error.message : String(error)}`);
        }
        if (!Array.isArray(parsed)) {
            throw new Error("--verification-json must contain a JSON array of verification checks.");
        }
        structuredVerification = parsed;
    }
    const resolvedVerification = structuredVerification
        ?? (verificationCommands.length > 0
            ? normalizeVerificationCommands(verificationCommands)
            : template?.defaults.verification ?? []);
    const resolvedAllowedFiles = [...resolvedAllowedBase];
    const finalVerification = [...resolvedVerification];
    const rootDirectory = resolve(process.cwd());
    const packagedDistContract = await repositoryPackagedDistContract(rootDirectory);
    if (packagedDistContract.shipsCommittedDist
        && resolvedAllowedBase.some(mayIncludePackagedSource)) {
        if (!packagedDistContract.checkCommand) {
            throw new Error("This package ships dist but has no declared supported package manager; set packageManager or keep exactly one supported lockfile before creating a packaged-source task.");
        }
        if (resolvedForbiddenFiles.some(taskPathPatternMayMatchDistOutput)) {
            throw new Error("Tasks that allow packaged source/assets cannot forbid dist output; remove the matching --forbidden path.");
        }
        if (!resolvedAllowedFiles.includes("dist/**"))
            resolvedAllowedFiles.push("dist/**");
        const existingBuildCheck = finalVerification.find((check) => check.id === PACKAGED_DIST_CHECK_ID);
        if (existingBuildCheck && (!existingBuildCheck.required
            || existingBuildCheck.type !== "automated"
            || existingBuildCheck.environment !== "local"
            || existingBuildCheck.profile !== "deterministic"
            || existingBuildCheck.command !== packagedDistContract.checkCommand)) {
            throw new Error(`Verification check ${PACKAGED_DIST_CHECK_ID} is reserved for the required packaged-source build/current-dist command.`);
        }
        if (!existingBuildCheck) {
            finalVerification.push({
                id: PACKAGED_DIST_CHECK_ID,
                type: "automated",
                required: true,
                environment: "local",
                profile: "deterministic",
                command: packagedDistContract.checkCommand,
            });
        }
    }
    if (resolvedContextFiles.length === 0) {
        throw new Error("--context must include at least one file.");
    }
    if (resolvedScope.length === 0) {
        throw new Error("--scope must include at least one scope area.");
    }
    if (resolvedAllowedFiles.length === 0) {
        throw new Error("--allowed must include at least one file.");
    }
    if (finalVerification.length === 0) {
        throw new Error("--verification or --verification-json must include at least one check.");
    }
    const input = {
        title,
        mode: mode,
        lane,
        type: template?.type,
        scope: resolvedScope,
        risk: risk,
        parallel: options.has("--parallel"),
        dependsOn: resolvedDepends,
        tags: resolvedTags.length > 0 ? resolvedTags : template?.defaults.tags ?? [],
        goal: options.get("--goal") ?? title,
        contextFiles: resolvedContextFiles,
        allowedFiles: resolvedAllowedFiles,
        forbiddenFiles: resolvedForbiddenFiles,
        steps: resolvedSteps.length > 0 ? resolvedSteps : template?.defaults.steps ?? [],
        acceptanceCriteria: resolvedAcceptance.length > 0 ? resolvedAcceptance : template?.defaults.acceptanceCriteria ?? [],
        correctnessAssumptions: resolvedCorrectnessAssumptions,
        invariants: resolvedInvariants,
        requiredEvidence: resolvedRequiredEvidence,
        reviewQuestions: resolvedReviewQuestions,
        counterexampleSearches: resolvedCounterexampleSearches,
        ...(outcomeRaw ? { outcome: outcomeRaw } : {}),
        verification: finalVerification,
        documentationUpdates: resolvedDocs.length > 0 ? resolvedDocs : template?.defaults.documentationUpdates ?? [],
        notes: resolvedNotes.length > 0 ? resolvedNotes : template?.defaults.notes ?? [],
    };
    const config = await readAgenticConfigFile(rootDirectory);
    const result = await createTask(rootDirectory, config.taskDirectory, input);
    console.log(`Created: ${result.path}`);
    return 0;
}
async function runDepsSubcommand(argv) {
    if (hasHelpFlag(argv)) {
        console.log(TASK_DEPS_HELP_TEXT);
        return 0;
    }
    rejectUnknownOptions(argv);
    const positional = [];
    for (const arg of argv) {
        if (!arg.startsWith("-")) {
            positional.push(arg);
        }
    }
    if (positional.length !== 1) {
        throw new Error("Usage: apk task deps <task-id>");
    }
    const taskId = positional[0];
    const rootDirectory = resolve(process.cwd());
    const config = await readAgenticConfigFile(rootDirectory);
    const files = await listTaskFiles(rootDirectory, config.taskDirectory);
    const archived = await listArchivedTaskFiles(rootDirectory, config.taskDirectory);
    const taskFile = await findTaskFile(rootDirectory, taskId, config.taskDirectory);
    const relativePath = relative(rootDirectory, taskFile).replace(/\\/g, "/");
    const result = buildTaskDeps(files, taskId, relativePath, archived);
    if (!result) {
        throw new Error(`Task file not found for id: ${taskId}`);
    }
    const loaded = await loadTaskFile(taskFile);
    if (loaded.task.dependsOn.length > 0) {
        const admission = await evaluateTaskDependencyAdmission({
            rootDirectory,
            taskDirectory: config.taskDirectory,
            task: loaded.task,
            files,
            archivedFiles: archived,
        });
        result.prerequisites = result.prerequisites.map((prerequisite) => {
            const entry = admission.dependencies.find((dependency) => dependency.taskId === prerequisite.id);
            return entry ? {
                ...prerequisite,
                ...(entry.requiredOutcome ? { requiredOutcome: entry.requiredOutcome } : {}),
                ...(entry.observedOutcome ? { observedOutcome: entry.observedOutcome } : {}),
                satisfied: entry.satisfied,
                ...(entry.blocker ? { blocker: entry.blocker } : {}),
            } : prerequisite;
        });
        result.blockers = admission.blockers;
    }
    console.log(renderTaskDeps(result));
    return 0;
}
async function runArchiveSubcommand(argv) {
    if (hasHelpFlag(argv)) {
        console.log(TASK_ARCHIVE_HELP_TEXT);
        return 0;
    }
    const knownArchiveFlags = new Set(["--all", "--preview", "--apply", "--help", "-h"]);
    for (const arg of argv) {
        if (arg.startsWith("-") && !knownArchiveFlags.has(arg)) {
            throw new Error(`Unknown option: ${arg}`);
        }
    }
    const positional = [];
    for (const arg of argv) {
        if (!arg.startsWith("-")) {
            positional.push(arg);
        }
    }
    if (hasFlag(argv, "--all")) {
        if (positional.length !== 0) {
            throw new Error("Usage: apk task archive --all (no positional args with --all)");
        }
        const rootDirectory = resolve(process.cwd());
        const config = await readAgenticConfigFile(rootDirectory);
        if (hasFlag(argv, "--preview") && hasFlag(argv, "--apply")) {
            throw new Error("Use either --preview or --apply, not both.");
        }
        if (hasFlag(argv, "--preview")) {
            const preview = await previewArchiveTasks(rootDirectory, config.taskDirectory, undefined, archiveProgress);
            if (preview.plans.length === 0) {
                console.log("No done or canceled tasks to archive.");
                return 0;
            }
            console.log("Archive preview (no files moved):");
            for (const plan of preview.plans)
                renderArchivePlan(plan, "Plan");
            return 0;
        }
        const result = await archiveAllTasks(rootDirectory, config.taskDirectory, archiveProgress);
        if (result.archived.length === 0 && result.skipped.length === 0) {
            console.log("No done or canceled tasks to archive.");
            return 0;
        }
        for (const a of result.archived) {
            console.log(`Archived: ${a.taskId} -> ${a.archivePath}`);
        }
        for (const plan of result.skipped)
            renderArchivePlan(plan, "Skipped");
        return 0;
    }
    if (positional.length !== 1) {
        throw new Error("Usage: apk task archive <task-id>");
    }
    const rootDirectory = resolve(process.cwd());
    const config = await readAgenticConfigFile(rootDirectory);
    const taskId = positional[0];
    if (hasFlag(argv, "--preview") && hasFlag(argv, "--apply")) {
        throw new Error("Use either --preview or --apply, not both.");
    }
    if (hasFlag(argv, "--preview")) {
        const plan = await previewArchiveTask(rootDirectory, config.taskDirectory, taskId, archiveProgress);
        console.log("Archive preview (no files moved):");
        renderArchivePlan(plan, "Plan");
        return 0;
    }
    const result = await archiveTask(rootDirectory, config.taskDirectory, taskId, archiveProgress);
    console.log(`Archived: ${result.taskId} -> ${result.archivePath}`);
    return 0;
}
async function runEvidenceSubcommand(argv) {
    if (hasHelpFlag(argv)) {
        console.log(TASK_EVIDENCE_HELP_TEXT);
        return 0;
    }
    rejectUnknownOptions(argv);
    if (argv.length !== 1) {
        throw new Error("Usage: apk task evidence <task-id>");
    }
    const rootDirectory = resolve(process.cwd());
    const records = await readTaskEvidence(rootDirectory);
    console.log(renderTaskEvidence(records, argv[0]));
    return 0;
}
function parseLockKind(argv) {
    const value = parseFlag(argv, "--kind");
    if (value !== undefined && value !== "task" && value !== "evidence") {
        throw new Error("--kind must be task or evidence.");
    }
    return value;
}
async function runLockSubcommand(argv) {
    if (hasHelpFlag(argv)) {
        console.log(TASK_LOCK_HELP_TEXT);
        return 0;
    }
    const [action, ...args] = argv;
    if (action !== "status" && action !== "recover") {
        throw new Error(TASK_LOCK_HELP_TEXT);
    }
    const knownFlags = new Set(["--kind", "--json", "--force"]);
    for (const arg of args) {
        if (arg.startsWith("-") && !knownFlags.has(arg)) {
            throw new Error(`Unknown option: ${arg}`);
        }
    }
    const positional = args.filter((arg, index) => !arg.startsWith("-") && args[index - 1] !== "--kind");
    if (positional.length > 0)
        throw new Error(TASK_LOCK_HELP_TEXT);
    if (action === "recover" && args.includes("--json"))
        throw new Error("--json is only valid with lock status.");
    if (action === "status" && args.includes("--force"))
        throw new Error("--force is only valid with lock recover.");
    const rootDirectory = resolve(process.cwd());
    const config = await readAgenticConfigFile(rootDirectory);
    const selectedKind = parseLockKind(args);
    const kinds = selectedKind ? [selectedKind] : ["task", "evidence"];
    if (action === "recover" && !selectedKind) {
        throw new Error("--kind is required for lock recover.");
    }
    if (kinds.includes("task")) {
        await resolveContainedRepositoryPath(rootDirectory, config.taskDirectory, "directory");
    }
    if (kinds.includes("evidence")) {
        await resolveContainedAgenticPath(rootDirectory, TASK_EVIDENCE_LOCK_PATH, "file");
    }
    const pathFor = (kind) => kind === "task"
        ? join(rootDirectory, config.taskDirectory, ".apk.lock")
        : join(rootDirectory, TASK_EVIDENCE_LOCK_PATH);
    if (action === "status") {
        const results = await Promise.all(kinds.map(async (kind) => ({
            kind,
            inspection: await inspectLocalMutationLock(pathFor(kind)),
        })));
        if (args.includes("--json")) {
            console.log(JSON.stringify(results, null, 2));
        }
        else {
            for (const result of results) {
                console.log(`${result.kind}: ${renderLocalLockInspection(result.inspection)}`);
            }
        }
        return results.some((result) => ["dead", "malformed", "uncertain"].includes(result.inspection.state)) ? 1 : 0;
    }
    const kind = selectedKind;
    const result = await recoverLocalLock({
        path: pathFor(kind),
        kind: kind === "task" ? "task-mutation" : "evidence-append",
        command: `task lock recover --kind ${kind}`,
        force: args.includes("--force"),
    });
    console.log(result.recovered
        ? `${kind}: recovered; ${renderLocalLockInspection(result.inspection)}`
        : `${kind}: unchanged; ${renderLocalLockInspection(result.inspection)}`);
    return 0;
}
async function runTimelineSubcommand(argv) {
    const usage = "Usage: apk task timeline <task-id> [--json]";
    if (hasHelpFlag(argv)) {
        console.log(usage + "\nRead observed milestones and local verification time. No checks or settlement.");
        return 0;
    }
    const args = argv.filter(arg => arg !== "--json");
    if (args.length !== 1 || argv.length > 2 || !/^\d{4,}$/.test(args[0]))
        throw new Error(usage);
    const timeline = await readTaskTimeline(resolve(process.cwd()), args[0]);
    console.log(argv.includes("--json") ? JSON.stringify(timeline, null, 2) : renderTaskTimeline(timeline));
    return 0;
}
async function runProvenanceSubcommand(argv) {
    if (hasHelpFlag(argv)) {
        console.log(TASK_PROVENANCE_HELP_TEXT);
        return 0;
    }
    for (const arg of argv) {
        if (arg.startsWith("-") && arg !== "--json") {
            throw new Error(`Unknown option: ${arg}`);
        }
    }
    const positional = argv.filter((arg) => !arg.startsWith("-"));
    if (positional.length !== 1) {
        throw new Error(TASK_PROVENANCE_HELP_TEXT);
    }
    const rootDirectory = resolve(process.cwd());
    const config = await readAgenticConfigFile(rootDirectory);
    const provenance = await buildTaskProvenance(rootDirectory, config.taskDirectory, positional[0]);
    if (argv.includes("--json")) {
        console.log(JSON.stringify(provenance, null, 2));
    }
    else {
        console.log(renderTaskProvenance(provenance));
    }
    return 0;
}
function parseDogfoodMetrics(value) {
    if (value === undefined)
        return undefined;
    let parsed;
    try {
        parsed = JSON.parse(value);
    }
    catch (error) {
        throw new Error(`--metrics-json must be valid JSON: ${error instanceof Error ? error.message : String(error)}`);
    }
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        throw new Error("--metrics-json must contain a JSON object.");
    }
    return parsed;
}
function optionalCsvFlag(argv, flag) {
    const value = parseFlag(argv, flag);
    return value === undefined ? undefined : parseCsvFlag(value);
}
async function runDogfoodSubcommand(argv) {
    if (hasHelpFlag(argv)) {
        console.log(TASK_DOGFOOD_HELP_TEXT);
        return 0;
    }
    const [action, ...args] = argv;
    const knownFlags = action === "start"
        ? new Set(["--owner", "--tool", "--scenario", "--session", "--started-at", "--help", "-h"])
        : new Set(["--owner", "--session", "--outcome", "--ended-at", "--failures", "--retries", "--observations", "--issues", "--metrics-json", "--help", "-h"]);
    for (const arg of args) {
        if (arg.startsWith("-") && !knownFlags.has(arg)) {
            throw new Error(`Unknown option: ${arg}`);
        }
    }
    if (action !== "start" && action !== "result") {
        throw new Error(TASK_DOGFOOD_HELP_TEXT);
    }
    const positional = args.filter((arg, index) => (!arg.startsWith("-") &&
        args[index - 1] !== "--owner" &&
        args[index - 1] !== "--tool" &&
        args[index - 1] !== "--scenario" &&
        args[index - 1] !== "--session" &&
        args[index - 1] !== "--started-at" &&
        args[index - 1] !== "--outcome" &&
        args[index - 1] !== "--ended-at" &&
        args[index - 1] !== "--failures" &&
        args[index - 1] !== "--retries" &&
        args[index - 1] !== "--observations" &&
        args[index - 1] !== "--issues" &&
        args[index - 1] !== "--metrics-json"));
    if (positional.length !== 1) {
        throw new Error(TASK_DOGFOOD_HELP_TEXT);
    }
    const rootDirectory = resolve(process.cwd());
    const config = await readAgenticConfigFile(rootDirectory);
    const taskId = positional[0];
    const owner = parseFlag(args, "--owner");
    if (!owner) {
        throw new Error("--owner is required.");
    }
    if (action === "start") {
        const tool = parseFlag(args, "--tool");
        const scenario = parseFlag(args, "--scenario");
        if (!tool || !scenario) {
            throw new Error("--tool and --scenario are required.");
        }
        const session = await startDogfoodSession({
            rootDirectory,
            taskDirectory: config.taskDirectory,
            taskId,
            owner,
            tool,
            scenario,
            sessionId: parseFlag(args, "--session"),
            startedAt: parseFlag(args, "--started-at"),
        });
        console.log(renderDogfoodSession(session));
        return 0;
    }
    const sessionId = parseFlag(args, "--session");
    const outcome = parseFlag(args, "--outcome");
    if (!sessionId || !outcome) {
        throw new Error("--session and --outcome are required.");
    }
    if (outcome !== "pass" && outcome !== "fail") {
        throw new Error("--outcome must be pass or fail.");
    }
    const retriesValue = parseFlag(args, "--retries");
    let retries;
    if (retriesValue !== undefined) {
        const parsedRetries = Number.parseInt(retriesValue, 10);
        if (!Number.isInteger(parsedRetries) || parsedRetries < 0) {
            throw new Error("--retries must be a non-negative integer.");
        }
        retries = parsedRetries;
    }
    const result = await recordDogfoodResult({
        rootDirectory,
        taskDirectory: config.taskDirectory,
        taskId,
        owner,
        sessionId,
        outcome,
        endedAt: parseFlag(args, "--ended-at"),
        failures: optionalCsvFlag(args, "--failures"),
        retries,
        observations: optionalCsvFlag(args, "--observations"),
        issues: optionalCsvFlag(args, "--issues"),
        metrics: parseDogfoodMetrics(parseFlag(args, "--metrics-json")),
    });
    console.log(renderDogfoodResult(result));
    return result.outcome === "pass" ? 0 : 1;
}
async function runPolicySubcommand(argv) {
    if (hasHelpFlag(argv)) {
        console.log(TASK_POLICY_HELP_TEXT);
        return 0;
    }
    rejectUnknownOptions(argv);
    if (argv.length !== 1) {
        throw new Error("Usage: apk task policy <task-id>");
    }
    const rootDirectory = resolve(process.cwd());
    const config = await readAgenticConfigFile(rootDirectory);
    const taskPath = await findTaskFile(rootDirectory, argv[0], config.taskDirectory);
    const taskFile = await loadTaskFile(taskPath);
    console.log(renderTaskPolicy(resolveTaskPolicy(taskFile.task)));
    return 0;
}
async function runContinuation(argv) {
    if (hasHelpFlag(argv)) {
        console.log([TASK_CONTINUATION_USAGE,
            "Read the operator procedure in docs/task-system.md before activation.",
            "The human project owner must explicitly approve this exact plan out of band.",
            "Confirm all other writers are quiescent and all required readers support the exclusive build.",
            "Old evidence readers can become incompatible after the first write. Never grant yourself a pass.",
        ].join("\n"));
        return 0;
    }
    const [taskId, mode, ...flags] = argv;
    const expected = ["--actor", "--owner", "--approval-ref", "--reason", "--expect", "--exclusive-build"];
    const values = new Map();
    if (!taskId || taskId.startsWith("-") || (mode !== undefined && (mode !== "--authorize" || flags.length !== 12))) {
        throw new Error("Use task continuation <id> to inspect or supply all owner authorization fields.");
    }
    for (let i = 0; i < flags.length; i += 2) {
        const [key, value] = flags.slice(i, i + 2);
        if (values.has(key) || !expected.includes(key) || !value || value.startsWith("-")) {
            throw new Error("Invalid or duplicate continuation authorization field.");
        }
        values.set(key, value);
    }
    const rootDirectory = resolve(process.cwd());
    const { taskDirectory } = await readAgenticConfigFile(rootDirectory);
    const result = await reviewContinuation({ rootDirectory, taskDirectory, taskId }, mode ? {
        actor: values.get("--actor"), owner: values.get("--owner"), approval: values.get("--approval-ref"),
        reason: values.get("--reason"), expect: values.get("--expect"), exclusiveBuild: values.get("--exclusive-build"),
    } : undefined);
    console.log(JSON.stringify(result));
    return result.phase === "blocked" ? 1 : 0;
}
async function runGateSubcommand(argv) {
    if (hasHelpFlag(argv)) {
        console.log(TASK_GATE_HELP_TEXT);
        return 0;
    }
    const json = argv.includes("--json");
    const positional = argv.filter((arg) => {
        if (arg === "--json")
            return false;
        if (arg.startsWith("-")) {
            if (arg === "--help" || arg === "-h")
                return false;
            throw new Error(`Unknown option: ${arg}`);
        }
        return true;
    });
    if (positional.length !== 1) {
        throw new Error("Usage: apk task gate <task-id> [--json]");
    }
    const rootDirectory = resolve(process.cwd());
    const config = await readAgenticConfigFile(rootDirectory);
    const taskPath = await findTaskFile(rootDirectory, positional[0], config.taskDirectory);
    const taskFile = await loadTaskFile(taskPath);
    const result = await evaluateTaskCompletionGate({
        rootDirectory,
        taskDirectory: config.taskDirectory,
        taskId: positional[0],
    });
    if (json) {
        const nextRole = resolveWorkerRoleFromGate(taskFile.task, result) ?? null;
        console.log(JSON.stringify(projectTaskGateJson(result, taskFile.task.state, nextRole), null, 2));
    }
    else {
        console.log(renderTaskCompletionGate(result));
    }
    return result.passed ? 0 : 1;
}
async function runEpochSubcommand(argv) {
    if (hasHelpFlag(argv)) {
        console.log(TASK_EPOCH_HELP_TEXT);
        return 0;
    }
    const allowedFlags = new Set(["--owner", "--reason", "--prior-snapshot", "--actor", "--approval-digest"]);
    const positional = [];
    for (let index = 0; index < argv.length; index += 1) {
        const arg = argv[index];
        if (!arg.startsWith("-")) {
            positional.push(arg);
            continue;
        }
        if (!allowedFlags.has(arg)) {
            throw new Error(`Unknown option: ${arg}`);
        }
        if (index === argv.length - 1 || argv[index + 1].startsWith("-")) {
            throw new Error(`${arg} requires a value.`);
        }
        index += 1;
    }
    if (positional.length !== 1) {
        throw new Error(TASK_EPOCH_HELP_TEXT);
    }
    const owner = parseFlag(argv, "--owner");
    const reason = parseFlag(argv, "--reason");
    if (!owner || !reason) {
        throw new Error(TASK_EPOCH_HELP_TEXT);
    }
    const priorSnapshotPath = parseFlag(argv, "--prior-snapshot");
    const actor = parseFlag(argv, "--actor");
    const approvalDigest = parseFlag(argv, "--approval-digest");
    const amendmentFlagsPresent = priorSnapshotPath !== undefined || actor !== undefined || approvalDigest !== undefined;
    if (amendmentFlagsPresent && (!actor || !approvalDigest)) {
        throw new Error("A task-contract amendment epoch requires both --actor and --approval-digest from a reviewed amendment preview.");
    }
    if (approvalDigest !== undefined && !/^[a-f0-9]{64}$/.test(approvalDigest)) {
        throw new Error("--approval-digest must be a 64-character lowercase SHA-256 digest.");
    }
    const priorSnapshot = priorSnapshotPath
        ? await readFile(resolve(process.cwd(), priorSnapshotPath), "utf8")
        : undefined;
    const rootDirectory = resolve(process.cwd());
    const config = await readAgenticConfigFile(rootDirectory);
    const baseline = await startTaskEpoch({
        rootDirectory,
        taskDirectory: config.taskDirectory,
        taskId: positional[0],
        owner,
        reason,
        ...(amendmentFlagsPresent ? {
            contractAmendment: {
                ...(priorSnapshot !== undefined ? { priorSnapshot } : {}),
                actor,
                approvalDigest,
            },
        } : {}),
    });
    console.log([
        `Task: ${baseline.taskId}`,
        `Epoch: ${baseline.epochId ?? "unknown"}`,
        `Baseline: ${baseline.baselineId}`,
        `Predecessor: ${baseline.predecessorBaselineId ?? "legacy"}`,
        `Carried paths: ${baseline.carriedForwardFiles?.length ?? 0}`,
        ...(baseline.contractAmendment ? [`Contract amendment: ${baseline.contractAmendment.amendmentId}`, `Approval digest: ${baseline.contractAmendment.approvalDigest}`] : []),
    ].join("\n"));
    return 0;
}
async function runAmendmentSubcommand(argv) {
    if (hasHelpFlag(argv)) {
        console.log(TASK_AMENDMENT_HELP_TEXT);
        return 0;
    }
    const [action, taskId, ...rest] = argv;
    if (action !== "preview" || !taskId)
        throw new Error(TASK_AMENDMENT_HELP_TEXT);
    const allowedFlags = new Set(["--prior-snapshot", "--actor", "--reason"]);
    const seenFlags = new Set();
    for (let index = 0; index < rest.length; index += 1) {
        const arg = rest[index];
        if (!allowedFlags.has(arg))
            throw new Error(`Unexpected amendment preview argument: ${arg}`);
        if (seenFlags.has(arg))
            throw new Error(`Duplicate amendment preview option: ${arg}`);
        seenFlags.add(arg);
        if (index === rest.length - 1 || rest[index + 1].startsWith("-"))
            throw new Error(`${arg} requires a value.`);
        index += 1;
    }
    const priorSnapshotPath = parseFlag(rest, "--prior-snapshot");
    const actor = parseFlag(rest, "--actor");
    const reason = parseFlag(rest, "--reason");
    if (!actor || !reason)
        throw new Error(TASK_AMENDMENT_HELP_TEXT);
    const priorSnapshot = priorSnapshotPath
        ? await readFile(resolve(process.cwd(), priorSnapshotPath), "utf8")
        : undefined;
    const rootDirectory = resolve(process.cwd());
    const config = await readAgenticConfigFile(rootDirectory);
    const preview = await previewTaskContractAmendment({
        rootDirectory,
        taskDirectory: config.taskDirectory,
        taskId,
        actor,
        reason,
        ...(priorSnapshot !== undefined ? { priorSnapshot } : {}),
    });
    const fromLines = preview.fromSnapshot.replace(/\n$/, "").split("\n");
    const toLines = preview.toSnapshot.replace(/\n$/, "").split("\n");
    console.log([
        `Task: ${preview.taskId}`,
        `Baseline: ${preview.baselineId}`,
        `Operator actor: ${preview.actor}`,
        `Reason: ${preview.reason}`,
        `From contract SHA: ${preview.fromContractHash}`,
        `To contract SHA: ${preview.toContractHash}`,
        `Contract pair SHA: ${preview.diffSha256}`,
        `Exact operator approval digest: ${preview.approvalDigest}`,
        "Complete before contract:",
        ...fromLines.map((line) => `- ${line}`),
        "Complete proposed contract:",
        ...toLines.map((line) => `+ ${line}`),
        "No files or task evidence were changed by this preview.",
    ].join("\n"));
    return 0;
}
export function bindVerificationCancellation() {
    const controller = new AbortController();
    const abort = () => controller.abort();
    process.once("SIGINT", abort);
    process.once("SIGTERM", abort);
    return {
        signal: controller.signal,
        dispose: () => {
            process.removeListener("SIGINT", abort);
            process.removeListener("SIGTERM", abort);
        },
    };
}
async function runVerifySubcommand(argv) {
    if (hasHelpFlag(argv)) {
        console.log(TASK_VERIFY_HELP_TEXT);
        return 0;
    }
    const recording = hasFlag(argv, "--record");
    const planning = hasFlag(argv, "--plan");
    const guarded = hasFlag(argv, "--expect-plan");
    if (argv.filter((arg) => arg === "--output-log").length > 1)
        throw new Error("Duplicate option: --output-log");
    if (guarded) {
        const seen = new Set();
        for (const flag of argv.filter(arg => arg.startsWith("-"))) {
            if (["--record", "--plan", "--check-files-only"].includes(flag)) {
                throw new Error(`Cannot combine --expect-plan with ${flag}.`);
            }
            if (seen.has(flag))
                throw new Error(`Duplicate option: ${flag}`);
            seen.add(flag);
        }
        if (!parseFlag(argv, "--owner"))
            throw new Error("--owner is required for --expect-plan.");
        if (!/^plan:[a-f0-9]{64}$/.test(parseFlag(argv, "--expect-plan") ?? "")) {
            throw new Error("Invalid --expect-plan ID. Use the value returned by --plan.");
        }
    }
    if (planning) {
        const seen = new Set();
        for (const flag of argv.filter(arg => arg.startsWith("-"))) {
            if (!["--plan", "--owner", "--profile", "--resume", "--output-log", "--json"].includes(flag)) {
                throw new Error(`Cannot combine --plan with ${flag}.`);
            }
            if (seen.has(flag))
                throw new Error(`Duplicate option: ${flag}`);
            seen.add(flag);
        }
    }
    const rebootRunId = parseFlag(argv, "--recover-reboot");
    if (rebootRunId !== undefined && (argv.length !== 6 || !hasFlag(argv, "--check-files-only")
        || !parseFlag(argv, "--owner") || !/^verify-[0-9]+-[a-z0-9]+$/.test(rebootRunId))) {
        throw new Error("Use only --check-files-only --owner <agent-id> --recover-reboot <run-id> with the task ID.");
    }
    const knownVerifyFlags = new Set([
        "--recover-reboot",
        "--expect-plan", ...(planning ? ["--plan", "--json"] : []),
        "--check-files-only", "--profile", "--owner", "--resume", "--command-timeout-ms", "--max-output-bytes", "--output-log",
        "--help", "-h",
        ...(recording ? ["--record", "--check", "--result", "--evidence", "--summary"] : []),
    ]);
    for (const arg of argv) {
        if (arg.startsWith("-") && !knownVerifyFlags.has(arg)) {
            throw new Error(`Unknown option: ${arg}`);
        }
    }
    const valueFlags = new Set(recording
        ? ["--owner", "--profile", "--check", "--result", "--evidence", "--summary"]
        : ["--owner", "--profile", "--expect-plan", "--recover-reboot", "--command-timeout-ms", "--max-output-bytes", "--output-log"]);
    const positional = argv.filter((arg, index) => (!arg.startsWith("-") && !valueFlags.has(argv[index - 1] ?? "")));
    if (positional.length !== 1) {
        throw new Error("Usage: apk task verify <task-id> [--check-files-only] [--owner <agent-id>]");
    }
    const rootDirectory = resolve(process.cwd());
    const config = await readAgenticConfigFile(rootDirectory).catch((error) => {
        if (planning || guarded)
            throw new Error("Cannot plan verification. Check the repository configuration.");
        throw error;
    });
    if (recording) {
        const owner = parseFlag(argv, "--owner");
        if (!owner) {
            throw new Error("--owner is required for --record.");
        }
        const result = await recordManualVerification({
            rootDirectory,
            taskDirectory: config.taskDirectory,
            taskId: positional[0],
            owner,
            checkId: parseFlag(argv, "--check") ?? "",
            result: (parseFlag(argv, "--result") ?? ""),
            evidence: parseFlag(argv, "--evidence") ?? "",
            summary: parseFlag(argv, "--summary"),
        });
        console.log(renderRecordManualVerificationResult(result));
        return result.result === "pass" ? 0 : 1;
    }
    const profile = parseFlag(argv, "--profile");
    if (profile !== undefined &&
        profile !== "all" &&
        !TASK_VERIFICATION_PROFILES.includes(profile)) {
        throw new Error(`--profile must be one of: all, ${TASK_VERIFICATION_PROFILES.join(", ")}.`);
    }
    if (planning) {
        const owner = parseFlag(argv, "--owner");
        if (!owner)
            throw new Error("--owner is required for --plan.");
        const plan = await planTaskVerification({
            rootDirectory, taskDirectory: config.taskDirectory, taskId: positional[0], owner,
            profile: profile,
            resume: hasFlag(argv, "--resume"),
            outputLogPath: parseFlag(argv, "--output-log"),
        });
        if (hasFlag(argv, "--json"))
            console.log(JSON.stringify(plan, null, 2));
        else {
            console.log(`Verification plan for ${plan.taskId} at ${plan.candidateId} (read-only)`);
            console.log(`Plan ID: ${plan.planId}`);
            console.log(`Checkout: ${plan.checkout.branch}, upstream ${plan.checkout.upstream}. Local observations only.`);
            for (const blocker of plan.blockers)
                console.log(`Hold: ${blocker}`);
            for (const check of plan.checks) {
                const source = check.external ? ` (${check.external} observation)` : "";
                console.log(`  ${check.id}  ${check.action} (${check.reason})  evidence=${check.observation}${source}`);
            }
            console.log(`Local runs: ${plan.summary.run}. Reusable: ${plan.summary.reusable}.`);
            if (plan.summary.missingExternal.length)
                console.log(`External proof needed: ${plan.summary.missingExternal.join(", ")}`);
            if (plan.summary.missingExcluded.length)
                console.log(`Required outside profile: ${plan.summary.missingExcluded.join(", ")}`);
            console.log("No checks started. Verification rechecks the candidate and evidence.");
        }
        return plan.blockers.length || plan.checks.some(check => check.action === "blocked") ? 1 : 0;
    }
    const commandTimeoutMs = parseBoundedIntegerFlag(argv, "--command-timeout-ms", 1_000, 24 * 60 * 60 * 1000, "milliseconds");
    const maxOutputBytes = parseBoundedIntegerFlag(argv, "--max-output-bytes", 1024, 64 * 1024 * 1024, "bytes");
    const outputLogPath = parseFlag(argv, "--output-log");
    const cancellation = bindVerificationCancellation();
    try {
        const result = await verifyTask({
            rootDirectory,
            taskDirectory: config.taskDirectory,
            taskId: positional[0],
            owner: parseFlag(argv, "--owner"),
            checkFilesOnly: hasFlag(argv, "--check-files-only"),
            rebootRunId,
            expectedPlanId: parseFlag(argv, "--expect-plan"),
            profile: profile,
            resume: hasFlag(argv, "--resume"),
            signal: cancellation.signal,
            ...(commandTimeoutMs !== undefined || config.taskVerification?.commandTimeoutMs !== undefined
                ? { commandTimeoutMs: commandTimeoutMs ?? config.taskVerification?.commandTimeoutMs }
                : {}),
            ...(maxOutputBytes !== undefined || config.taskVerification?.maxOutputBytes !== undefined
                ? { maxOutputBytes: maxOutputBytes ?? config.taskVerification?.maxOutputBytes }
                : {}),
            ...(outputLogPath !== undefined ? { outputLogPath } : {}),
        });
        console.log(renderTaskVerifyResult(result));
        return result.passed ? 0 : 1;
    }
    finally {
        cancellation.dispose();
    }
}
const TASK_DECISION_HELP_TEXT = [
    "Agentic Project Kit",
    "",
    "Usage:",
    "  apk task decision <task-id> --actor <human-id> --result <accept-current|accept-attribution|grant-review-passes|changes-required> --reason <text> [--passes <1-2>] [--commits <sha,sha,...>] [--owner <agent-id>]",
    "",
    "Record a bounded, operator-asserted human decision bound to the current task candidate.",
    "accept-current resolves only the review-budget-exhausted condition; verification, scope, dependency, and evidence blockers stay separate.",
    "accept-attribution approves only the named full commit SHAs for an intervening scope lineage; unlisted paths remain blockers.",
    "grant-review-passes adds a bounded (1-2) extension to the review budget without resetting review history.",
    "changes-required records a human requirement for further changes and never satisfies the gate.",
    "No generic bypass exists; --force-done, --ignore-gate, and --skip-verification are not supported.",
].join("\n");
function readDecisionFlag(argv, flag) {
    const value = parseFlag(argv, flag);
    return value;
}
async function runDecisionSubcommand(argv) {
    if (hasHelpFlag(argv)) {
        console.log(TASK_DECISION_HELP_TEXT);
        return 0;
    }
    const allowedFlags = ["--actor", "--result", "--reason", "--passes", "--commits", "--owner"];
    for (const arg of argv) {
        if (arg.startsWith("-") && arg !== "--help" && arg !== "-h" && !allowedFlags.includes(arg)) {
            throw new Error(`Unknown option: ${arg}`);
        }
    }
    const positional = [];
    const valueFlags = new Set(allowedFlags);
    for (let index = 0; index < argv.length; index += 1) {
        const arg = argv[index];
        if (valueFlags.has(arg)) {
            index += 1;
            continue;
        }
        if (!arg.startsWith("-")) {
            positional.push(arg);
        }
    }
    if (positional.length !== 1) {
        throw new Error("Usage: apk task decision <task-id> --actor <human-id> --result <decision> --reason <text> [--owner <agent-id>]");
    }
    const actor = readDecisionFlag(argv, "--actor");
    const decision = readDecisionFlag(argv, "--result");
    const reason = readDecisionFlag(argv, "--reason");
    const owner = readDecisionFlag(argv, "--owner");
    const passesValue = readDecisionFlag(argv, "--passes");
    const commitsValue = readDecisionFlag(argv, "--commits");
    if (decision === "cancel") {
        if (!owner) {
            throw new Error("Cancel is routed to the canonical transition; retry with --owner <agent-id>.");
        }
        const rootDirectory = resolve(process.cwd());
        const config = await readAgenticConfigFile(rootDirectory);
        const task = await cancelTask({
            rootDirectory,
            taskDirectory: config.taskDirectory,
            taskId: positional[0],
            owner,
            reason: reason ? `human decision cancel actor=${actor ?? "unspecified"}: ${reason}` : undefined,
        });
        console.log([
            `Task: ${task.id}`,
            `State: ${task.state}`,
            `Owner: ${task.owner}`,
        ].join("\n"));
        return 0;
    }
    if (!actor) {
        throw new Error("--actor is required: the explicit human/operator identity making the decision.");
    }
    if (!decision || !TASK_HUMAN_DECISIONS.includes(decision) && decision !== "cancel") {
        throw new Error(`--result must be one of: accept-current, accept-attribution, grant-review-passes, changes-required, cancel.`);
    }
    if (!reason) {
        throw new Error("--reason is required so the decision stays explainable.");
    }
    if (!owner) {
        throw new Error("--owner <agent-id> (registered recording agent) is required.");
    }
    const passes = passesValue === undefined
        ? undefined
        : Number.parseInt(passesValue, 10);
    if (passesValue !== undefined && (!Number.isInteger(passes) || passes < 1 || passes > MAX_HUMAN_REVIEW_GRANT_PASSES)) {
        throw new Error(`--passes must be an integer between 1 and ${MAX_HUMAN_REVIEW_GRANT_PASSES}.`);
    }
    const acceptedCommits = commitsValue === undefined
        ? undefined
        : commitsValue.split(",").map((commit) => commit.trim()).filter(Boolean);
    const rootDirectory = resolve(process.cwd());
    const config = await readAgenticConfigFile(rootDirectory);
    const result = await recordTaskHumanDecision({
        rootDirectory,
        taskDirectory: config.taskDirectory,
        taskId: positional[0],
        recorder: owner,
        actor,
        decision: decision,
        reason,
        ...(passes !== undefined ? { reviewBudgetGrant: passes } : {}),
        ...(acceptedCommits !== undefined ? { acceptedCommits } : {}),
    });
    console.log(renderTaskHumanDecisionResult(result.evidence));
    return 0;
}
async function runReconcileSubcommand(argv) {
    if (hasHelpFlag(argv)) {
        console.log([
            "Usage: apk task reconcile <task-id> --base <ref> --head <ref> --actor <human-id> --reason <text> [--operator-confirm] [--apply] [--json]",
            "",
            "Preview is read-only. --apply records an immutable historical range after ancestry, linearity, scope, and cross-task checks.",
        ].join("\n"));
        return 0;
    }
    const allowedFlags = new Set(["--base", "--head", "--actor", "--reason", "--operator-confirm", "--apply", "--json"]);
    const positional = [];
    for (let index = 0; index < argv.length; index += 1) {
        const arg = argv[index];
        if (!arg.startsWith("-")) {
            positional.push(arg);
            continue;
        }
        if (arg === "--operator-confirm" || arg === "--apply" || arg === "--json")
            continue;
        if (!allowedFlags.has(arg))
            throw new Error(`Unknown option: ${arg}`);
        if (index === argv.length - 1 || argv[index + 1].startsWith("-")) {
            throw new Error(`${arg} requires a value.`);
        }
        index += 1;
    }
    if (positional.length !== 1) {
        throw new Error("Usage: apk task reconcile <task-id> --base <ref> --head <ref> --actor <human-id> --reason <text> [--operator-confirm] [--apply] [--json]");
    }
    const baseRef = parseFlag(argv, "--base");
    const headRef = parseFlag(argv, "--head");
    const actor = parseFlag(argv, "--actor");
    const reason = parseFlag(argv, "--reason");
    if (!baseRef || !headRef || !actor || !reason) {
        throw new Error("--base, --head, --actor, and --reason are required for historical reconciliation.");
    }
    const rootDirectory = resolve(process.cwd());
    const config = await readAgenticConfigFile(rootDirectory);
    const options = {
        rootDirectory,
        taskDirectory: config.taskDirectory,
        taskId: positional[0],
        baseRef,
        headRef,
        actor,
        reason,
        operatorConfirm: hasFlag(argv, "--operator-confirm"),
    };
    const apply = hasFlag(argv, "--apply");
    const result = apply
        ? await applyHistoricalReconciliation(options)
        : await previewHistoricalReconciliation(options);
    if (hasFlag(argv, "--json")) {
        console.log(JSON.stringify({
            taskId: result.taskId,
            taskFile: result.taskFile,
            state: result.state,
            baseRef: result.baseRef,
            headRef: result.headRef,
            baseSha: result.baseSha,
            headSha: result.headSha,
            rangeDigest: result.rangeDigest,
            binding: result.binding,
            commits: result.commits.map((commit) => commit.sha),
            files: result.files,
            id: result.record.id,
            actor: result.record.actor,
            reason: result.record.reason,
            applied: apply && !result.alreadyApplied,
            alreadyApplied: result.alreadyApplied,
            blockers: result.blockers,
            diagnostics: result.diagnostics,
        }, null, 2));
    }
    else {
        console.log(renderTaskReconciliation(result));
    }
    return result.blockers.length > 0 ? 1 : 0;
}
async function runRecoverSubcommand(argv) {
    if (hasHelpFlag(argv)) {
        console.log([
            "Usage: apk task recover <task-id> [--from-owner <agent-id>] [--to-owner <agent-id>] [--keep-run-id <run-id>] [--actor <human-id>] [--reason <text>] [--apply] [--json]",
            "",
            "Without --apply this is read-only inspection. --apply requires --actor and --reason and records an immutable recovery record.",
            "--keep-run-id --apply classifies duplicate completion records left by a crashed done transition; the named run is kept and the rest are classified as duplicates.",
            "A missing process, heartbeat, or session is never sufficient proof for automatic recovery.",
        ].join("\n"));
        return 0;
    }
    const allowedFlags = new Set(["--from-owner", "--to-owner", "--keep-run-id", "--actor", "--reason", "--apply", "--json"]);
    const positional = [];
    for (let index = 0; index < argv.length; index += 1) {
        const arg = argv[index];
        if (!arg.startsWith("-")) {
            positional.push(arg);
            continue;
        }
        if (arg === "--apply" || arg === "--json")
            continue;
        if (!allowedFlags.has(arg))
            throw new Error(`Unknown option: ${arg}`);
        if (index === argv.length - 1 || argv[index + 1].startsWith("-")) {
            throw new Error(`${arg} requires a value.`);
        }
        index += 1;
    }
    if (positional.length !== 1) {
        throw new Error("Usage: apk task recover <task-id> [--from-owner <agent-id>] [--to-owner <agent-id>] [--keep-run-id <run-id>] [--actor <human-id>] [--reason <text>] [--apply] [--json]");
    }
    const rootDirectory = resolve(process.cwd());
    const config = await readAgenticConfigFile(rootDirectory);
    const base = { rootDirectory, taskDirectory: config.taskDirectory, taskId: positional[0] };
    if (!hasFlag(argv, "--apply")) {
        if (hasFlag(argv, "--keep-run-id")) {
            throw new Error("--keep-run-id requires --apply; inspection is read-only and does not classify duplicate completion records.");
        }
        const inspection = await inspectTaskClaim(base);
        if (hasFlag(argv, "--json")) {
            console.log(JSON.stringify(inspection, null, 2));
        }
        else {
            console.log(renderTaskClaimInspection(inspection));
        }
        return inspection.blockers.length > 0 ? 1 : 0;
    }
    const actor = parseFlag(argv, "--actor");
    const reason = parseFlag(argv, "--reason");
    if (!actor || !reason) {
        throw new Error("--actor and --reason are required when applying a claim recovery.");
    }
    const keepRunId = parseFlag(argv, "--keep-run-id");
    if (keepRunId) {
        const fromOwner = parseFlag(argv, "--from-owner");
        const toOwner = parseFlag(argv, "--to-owner");
        if (fromOwner || toOwner) {
            throw new Error("--keep-run-id cannot be combined with --from-owner or --to-owner; completion-deduplication classification does not transfer ownership.");
        }
        const result = await classifyDuplicateTaskCompletions({ ...base, actor, reason, keepRunId });
        if (hasFlag(argv, "--json")) {
            console.log(JSON.stringify({
                applied: result.applied,
                alreadyApplied: result.alreadyApplied,
                taskId: result.taskId,
                keptRunId: result.keptRunId,
                duplicateRunIds: result.duplicateRunIds,
                record: result.record ?? null,
                diagnostics: result.diagnostics,
            }, null, 2));
        }
        else {
            console.log(renderDuplicateCompletionClassification(result));
        }
        return 0;
    }
    const fromOwner = parseFlag(argv, "--from-owner");
    const toOwner = parseFlag(argv, "--to-owner");
    const result = await recoverTaskClaim({
        ...base,
        actor,
        reason,
        ...(fromOwner ? { fromOwner } : {}),
        ...(toOwner ? { toOwner } : {}),
    });
    if (hasFlag(argv, "--json")) {
        console.log(JSON.stringify({
            applied: result.applied,
            alreadyApplied: result.alreadyApplied,
            record: result.record ?? null,
            inspection: result.inspection,
            diagnostics: result.diagnostics,
        }, null, 2));
    }
    else {
        console.log(renderTaskClaimRecovery(result));
    }
    return 0;
}
async function runReceiptSubcommand(argv) {
    const { buildTaskCompletionReceipt, checkTaskCompletionReceipt, renderTaskCompletionReceipt, renderTaskReceiptCheck } = await import("../../core/tasks/receipt.js");
    try {
        if (hasHelpFlag(argv)) {
            console.log("Usage: apk task receipt <task-id> [--candidate <full-sha>]\n       apk task receipt check <file> --rev <revision> --identity <identity> [--branch <local-ref>] [--json]");
            return 0;
        }
        const checkMode = argv[0] === "check" || argv.includes("--check");
        if (checkMode) {
            const args = argv[0] === "check" ? argv.slice(1) : argv;
            const valueFlags = new Set(["--rev", "--revision", "--identity", "--branch", "--check", "--receipt"]);
            const options = new Map();
            const positional = [];
            let json = false;
            for (let index = 0; index < args.length; index += 1) {
                const arg = args[index];
                if (arg === "--json") {
                    json = true;
                    continue;
                }
                if (valueFlags.has(arg)) {
                    if (options.has(arg))
                        throw new Error(`Repeated option ${arg}.`);
                    const value = args[++index];
                    if (!value?.trim() || value.startsWith("-"))
                        throw new Error(`${arg} requires a value.`);
                    options.set(arg, value);
                    continue;
                }
                if (arg.startsWith("-"))
                    throw new Error(`Unknown option: ${arg}`);
                positional.push(arg);
            }
            const files = [...positional, options.get("--check"), options.get("--receipt")].filter(value => value !== undefined);
            if (files.length > 1)
                throw new Error("Supply only one receipt file.");
            const file = files[0];
            if (options.has("--rev") && options.has("--revision"))
                throw new Error("Supply only one revision option.");
            const rev = options.get("--rev") ?? options.get("--revision");
            const identity = options.get("--identity");
            if (!file || !rev || !identity)
                throw new Error("Usage: apk task receipt check <file> --rev <revision> --identity <identity> [--branch <local-ref>] [--json]");
            const raw = JSON.parse(await readFile(resolve(process.cwd(), file), "utf8"));
            const result = await checkTaskCompletionReceipt(process.cwd(), raw, {
                revision: rev,
                identity,
                ...(options.get("--branch") ? { branch: options.get("--branch") } : {}),
            });
            console.log(renderTaskReceiptCheck(result, json));
            return result.verified ? 0 : 1;
        }
        const positional = [];
        const valueFlags = new Set(["--candidate"]);
        const options = new Map();
        for (let index = 0; index < argv.length; index += 1) {
            const arg = argv[index];
            if (arg === "--json")
                continue;
            if (valueFlags.has(arg)) {
                if (options.has(arg))
                    throw new Error(`Repeated option ${arg}.`);
                const value = argv[++index];
                if (!value?.trim() || value.startsWith("-"))
                    throw new Error(`${arg} requires a value.`);
                options.set(arg, value);
                continue;
            }
            if (arg.startsWith("-"))
                throw new Error(`Unknown option: ${arg}`);
            positional.push(arg);
        }
        if (positional.length !== 1)
            throw new Error("Usage: apk task receipt <task-id> [--candidate <full-sha>]");
        const config = await readAgenticConfigFile(resolve(process.cwd()));
        const receipt = await buildTaskCompletionReceipt(process.cwd(), config.taskDirectory, positional[0], {
            ...(options.get("--candidate") ? { candidate: options.get("--candidate") } : {}),
        });
        process.stdout.write(renderTaskCompletionReceipt(receipt));
        return 0;
    }
    catch (error) {
        console.error(error instanceof Error ? error.message : String(error));
        return 1;
    }
}
async function runOutcomeSubcommand(argv) {
    if (hasHelpFlag(argv)) {
        console.log("Usage: apk task outcome <task-id> --owner <agent-id> --result <qualified|rejected|inconclusive> --evidence <csv> [--summary <text>]");
        return 0;
    }
    const knownFlags = new Set(["--owner", "--result", "--evidence", "--summary"]);
    const options = new Map();
    const positional = [];
    for (let index = 0; index < argv.length; index += 1) {
        const arg = argv[index];
        if (knownFlags.has(arg)) {
            if (options.has(arg))
                throw new Error(`Repeated option ${arg}.`);
            const value = argv[++index];
            if (value === undefined || value.startsWith("-"))
                throw new Error(`${arg} requires a value.`);
            options.set(arg, value);
            continue;
        }
        if (arg.startsWith("-"))
            throw new Error(`Unknown option: ${arg}`);
        positional.push(arg);
    }
    if (positional.length !== 1)
        throw new Error("Usage: apk task outcome <task-id> --owner <agent-id> --result <qualified|rejected|inconclusive> --evidence <csv>");
    const owner = options.get("--owner");
    const result = options.get("--result");
    const evidence = options.get("--evidence");
    const summary = options.get("--summary");
    if (!owner || !result || !evidence)
        throw new Error("--owner, --result and --evidence are required.");
    if (!TASK_OUTCOMES.includes(result)) {
        throw new Error(`--result must be one of: ${TASK_OUTCOMES.join(", ")}.`);
    }
    if (summary !== undefined && (/[\r\n]/.test(summary) || summary.length > 1000)) {
        throw new Error("--summary must be single-line and at most 1000 characters.");
    }
    const rootDirectory = resolve(process.cwd());
    const config = await readAgenticConfigFile(rootDirectory);
    const record = await recordTaskOutcome({
        rootDirectory,
        taskDirectory: config.taskDirectory,
        taskId: positional[0],
        owner,
        outcome: result,
        evidenceIds: parseCsvFlag(evidence),
        ...(summary ? { summary } : {}),
    });
    console.log(`Recorded outcome: ${record.outcome} for task ${record.taskId}`);
    console.log(`Evidence: ${record.id}`);
    return 0;
}
export async function runTaskCommand(argv) {
    try {
        if (argv.length === 0) {
            console.error("Error: Usage: apk task <archive|deps|evidence|lock|policy|gate|amendment|epoch|dogfood|verify|create>");
            return 1;
        }
        const [subcommand, ...subArgs] = argv;
        if (subcommand === "--help" || subcommand === "-h") {
            console.log(TASK_HELP_TEXT);
            return 0;
        }
        if (subcommand === "archive") {
            return await runArchiveSubcommand(subArgs);
        }
        if (subcommand === "deps") {
            return await runDepsSubcommand(subArgs);
        }
        if (subcommand === "verify") {
            return await runVerifySubcommand(subArgs);
        }
        if (subcommand === "evidence") {
            return await runEvidenceSubcommand(subArgs);
        }
        if (subcommand === "lock") {
            return await runLockSubcommand(subArgs);
        }
        if (subcommand === "dogfood") {
            return await runDogfoodSubcommand(subArgs);
        }
        if (subcommand === "timeline")
            return await runTimelineSubcommand(subArgs);
        if (subcommand === "provenance") {
            return await runProvenanceSubcommand(subArgs);
        }
        if (subcommand === "policy") {
            return await runPolicySubcommand(subArgs);
        }
        if (subcommand === "gate") {
            return await runGateSubcommand(subArgs);
        }
        if (subcommand === "amendment") {
            return await runAmendmentSubcommand(subArgs);
        }
        if (subcommand === "epoch") {
            return await runEpochSubcommand(subArgs);
        }
        if (subcommand === "continuation")
            return await runContinuation(subArgs);
        if (subcommand === "decision") {
            return await runDecisionSubcommand(subArgs);
        }
        if (subcommand === "reconcile") {
            return await runReconcileSubcommand(subArgs);
        }
        if (subcommand === "recover") {
            return await runRecoverSubcommand(subArgs);
        }
        if (subcommand === "receipt") {
            return await runReceiptSubcommand(subArgs);
        }
        if (subcommand === "outcome") {
            return await runOutcomeSubcommand(subArgs);
        }
        if (subcommand === "create") {
            return await runCreateSubcommand(subArgs);
        }
        console.error(`Error: Unknown task subcommand: ${subcommand}`);
        return 1;
    }
    catch (error) {
        console.error(error instanceof Error ? error.message : String(error));
        return 1;
    }
}
