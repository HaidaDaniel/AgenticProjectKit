import { BACKLOG_LIMITS, normalizeBacklogSlug, parseBacklogMarkdown } from "../backlog/index.js";
import { PROPOSAL_LIMITS, normalizeProposalSlug, parseProposalMarkdown, proposalDirectoryRelative } from "../proposals/index.js";
import { CollaborationError, directoryEntries, pinnedRef, readBlobs, requireValid } from "./git.js";
export function discoverKnowledge(root, config, ref, expected, query, id) {
    requireValid(!(id && query) && (!query || query.length <= 200) && (!id || id.length <= 128), "Use one bounded search term or one ID.");
    const { git, rootTree, source, checkTip } = pinnedRef(root, ref, expected);
    const directories = [
        { name: config.taskDirectory.replace(/\/+$/, "") + "/backlog", kind: "backlog", limit: BACKLOG_LIMITS.bytesPerCard },
        { name: proposalDirectoryRelative(config.docsDirectory), kind: "proposal", limit: PROPOSAL_LIMITS.bytesPerProposal },
    ];
    const entries = directories.flatMap(({ name, kind, limit }) => directoryEntries(git, rootTree, name).map(entry => {
        const filename = entry.path.slice(name.length + 1);
        requireValid(/^[a-z0-9-]+\.md$/.test(filename) && entry.bytes <= limit, "Unsupported card filename or size.");
        return { ...entry, kind, slug: filename.slice(0, -3) };
    }));
    const texts = readBlobs(git, entries);
    const seen = new Set();
    const proposals = new Set();
    const successors = new Set();
    const cards = entries.map(({ kind, slug, path, oid }, i) => {
        let card;
        try {
            card = kind === "backlog"
                ? parseBacklogMarkdown(texts[i], normalizeBacklogSlug(slug), path)
                : parseProposalMarkdown(texts[i], normalizeProposalSlug(slug), path);
        }
        catch {
            throw new CollaborationError(`Invalid ${kind} card at ${path}.`);
        }
        requireValid(!seen.has(card.id), "Duplicate knowledge ID. Resolve the conflict before reading.");
        seen.add(card.id);
        if ("decisions" in card) {
            proposals.add(card.id);
            if (card.supersededBy)
                successors.add(card.supersededBy);
            for (const decision of card.decisions)
                if (decision.successor)
                    successors.add(decision.successor);
        }
        return { id: card.id, kind, path, blob: oid, title: card.title.slice(0, 240), status: card.status,
            ...("supersededBy" in card ? { supersededBy: card.supersededBy } : {}),
            ...(id === card.id ? { markdown: texts[i] } : {}) };
    });
    for (const id of successors)
        requireValid(proposals.has(id), "Missing successor proposal.");
    const term = query?.toLowerCase();
    const items = cards.filter((card, i) => id ? card.id === id :
        !term || card.path.toLowerCase().includes(term) || texts[i].toLowerCase().includes(term));
    requireValid(!id || items.length === 1, "No card with that ID at this revision.");
    checkTip();
    return { protocol: "apk-knowledge-v1", advisory: true, source, scanned: cards.length, items };
}
