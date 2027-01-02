import { runUpgradeCommand } from "./commands/upgrade.js";
import { runAgentCommand } from "./commands/agent.js";
import { runAdoptCommand } from "./commands/adopt.js";
import { runAnalyticsCommand } from "./commands/analytics.js";
import { runAttentionCommand } from "./commands/attention.js";
import { collaborationVariants, runCollaborationCommand } from "./commands/collaboration.js";
import { runBacklogCommand } from "./commands/backlog.js";
import { runAuditCommand } from "./commands/audit.js";
import { runContextCommand } from "./commands/context.js";
import { runDoctorCommand } from "./commands/doctor.js";
import { runExecutionCommand } from "./commands/execution.js";
import { runExportCommand } from "./commands/export.js";
import { runInitCommand } from "./commands/init.js";
import { runLanguageCommand } from "./commands/language.js";
import { runLintCommand } from "./commands/lint.js";
import { runModeCommand } from "./commands/mode.js";
import { runNextTaskCommand } from "./commands/next-task.js";
import { runPromptCommand } from "./commands/prompt.js";
import { runProposalCommand } from "./commands/proposal.js";
import { runPerfCommand } from "./commands/perf.js";
import { runQualityCommand } from "./commands/quality.js";
import { runResourcesCommand } from "./commands/resources.js";
import { runSkillsCommand } from "./commands/skills.js";
import { runSuggestContextCommand } from "./commands/suggest-context.js";
import { runSyncCommand } from "./commands/sync.js";
import { runStatusCommand } from "./commands/status.js";
import { runTasksCommand } from "./commands/tasks.js";
import { runTaskCommand } from "./commands/task.js";
import { runTaskStateCommand } from "./commands/task-state.js";
import { runWorkCommand } from "./commands/work.js";
import { runWorkersCommand } from "./commands/workers.js";
import { runWorkspacesCommand } from "./commands/workspaces.js";
function simple(handler) {
    return (args) => handler(args);
}
function taskState(command) {
    return (args) => runTaskStateCommand(command, args);
}
/**
 * Canonical public command families, dispatch routes, and reference syntax.
 * Keep the docs synopsis block below in sync via the focused CLI reference test.
 */
export const PUBLIC_COMMANDS = [
    {
        command: "agent",
        summary: "Register and manage task agents.",
        handler: simple(runAgentCommand),
        variants: [
            { usage: "agent register --id <id> --platform <platform> --model <model> [--label <label>] [--developer <id>]", description: "register an agent in the repository-local registry." },
            { usage: "agent list", description: "list registered agents." },
            { usage: "agent migrate-logs [--remove-legacy]", description: "convert legacy analytics logs to sharded files." },
            { usage: "agent prompt --platform <platform>", description: "print compact setup instructions for a platform." },
        ],
    },
    {
        command: "adopt",
        summary: "Add APK files to an existing repository.",
        handler: simple(runAdoptCommand),
        variants: [{ usage: "adopt [directory] [--preview|--dry-run|--apply]", description: "add kit files and optionally preview/apply the explicit compatibility migration." }],
    },
    {
        command: "analytics",
        summary: "Summarize team agent analytics.",
        handler: simple(runAnalyticsCommand),
        variants: [{ usage: "analytics summary [--month YYYY-MM] [--write]", description: "summarize a month of agent activity, optionally writing the report." }],
    },
    {
        command: "attention",
        summary: "Show the bounded semantic attention queue.",
        handler: simple(runAttentionCommand),
        variants: [{ usage: "attention [--json]", description: "project task, gate, review, policy, and resource state without claiming live process facts." }],
    },
    {
        command: "audit",
        summary: "Write repository audit reports.",
        handler: simple(runAuditCommand),
        variants: [{ usage: "audit [directory]", description: "write lightweight kit/workflow and repository-readiness reports using static inspection." }],
    },
    {
        command: "backlog",
        summary: "Manage lightweight future-work backlog items.",
        handler: simple(runBacklogCommand),
        variants: [
            { usage: "backlog add --title <title> [--slug <slug>] [--status <status>] [--priority <text>] [--motivation <text>] [--why-not-now <text>] [--criteria <csv>] [--outcome <text>] [--references <csv>] [--json]", description: "create a Git-tracked Markdown backlog card without allocating a task id." },
            { usage: "backlog list [--status <idea|deferred|promoted|discarded>] [--json]", description: "list bounded backlog cards without reading executable task inventories." },
            { usage: "backlog show <slug> [--json]", description: "show one backlog card by its stable slug." },
            { usage: "backlog validate [--json]", description: "validate backlog cards and report duplicate identities or malformed Markdown." },
            { usage: "backlog promote <slug> --preview|--apply [task fields] [--lists-json <json>] [--confirm <criterion-id>] [--expect-criteria <fingerprint>] [--reason <text>] [--json]", description: "preview or explicitly promote one card through the canonical task creator; human-only criteria require operator-asserted confirmations bound to the previewed criteria revision." },
        ],
    },
    {
        command: "collaboration",
        summary: "Inspect explicitly shared project context offline.",
        handler: simple(runCollaborationCommand),
        variants: collaborationVariants,
    },
    {
        command: "block",
        summary: "Mark a task blocked.",
        handler: taskState("block"),
        variants: [{ usage: "block <task-id> --owner <agent-id> [--reason <text>]", description: "block a task with an optional reason." }],
    },
    {
        command: "cancel",
        summary: "Cancel a task.",
        handler: taskState("cancel"),
        variants: [{ usage: "cancel <task-id> --owner <agent-id> [--reason <text>]", description: "cancel a task with an optional reason." }],
    },
    {
        command: "claim",
        summary: "Claim a todo task for an agent.",
        handler: taskState("claim"),
        variants: [{ usage: "claim <task-id> --owner <agent-id>", description: "claim a todo task and capture its task baseline; conditional outcome prerequisites are rechecked at admission, and another doing/review task in the same checkout must be released first or work must use the coordinator `workspaces prepare` path." }],
    },
    {
        command: "context",
        summary: "Print task context files.",
        handler: simple(runContextCommand),
        variants: [{ usage: "context <task-id> [--level 1|2|3] [--budget <units>] [--section <heading>]", description: "select task context; budget units approximate tokens, section emits exact heading excerpts, and required files are never dropped." }],
    },
    {
        command: "done",
        summary: "Mark a task done when its gate passes.",
        handler: taskState("done"),
        variants: [{ usage: "done <task-id> --owner <agent-id>", description: "evaluate the completion gate and record completion evidence; there is no force bypass." }],
    },
    {
        command: "upgrade",
        summary: "Check a project before changing its APK pin.",
        handler: simple(runUpgradeCommand),
        variants: [{ usage: "upgrade check --json", description: "preview a target build against local contracts and installation metadata without writing." }],
    },
    {
        command: "doctor",
        summary: "Run read-only workflow health checks.",
        handler: simple(runDoctorCommand),
        variants: [{ usage: "doctor [--json]", description: "inspect local workflow health or use --json for a read-only installation identity report." }],
    },
    {
        command: "execution",
        summary: "Explain resource-aware execution routing.",
        handler: simple(runExecutionCommand),
        variants: [
            { usage: "execution explain <task-id> --role <planning|implementation|review|fix|documentation|triage|verification> [--profile <local|constrained|balanced|abundant>] [--resource <worker-id>] [--complexity <simple|medium|complex>] [--json]", description: "explain the effective route without starting a worker." },
            { usage: "execution calibrate [--json]", description: "emit a bounded calibration package." },
            { usage: "execution calibrate --recommendation <json> [--apply]", description: "validate an external recommendation and apply it only when requested." },
        ],
    },
    {
        command: "export",
        summary: "Write generated agent instruction files.",
        handler: simple(runExportCommand),
        variants: [
            { usage: "export [agent] [--force]", description: "export generated instructions; existing files are skipped unless forced." },
            { usage: "export --report-legacy", description: "report obsolete generated files without writing." },
            { usage: "export --cleanup-legacy", description: "remove only obsolete files whose content exactly matches a known APK rendering." },
        ],
    },
    {
        command: "help",
        summary: "Print the CLI reference.",
        handler: simple(async (args) => {
            if (args.includes("--help") || args.includes("-h")) {
                console.log(["Agentic Project Kit", "", "Usage:", "  apkit help", "", "Print the CLI reference."].join("\n"));
                return 0;
            }
            console.log(renderCliHelp());
            return 0;
        }),
        variants: [{ usage: "help", description: "print the same CLI reference as --help." }],
    },
    {
        command: "init",
        summary: "Create starter kit files in a repository.",
        handler: simple(runInitCommand),
        variants: [{ usage: "init [directory]", description: "create starter docs, config, task, ignore rules, and generated instructions." }],
    },
    {
        command: "language",
        summary: "Inspect or update the developer-local communication language.",
        handler: simple(runLanguageCommand),
        variants: [
            { usage: "language [show]", description: "show the resolved local language and its source." },
            { usage: "language set <tag>", description: "persist a short developer-local language tag." },
            { usage: "language reset", description: "remove the local preference and use the English fallback." },
        ],
    },
    {
        command: "lint",
        summary: "Validate task, path, policy, and generated-file contracts.",
        handler: simple(runLintCommand),
        variants: [{ usage: "lint [--json]", description: "run read-only contract lint; JSON output is stable for automation." }],
    },
    {
        command: "mode",
        summary: "Print or update the active operating mode.",
        handler: simple(runModeCommand),
        variants: [{ usage: "mode [mode]", description: "inspect or set the repository's current workflow mode." }],
    },
    {
        command: "next-task",
        summary: "Print the next actionable task.",
        handler: simple(runNextTaskCommand),
        variants: [{ usage: "next-task", description: "select a todo task whose dependencies are complete and whose conditional outcome requirements are proven." }],
    },
    {
        command: "perf",
        summary: "Profile observed APK and wrapped tooling locally.",
        handler: simple(runPerfCommand),
        variants: [
            { usage: "perf start --label <label>", description: "start an opt-in local performance session; APK invocations are recorded automatically." },
            { usage: "perf status", description: "show the active local performance session." },
            { usage: "perf stop", description: "stop the active local performance session." },
            { usage: "perf report [--json]", description: "report observed tooling wall, attribution, coverage, and Amdahl scenarios." },
            { usage: "perf exec --category <repo-tool|test|lint|typecheck|build|git> -- <command...>", description: "include one direct repository command in the active local performance session." },
        ],
    },
    {
        command: "prompt",
        summary: "Generate an agent-specific task prompt.",
        handler: simple(runPromptCommand),
        variants: [{ usage: "prompt <agent> --task <task-id> [--level 1|2|3] [--budget <units>] [--language <tag>]", description: "render bounded task context and an optional invocation-only language override." }],
    },
    {
        command: "proposal",
        summary: "Preserve document proposals without creating tasks.",
        handler: simple(runProposalCommand),
        variants: [
            { usage: "proposal add --title <title> [--slug <slug>] [--kind <kind>] [--summary <text>] [--context <text>] [--observations <text>] [--hypotheses <text>] [--direction <text>] [--evidence <text>] [--open-questions <text>] [--related-work <text>] [--related <csv>] [--json]", description: "create one Git-tracked proposal document; no git operation and no task are created." },
            { usage: "proposal list [--status <status>] [--kind <kind>] [--json]", description: "list bounded proposals without reading executable task inventories." },
            { usage: "proposal show <slug|id> [--json]", description: "show one proposal by stable id or slug." },
            { usage: "proposal validate [--json]", description: "validate proposal documents and report duplicate identities or malformed Markdown." },
            { usage: "proposal accept <slug|id> --actor <operator-id> --reason <text> [--expect-revision <sha256>] [--json]", description: "record an explicit operator acceptance bound to a verified proposal revision." },
            { usage: "proposal reject <slug|id> --actor <operator-id> --reason <text> [--expect-revision <sha256>] [--json]", description: "record an explicit operator rejection bound to a verified proposal revision." },
            { usage: "proposal supersede <slug|id> --by <successor-id> --actor <operator-id> --reason <text> [--expect-revision <sha256>] [--json]", description: "mark a proposal superseded with a traceable successor proposal." },
            { usage: "proposal link <slug|id> [--canonical <path>] [--backlog <slug>] [--expect-revision <sha256>] [--json]", description: "record a validated canonical-document or backlog link only when the destination already references the proposal." },
            { usage: "proposal commit <slug|id> [--message <text>] [--expect-revision <sha256>] [--json]", description: "commit exactly one validated proposal through an isolated Git index; never pushes or rewrites history." },
        ],
    },
    {
        command: "quality",
        summary: "Detect repository quality capabilities without running them.",
        handler: simple(runQualityCommand),
        variants: [{ usage: "quality detect [directory] [--json]", description: "read declared quality signals and evaluate explicit policy without executing project commands." }],
    },
    {
        command: "resources",
        summary: "Inspect the vendor-neutral worker/resource registry.",
        handler: simple(runResourcesCommand),
        variants: [
            { usage: "resources [--json]", description: "render configured model, harness, and worker records without probing providers." },
            { usage: "resources detect [--json]", description: "inventory local markers and declared capabilities without mutation." },
        ],
    },
    {
        command: "release",
        summary: "Release a task back to todo.",
        handler: taskState("release"),
        variants: [{ usage: "release <task-id> --owner <agent-id>", description: "release a task owned by the registered agent." }],
    },
    {
        command: "review",
        summary: "Move a task to review or record independent review evidence.",
        handler: taskState("review"),
        variants: [
            { usage: "review <task-id> --owner <agent-id>", description: "move the implementation task to review." },
            { usage: "review <task-id> --reviewer <reviewer-id> --prompt", description: "prepare a revision-bound review session and print its review run ID." },
            { usage: "review <task-id> --reviewer <reviewer-id> --review-run <review-run-id> --result <pass|changes_requested|fail> [--finding <text> | --findings-json <json>] [--implementation-run <run-id>]", description: "record the prepared review outcome; reviewer must be registered and separate from the owner. On a pass every optional finding must be one line starting with `advisory: `; report defects as changes_requested with a finding." },
        ],
    },
    {
        command: "skills",
        summary: "List, inspect, and materialize packaged APK skills.",
        handler: simple(runSkillsCommand),
        variants: [
            { usage: "skills list [--json]", description: "list packaged skills and their canonical source/destination paths." },
            { usage: "skills show <skill> [--json]", description: "show one packaged skill without writing project files." },
            { usage: "skills materialize <skill> [--apply] [--force] [--json]", description: "preview or explicitly materialize one skill under `.agents/skills/<skill>/SKILL.md`; force is required for conflicts." },
        ],
    },
    {
        command: "status",
        summary: "Print compact workflow status.",
        handler: simple(runStatusCommand),
        variants: [{ usage: "status [--detail|--json]", description: "show task and gate state; detail adds bounded evidence/provenance diagnostics, json emits a machine-readable projection, without writing files." }],
    },
    {
        command: "suggest-context",
        summary: "Suggest context files using local deterministic heuristics.",
        handler: simple(runSuggestContextCommand),
        variants: [{ usage: "suggest-context \"<task description>\" [--limit <n>]", description: "rank context candidates from repository paths and task signals; suggestions are not guaranteed impact analysis." }],
    },
    {
        command: "sync",
        summary: "Check or update generated agent instruction files.",
        handler: simple(runSyncCommand),
        variants: [{ usage: "sync [agent] [--write]", description: "check generated files by default; write missing or stale files only with `--write`." }],
    },
    {
        command: "task",
        summary: "Inspect, create, and verify task contracts.",
        handler: simple(runTaskCommand),
        variants: [
            { usage: "task archive <task-id> [--preview|--apply]", description: "preview or archive a done or canceled task with literal-reference safety checks." },
            { usage: "task archive --all [--preview|--apply]", description: "preview or archive all eligible terminal tasks, skipping unsafe moves with reasons." },
            { usage: "task deps <task-id>", description: "inspect prerequisites, dependents, graph problems, and conditional outcome requirements with observed versus required results." },
            { usage: "task evidence <task-id>", description: "list bounded evidence references and subject identities, including explicit outcome records and their accepted evidence ids." },
            { usage: "task lock status [--kind <task|evidence>] [--json]", description: "inspect task/evidence lock ownership and liveness." },
            { usage: "task lock recover --kind <task|evidence> [--force]", description: "recover a confirmed-dead lock; uncertain metadata requires `--force` and independent operator inspection." },
            { usage: "task policy <task-id>", description: "resolve requirements and show blockers without changing task state." },
            { usage: "task outcome <task-id> --owner <agent-id> --result <qualified|rejected|inconclusive> --evidence <csv> [--summary <text>]", description: "record a candidate-bound outcome for a task that declares an Outcome section." },
            { usage: "task receipt <task-id> [--candidate <full-sha>]", description: "print a minimal versioned candidate-bound completion receipt to stdout; allowlisted fields only, no journals written." },
            { usage: "task receipt check <file> --rev <revision> --identity <identity> [--branch <local-ref>] [--json]", description: "check an exported receipt against an explicit local revision and independently supplied build identity; reports changed digest, missing source, stale review and unavailable proof." },
            { usage: "task gate <task-id> [--json]", description: "preview completion blockers for the current candidate; --json emits the versioned apk-task-gate-v1 projection with candidate identity, verification, review verdict, evidence IDs, blockers, and next role without changing text defaults or exit codes. A null next role never means the task is done." },
            { usage: "task continuation <task-id> [--authorize --actor <human-owner> --owner <recorder> --approval-ref <ref> --reason <text> --expect <digest> --exclusive-build <id>]", description: "inspect or record one explicit human-authorized repair and independent review after ten objections. Confirm exclusive use of a compatible build by all readers and writers before activation." },
            { usage: "task decision <task-id> --actor <human-id> --result <accept-current|accept-attribution|grant-review-passes|changes-required|cancel> --reason <text> [--passes <1-2>] [--commits <sha,sha,...>] [--owner <agent-id>]", description: "record an operator-asserted, candidate-bound decision; attribution approval requires explicit commit SHAs and has no generic force bypass." },
            { usage: "task reconcile <task-id> --base <ref> --head <ref> --actor <human-id> --reason <text> [--operator-confirm] [--apply] [--json]", description: "validate and record an explicit linear historical implementation range for already-integrated work without fabricating a claim; fresh verification and independent review remain required." },
            { usage: "task recover <task-id> [--from-owner <agent-id>] [--to-owner <agent-id>] [--keep-run-id <run-id>] [--actor <human-id>] [--reason <text>] [--apply] [--json]", description: "inspect a stale claim read-only, then explicitly release or transfer ownership with an operator audit record; missing processes alone never authorize recovery. --keep-run-id --apply classifies duplicate completion records left by a crashed done transition, keeping the named run; inspection never classifies." },
            { usage: "task timeline <task-id> [--json]", description: "show recorded task milestones and overlapping local verification time." },
            { usage: "task provenance <task-id> [--json]", description: "reconstruct bounded runs, commits, scope, evidence freshness, and completion provenance." },
            { usage: "task dogfood start <task-id> --owner <agent-id> --tool <tool> --scenario <text> [--session <id>] [--started-at <ISO timestamp>]", description: "create a bounded dogfooding prompt/session." },
            { usage: "task dogfood result <task-id> --owner <agent-id> --session <session-id> --outcome <pass|fail> [--ended-at <ISO timestamp>] [--failures <csv>] [--retries <n>] [--observations <csv>] [--issues <csv>] [--metrics-json <json>]", description: "record an immutable bounded observation for that session." },
            { usage: "task verify <task-id> --expect-plan <plan-id> --owner <agent-id> [--resume] [--profile <profile|all>]", description: "compare the current verification plan before starting normal verification." },
            { usage: "task verify <task-id> --plan --owner <agent-id> [--resume] [--profile <profile|all>] [--output-log <path>] [--json]", description: "preview check selection and current evidence without starting or settling a run." },
            { usage: "task verify <task-id> [--check-files-only] [--profile <profile|all>] [--owner <agent-id>] [--resume] [--command-timeout-ms <ms>] [--max-output-bytes <bytes>] [--output-log <path>]", description: "check task file scope, run eligible checks with bounded timeout/output handling, and append candidate-bound evidence." },
            { usage: "task verify <task-id> --record --owner <agent-id> --check <check-id> --result <pass|fail> --evidence <reference> [--summary <text>]", description: "record an externally observed manual/live result for a declared check." },
            { usage: "task create --title <title> --scope <csv> --allowed <csv> [--type <name>|--template <name>] [--mode <mode>] [--lane <lane>] [--risk <risk>] [--context <csv>] [--forbidden <csv>] [--depends <csv>] [--parallel] [--tags <csv>] [--verification <csv>] [--verification-json <json>] [--lists-json <json>] [--goal <text>] [--steps <csv>] [--acceptance <csv>] [--docs <csv>] [--notes <csv>] [--assumptions <csv>] [--invariants <csv>] [--required-evidence <csv>] [--review-questions <csv>] [--counterexample-searches <csv>] [--outcome <qualified|rejected|inconclusive>]", description: "generate a validated task file. Supply each option once. Explicit values override typed template defaults." },
        ],
    },
    {
        command: "tasks",
        summary: "List tasks in compact form.",
        handler: simple(runTasksCommand),
        variants: [
            { usage: "tasks [--all] [--state <state>] [--owner <agent-id>] [--json]", description: "list active tasks or filter the complete lifecycle set; json emits a machine-readable projection." },
            { usage: "tasks inspect <--all|--ids ids> [--include <deps,policy,context>] [--level 1|2|3] [--open] [--json]", description: "read one versioned JSON snapshot of task summaries, dependencies, policy and context paths." },
            { usage: "tasks compare --ref <local-ref> --expect <full-commit> --ref <local-ref> --expect <full-commit> [--json]", description: "compare task identities, contract hashes, states, dependencies, project and declared APK pin across explicitly selected local refs pinned to full commits; read-only and never fetches." },
        ],
    },
    {
        command: "work",
        summary: "Issue a worker handoff or record its result.",
        handler: simple(runWorkCommand),
        variants: [
            { usage: "work <task-id> --owner <agent-id> --target <agent> [--resource <worker-id>] [--role implement|review|fix|verify] [--level 1|2|3|auto] [--budget <units>] [--expect-input <digest>] [--write-session] [--json]", description: "claim or continue a task and persist an `apk-worker-v1` package; conditional outcome admission is checked before issuance and this does not launch an agent." },
            { usage: "work preview <task-id> --owner <agent-id> --target <agent> [--resource <worker-id>] [--role implement|review|fix|verify] [--level 1|2|3|auto] [--budget <units>] [--json]", description: "inspect worker inputs, costs, outputs and a digest without claiming or issuing a session." },
            { usage: "work result <task-id> --owner <agent-id> --run-id <run-id> --role <implement|review|fix|verify> --status <completed|failed|changes_requested> [--commit-id <sha>] [--diff-id <id>] [--evidence-json <json>] [--finding <text> | --findings-json <json>] [--reason <text>] [--json]", description: "submit a result for the exact activated worker run; results do not replace canonical verification or review evidence. A completed review pass requires each optional finding and reason to be one line starting with `advisory: `; report defects as changes_requested with a reason." },
            { usage: "work result <task-id> --owner <agent-id> --result-json <json> [--json]", description: "submit the complete JSON-compatible result instead of individual result fields; never combine it with conflicting or duplicate result options." },
        ],
    },
    {
        command: "workers",
        summary: "Show declared workers and semantic capacity state.",
        handler: simple(runWorkersCommand),
        variants: [{ usage: "workers [--json]", description: "project declared availability/capacity and canonical issued sessions; does not claim live process state." }],
    },
    {
        command: "workspaces",
        summary: "Manage optional isolated Git worktrees.",
        handler: simple(runWorkspacesCommand),
        variants: [
            { usage: "workspaces plan [--task <task-id>] [--intent <intent>] [--topic <topic>] [--target <branch>] [--branch <name>] [--baseline <ref>] [--json]", description: "preview local branch intent, baseline and target without reserving or writing." },
            { usage: "workspaces create --task <task-id> --owner <agent-id> [--resource <worker-id>] [--run <run-id>] [--branch <name>] [--name <dir>] [--baseline <ref>] [--intent task|hotfix] [--target <branch>] [--expect-plan <plan-id>] [--json]", description: "create a worktree after validating task/run/resource binding and path ownership; returns the usable checkout path." },
            { usage: "workspaces prepare --task <task-id> --owner <agent-id> [--branch <name>] [--name <dir>] [--baseline <ref>] [--intent task|hotfix] [--target <branch>] [--expect-plan <plan-id>] [--json]", description: "one-step coordinator prepare: reserve, create the canonical worktree, claim and return the exact cwd." },
            { usage: "workspaces list [--json]", description: "list bounded APK-managed workspace state." },
            { usage: "workspaces status [--json]", description: "inspect one or all managed workspace states." },
            { usage: "workspaces inventory [--json] [--paths]", description: "read-only view of native Git common-store worktree registrations and proved APK ownership." },
            { usage: "workspaces adopt <workspace-id> --task <task-id> --owner <agent-id> --actor <operator-id> [--authorization <sha256>] [--apply] [--json]", description: "preview or register exact in-base ownership only with independently verifiable operator proof." },
            { usage: "workspaces cleanup <workspace-id> [--apply [--rollback] [--expect-proof <digest>]] [--target <local-branch>] [--json]", description: "read-only preview by default; apply removes only an integrated, settled APK-owned worktree, or resumes a pending removal; --rollback abandons a pending removal while the original checkout is intact." },
        ],
    },
];
const commandMap = new Map(PUBLIC_COMMANDS.map((entry) => [entry.command, entry.handler]));
if (commandMap.size !== PUBLIC_COMMANDS.length) {
    throw new Error("CLI command registry contains duplicate dispatch routes.");
}
export async function dispatchPublicCommand(command, args) {
    const handler = commandMap.get(command);
    return handler ? handler(args, command) : undefined;
}
export function renderCliHelp() {
    const usage = PUBLIC_COMMANDS.flatMap((entry) => entry.variants.map((variant) => `  apkit ${variant.usage}`));
    const commands = PUBLIC_COMMANDS.map((entry) => `  ${entry.command}  ${entry.summary}`);
    return [
        "Agentic Project Kit",
        "",
        "Command: apkit",
        "Aliases: apk, agentic-project-kit",
        "",
        "Usage:",
        ...usage,
        "",
        "Commands:",
        ...commands,
        "",
        "Global options:",
        "  --version  Print the installed APK package version.",
        "",
        "Compatibility notes:",
        "  Worker v1 review migration (after v0.6.6): historical records remain readable.",
        "  On a pass each optional finding or reason must be one line starting with 'advisory: '.",
        "  Report defects as changes_requested with a reason; never relabel a blocker as advisory.",
        "  Versioned gate JSON is available as apk-task-gate-v1 when supported; a null next role never marks a task done.",
    ].join("\n");
}
export const CLI_REFERENCE_START = "<!-- BEGIN GENERATED CLI COMMAND REFERENCE -->";
export const CLI_REFERENCE_END = "<!-- END GENERATED CLI COMMAND REFERENCE -->";
export function renderCliReferenceSection() {
    const entries = PUBLIC_COMMANDS.flatMap((command) => command.variants.map((variant) => `- \`apkit ${variant.usage}\` - ${variant.description}`));
    return [CLI_REFERENCE_START, ...entries, CLI_REFERENCE_END].join("\n");
}
export function validateCliReference(markdown) {
    const start = markdown.indexOf(CLI_REFERENCE_START);
    const end = markdown.indexOf(CLI_REFERENCE_END);
    if (start === -1 || end === -1 || end < start || markdown.indexOf(CLI_REFERENCE_START, start + 1) !== -1 || markdown.indexOf(CLI_REFERENCE_END, end + 1) !== -1) {
        return ["CLI command reference markers are missing, duplicated, or out of order."];
    }
    const actual = markdown.slice(start, end + CLI_REFERENCE_END.length);
    return actual === renderCliReferenceSection() ? [] : ["CLI command reference is missing or stale; update the generated command reference block from the CLI registry."];
}
