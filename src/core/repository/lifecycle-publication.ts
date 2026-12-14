import { AsyncLocalStorage } from "node:async_hooks";
import { constants } from "node:fs";
import { lstat, open, realpath, stat } from "node:fs/promises";
import { join, resolve } from "node:path";

import { resolveContainedRepositoryPath } from "../config/paths.js";
import { observedExecFile, withPerfSpan } from "../perf/index.js";
import { withLocalMutationLock } from "../tasks/lock.js";
import { resolveReservationContext } from "../workspaces/reservations.js";

import { readLifecycleRemovalIntent, requireLifecycleWriterProtocol, type LifecycleRemovalIntent } from "./lifecycle-removal.js";

import { lifecycleGitArgs, lifecycleGitEnvironment, rejectGitAuthorityOverrides } from "./lifecycle-sources.js";

type Admission = {
  root: string;
  dev: bigint;
  ino: bigint;
  context: Awaited<ReturnType<typeof resolveReservationContext>>;
  gitWitness: ReadonlyMap<string, string>;
  active: boolean;
};

const currentAdmission = new AsyncLocalStorage<Admission>();
const currentPublication = new AsyncLocalStorage<{ root: string; active: boolean }>();

async function gitAuthorityVersion(path: string): Promise<string> {
  const info = await lstat(path, { bigint: true }).catch((error: unknown) => {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw error;
  });
  if (!info) return "missing";
  const identity = [info.dev, info.ino, info.mode];
  return (info.isDirectory() ? identity : [...identity, info.size, info.mtimeNs, info.ctimeNs]).join(":");
}

async function checkoutGitDirectory(root: string): Promise<string> {
  const { stdout } = await observedExecFile("git", lifecycleGitArgs(["rev-parse", "--absolute-git-dir"]), {
    cwd: root, env: lifecycleGitEnvironment(), windowsHide: true, maxBuffer: 64 * 1024,
  });
  return realpath(stdout.replace(/\r?\n$/, ""));
}

/** Pin the checkout generation without holding a mutation lock. */
export async function withLifecycleAdmission<T>(rootDirectory: string, run: () => Promise<T>): Promise<T> {
  const root = resolve(rootDirectory);
  const inherited = currentAdmission.getStore();
  if (inherited?.active && inherited.root === root) return run();
  const checkout = await open(root, constants.O_RDONLY | (constants.O_DIRECTORY ?? 0)).catch(() => {
    throw new Error("Checkout generation is unavailable for lifecycle publication.");
  });
  try {
    const { dev, ino } = await checkout.stat({ bigint: true });
    const context = await resolveReservationContext(root);
    const gitWitness = new Map<string, string>();
    if (context) {
      const admin = await checkoutGitDirectory(root);
      const paths = new Set([
        join(root, ".git"), admin, join(admin, "commondir"), join(admin, "gitdir"),
        join(admin, "config.worktree"), context.commonDir, join(context.commonDir, "config"),
      ]);
      for (const path of paths) gitWitness.set(path, await gitAuthorityVersion(path));
      const current = await resolveReservationContext(root);
      if (current?.commonId !== context.commonId || await checkoutGitDirectory(root) !== admin) {
        throw new Error("Checkout common directory changed before lifecycle publication.");
      }
    }
    const admission = { root, dev, ino, context, gitWitness, active: true };
    await assertAdmission(admission);
    try {
      return await currentAdmission.run(admission, run);
    } finally {
      admission.active = false;
    }
  } finally {
    await checkout.close();
  }
}

async function assertAdmission(admission: Admission): Promise<void> {
  const { root, dev, ino, context, gitWitness } = admission;
  rejectGitAuthorityOverrides();
  const current = await stat(root, { bigint: true }).catch(() => undefined);
  if (!current || current.dev !== dev || current.ino !== ino) {
    throw new Error("Checkout generation changed or was removed before lifecycle publication.");
  }
  if (!context && await resolveReservationContext(root)) {
    throw new Error("Checkout common directory changed before lifecycle publication.");
  }
  for (const [path, version] of gitWitness) {
    if (await gitAuthorityVersion(path) !== version) throw new Error("Checkout Git authority changed before lifecycle publication.");
  }
}

function targetsCheckout(intent: LifecycleRemovalIntent, admission: Admission, real: string): boolean {
  return intent.worktreePath === real || intent.generation === `${admission.dev}:${admission.ino}`;
}

async function assertRemovalScope(admission: Admission, resumableRemoval?: string): Promise<void> {
  const common = admission.context!.commonDir;
  await requireLifecycleWriterProtocol(common);
  const pending = await readLifecycleRemovalIntent(common);
  if (!pending || pending.workspaceId === resumableRemoval) return;
  const real = await realpath(admission.root).catch(() => admission.root);
  if (targetsCheckout(pending, admission, real)) {
    throw new Error(`This checkout is being removed as workspace ${pending.workspaceId}; lifecycle writes here are fenced. Inspect with \`apk workspaces list\` for the current recovery state.`);
  }
}

/**
 * Admit a checkout-local operation (one that already holds the checkout's task
 * lock) without the repository-wide publication lock. Removal seals a checkout
 * while holding that same task lock, so an admitted operation either finished
 * before the seal or observes it here.
 */
export async function withLifecycleCheckoutAdmission<T>(rootDirectory: string, run: () => Promise<T>): Promise<T> {
  return withLifecycleAdmission(rootDirectory, async () => {
    const admission = currentAdmission.getStore()!;
    await assertAdmission(admission);
    if (admission.context) await assertRemovalScope(admission);
    return run();
  });
}

/**
 * Serialize one short publication (an append or record write) against the
 * removal seal. Callers must not run Gate, history analysis, hashing, native
 * Git or waits for other lock domains inside `publish`.
 */
export async function withLifecyclePublication<T>(
  rootDirectory: string,
  command: string,
  publish: () => Promise<T>,
  resumableRemoval?: string,
): Promise<T> {
  const root = resolve(rootDirectory);
  const held = currentPublication.getStore();
  if (held?.active) {
    if (held.root !== root) throw new Error("Cross-checkout lifecycle publication requires a separate admission.");
    return publish();
  }
  return withLifecycleAdmission(root, async () => {
    const admission = currentAdmission.getStore()!;
    if (!admission.context) {
      await assertAdmission(admission);
      return publish();
    }
    const path = await resolveContainedRepositoryPath(admission.context.commonDir, "apk-lifecycle-publication.lock", "file");
    // Opt-in perf spans: the outer span is wait plus hold, the inner one hold.
    return withPerfSpan("apk-internal", "lifecycle-publication", () => withLocalMutationLock({
      path,
      kind: "lifecycle-publication",
      command,
      timeoutMs: 5_000,
      retryMs: 10,
    }, () => withPerfSpan("apk-internal", "lifecycle-publication-hold", async () => {
      await assertAdmission(admission);
      await assertRemovalScope(admission, resumableRemoval);
      const publication = { root, active: true };
      try {
        return await currentPublication.run(publication, publish);
      } finally {
        publication.active = false;
      }
    })));
  });
}
