/** Supported ESM surface. Keep CLI dispatch, lifecycle writers and mutable
 * registries private. No project is selected during module evaluation. */
export { inspectTasks, TASK_INSPECT_PROTOCOL } from "../core/tasks/inspect.js";
export { resolveTaskPolicy } from "../core/tasks/policy.js";
export {
  parseTaskMarkdown, renderTaskMarkdown,
  findTaskPathContractOverlaps, renderTaskPathContractOverlap,
} from "../core/tasks/index.js";
export { previewWork, WORK_PREVIEW_PROTOCOL } from "../core/work/index.js";
