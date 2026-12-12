import { AsyncLocalStorage } from "node:async_hooks";
import { constants } from "node:fs";
import { open, stat } from "node:fs/promises";
import { resolve } from "node:path";

import { resolveContainedRepositoryPath } from "../config/paths.js";
import { withLocalMutationLock } from "../tasks/lock.js";
import { resolveReservationContext } from "../workspaces/reservations.js";

import { readLifecycleRemovalIntent, requireLifecycleWriterProtocol } from "./lifecycle-removal.js";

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

/** Serialize a short publication against workspace removal. */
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
    return withLocalMutationLock({
      path,
      kind: "lifecycle-publication",
      command,
      timeoutMs: 5_000,
      retryMs: 10,
    }, async () => {
      await assertAdmission(admission);
      await requireLifecycleWriterProtocol(admission.context!.commonDir);
      const pending = await readLifecycleRemovalIntent(admission.context!.commonDir);
      if (pending && pending.workspaceId !== resumableRemoval) {
        throw new Error(`Lifecycle publication is sealed by pending removal intent ${pending.workspaceId}; retry that workspace cleanup first.`);
      }
      const publication = { root, active: true };
      try {
        return await currentPublication.run(publication, publish);
      } finally {
        publication.active = false;
      }
    });
  });
}
