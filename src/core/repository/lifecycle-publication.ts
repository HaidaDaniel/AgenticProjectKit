import { AsyncLocalStorage } from "node:async_hooks";
import { constants } from "node:fs";
import { open, realpath, stat } from "node:fs/promises";
import { resolve } from "node:path";

import { resolveContainedRepositoryPath } from "../config/paths.js";
import { withPerfSpan } from "../perf/index.js";
import { withLocalMutationLock } from "../tasks/lock.js";
import { resolveReservationContext } from "../workspaces/reservations.js";

import { readLifecycleRemovalIntent, requireLifecycleWriterProtocol, type LifecycleRemovalIntent } from "./lifecycle-removal.js";

type Admission = {
  root: string;
  dev: bigint;
  ino: bigint;
  context: Awaited<ReturnType<typeof resolveReservationContext>>;
  active: boolean;
};

const currentAdmission = new AsyncLocalStorage<Admission>();
const currentPublication = new AsyncLocalStorage<{ root: string; active: boolean }>();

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
    const admission = { root, dev, ino, context, active: true };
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
  const { root, dev, ino, context } = admission;
  const current = await stat(root, { bigint: true }).catch(() => undefined);
  if (!current || current.dev !== dev || current.ino !== ino) {
    throw new Error("Checkout generation changed or was removed before lifecycle publication.");
  }
  const currentContext = await resolveReservationContext(root);
  if (currentContext?.commonId !== context?.commonId) {
    throw new Error("Checkout common directory changed before lifecycle publication.");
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
    throw new Error(`This checkout is being removed as workspace ${pending.workspaceId}; lifecycle writes here are fenced. Inspect with \`apk workspaces list\` and finish or roll back that cleanup.`);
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
    }, async () => {
      await assertAdmission(admission);
      await assertRemovalScope(admission, resumableRemoval);
      const publication = { root, active: true };
      try {
        return await withPerfSpan("apk-internal", "lifecycle-publication-hold", () => currentPublication.run(publication, publish));
      } finally {
        publication.active = false;
      }
    }));
  });
}
