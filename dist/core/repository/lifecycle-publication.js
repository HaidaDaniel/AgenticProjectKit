import { AsyncLocalStorage } from "node:async_hooks";
import { constants } from "node:fs";
import { open, stat } from "node:fs/promises";
import { resolve } from "node:path";
import { resolveContainedRepositoryPath } from "../config/paths.js";
import { withLocalMutationLock } from "../tasks/lock.js";
import { resolveReservationContext } from "../workspaces/reservations.js";
const currentPublication = new AsyncLocalStorage();
/**
 * Serialize short publication against workspace removal. An open directory
 * handle pins the original native checkout identity while a writer waits.
 * Recreating the same path cannot redirect the waiting publication.
 */
export async function withLifecyclePublication(rootDirectory, command, publish) {
    const root = resolve(rootDirectory);
    const held = currentPublication.getStore();
    if (held?.active) {
        if (held.root !== root)
            throw new Error("Cross-checkout lifecycle publication requires a separate admission.");
        return publish();
    }
    const checkout = await open(root, constants.O_RDONLY | (constants.O_DIRECTORY ?? 0)).catch(() => {
        throw new Error("Checkout generation is unavailable for lifecycle publication.");
    });
    try {
        const original = await checkout.stat({ bigint: true });
        const context = await resolveReservationContext(root);
        if (!context)
            return await publish();
        const path = await resolveContainedRepositoryPath(context.commonDir, "apk-lifecycle-publication.lock", "file");
        return await withLocalMutationLock({
            path,
            kind: "lifecycle-publication",
            command,
            timeoutMs: 5_000,
            retryMs: 10,
        }, async () => {
            const current = await stat(root, { bigint: true }).catch(() => undefined);
            if (!current || current.dev !== original.dev || current.ino !== original.ino) {
                throw new Error("Checkout generation changed or was removed before lifecycle publication.");
            }
            const currentContext = await resolveReservationContext(root);
            if (currentContext?.commonId !== context.commonId) {
                throw new Error("Checkout common directory changed before lifecycle publication.");
            }
            const publication = { root, active: true };
            try {
                return await currentPublication.run(publication, publish);
            }
            finally {
                publication.active = false;
            }
        });
    }
    finally {
        await checkout.close();
    }
}
