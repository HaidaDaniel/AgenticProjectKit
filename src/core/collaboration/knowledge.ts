import { BACKLOG_LIMITS, normalizeBacklogSlug, parseBacklogMarkdown } from "../backlog/index.js";
import { PROPOSAL_LIMITS, normalizeProposalSlug, parseProposalMarkdown, proposalDirectoryRelative } from "../proposals/index.js";
import { COLLABORATION_BLOB_LIMIT, COLLABORATION_BYTE_LIMIT, CollaborationError, directoryEntries, inspectDirectoryEntries, pinnedRef, readBlobs, requireValid } from "./git.js";

export function discoverKnowledge(root: string, config: { taskDirectory: string; docsDirectory: string },
  ref: string, expected: string, query?: string, id?: string) {
  requireValid(!(id && query) && (!query || query.length <= 200) && (!id || id.length <= 128),
    "Use one bounded search term or one ID.");
  const { git, rootTree, source, checkTip } = pinnedRef(root, ref, expected);
  const directories = [
    { name: config.taskDirectory.replace(/\/+$/, "") + "/backlog", kind: "backlog", limit: BACKLOG_LIMITS.bytesPerCard },
    { name: proposalDirectoryRelative(config.docsDirectory), kind: "proposal", limit: PROPOSAL_LIMITS.bytesPerProposal },
  ];
  const entries = directories.flatMap(({ name, kind, limit }) =>
    directoryEntries(git, rootTree, name).map(entry => {
      const filename = entry.path.slice(name.length + 1);
      requireValid(/^[a-z0-9-]+\.md$/.test(filename) && entry.bytes <= limit, "Unsupported card filename or size.");
      return { ...entry, kind, slug: filename.slice(0, -3) };
    }));
  const texts = readBlobs(git, entries);
  const seen = new Set<string>();
  const proposals = new Set<string>();
  const successors = new Set<string>();
  const cards = entries.map(({ kind, slug, path, oid }, i) => {
    let card;
    try {
      card = kind === "backlog"
        ? parseBacklogMarkdown(texts[i], normalizeBacklogSlug(slug), path)
        : parseProposalMarkdown(texts[i], normalizeProposalSlug(slug), path);
    } catch {
      throw new CollaborationError(`Invalid ${kind} card at ${path}.`);
    }
    requireValid(!seen.has(card.id), "Duplicate knowledge ID. Resolve the conflict before reading.");
    seen.add(card.id);
    if ("decisions" in card) {
      proposals.add(card.id);
      if (card.supersededBy) successors.add(card.supersededBy);
      for (const decision of card.decisions) if (decision.successor) successors.add(decision.successor);
    }
    return { id: card.id, kind, path, blob: oid, title: card.title.slice(0, 240), status: card.status,
      ...("supersededBy" in card ? { supersededBy: card.supersededBy } : {}),
      ...(id === card.id ? { markdown: texts[i] } : {}) };
  });
  for (const id of successors) requireValid(proposals.has(id), "Missing successor proposal.");
  const term = query?.toLowerCase();
  const items = cards.filter((card, i) => id ? card.id === id :
    !term || card.path.toLowerCase().includes(term) || texts[i].toLowerCase().includes(term));
  requireValid(!id || items.length === 1, "No card with that ID at this revision.");
  checkTip();
  return { protocol: "apk-knowledge-v1", advisory: true, source, scanned: cards.length, items };
}


const KNOWLEDGE_VALIDATION_DIAGNOSTIC_LIMIT = 32;

export interface KnowledgeValidationDiagnostic {
  code: string;
  path: string;
  reason: string;
}

export interface KnowledgeValidationResult {
  protocol: "apk-knowledge-validation-v1";
  advisory: true;
  state: "empty" | "valid" | "incompatible" | "incomplete";
  source: ReturnType<typeof pinnedRef>["source"];
  counts: { backlog: number; proposal: number; scanned: number };
  diagnostics: KnowledgeValidationDiagnostic[];
  remedy: string;
  limits: { cards: number; bytes: number; bytesPerBacklogCard: number; bytesPerProposal: number };
}

function boundedDiagnosticPath(path: string): string {
  return path.length > 240 ? `${path.slice(0, 239)}…` : path;
}

function boundedReason(reason: string): string {
  return reason.length > 240 ? `${reason.slice(0, 239)}…` : reason;
}

/**
 * Read-only preflight using the same traversal and collection limits as
 * discoverKnowledge. It never returns card bodies or a partial index and
 * never converts or publishes project documents.
 */
export function validateKnowledge(
  root: string,
  config: { taskDirectory: string; docsDirectory: string },
  ref: string,
  expected: string,
): KnowledgeValidationResult {
  const { git, rootTree, source, checkTip } = pinnedRef(root, ref, expected);
  const directories = [
    { name: config.taskDirectory.replace(/\/+$/, "") + "/backlog", kind: "backlog" as const, limit: BACKLOG_LIMITS.bytesPerCard },
    { name: proposalDirectoryRelative(config.docsDirectory), kind: "proposal" as const, limit: PROPOSAL_LIMITS.bytesPerProposal },
  ];
  const diagnostics: KnowledgeValidationDiagnostic[] = [];
  const add = (code: string, path: string, reason: string) => {
    diagnostics.push({ code, path: boundedDiagnosticPath(path), reason: boundedReason(reason) });
  };
  const candidates: Array<{ kind: "backlog" | "proposal"; slug: string; path: string; oid: string; bytes: number; limit: number }> = [];
  let complete = true;
  for (const directory of directories) {
    const inspected = inspectDirectoryEntries(git, rootTree, directory.name);
    for (const issue of inspected.diagnostics) add(issue.code, issue.path, issue.reason);
    if (!inspected.complete || inspected.diagnostics.some((issue) => issue.code === "object-unavailable" || issue.code === "malformed-tree" || issue.code === "invalid-utf8")) complete = false;
    for (const entry of inspected.entries) {
      const filename = entry.path.slice(directory.name.length + 1);
      if (!/^[a-z0-9-]+\.md$/.test(filename)) {
        add("unsupported-filename", entry.path, "Expected a flat lowercase .md card filename.");
        continue;
      }
      if (entry.bytes > directory.limit) {
        add("size-limit", entry.path, `Card exceeds the ${directory.limit}-byte limit.`);
        continue;
      }
      candidates.push({ ...entry, kind: directory.kind, slug: filename.slice(0, -3), limit: directory.limit });
    }
  }
  if (candidates.length > COLLABORATION_BLOB_LIMIT) {
    add("count-limit", config.taskDirectory, `Knowledge collection exceeds ${COLLABORATION_BLOB_LIMIT} cards.`);
  }
  const totalBytes = candidates.reduce((sum, entry) => sum + entry.bytes, 0);
  if (totalBytes > COLLABORATION_BYTE_LIMIT) {
    add("aggregate-size-limit", config.taskDirectory, `Knowledge collection exceeds ${COLLABORATION_BYTE_LIMIT} bytes.`);
  }
  let texts: string[] = [];
  if (complete && candidates.length <= COLLABORATION_BLOB_LIMIT && totalBytes <= COLLABORATION_BYTE_LIMIT) {
    try {
      texts = readBlobs(git, candidates);
    } catch (error: unknown) {
      complete = false;
      add("object-unavailable", config.taskDirectory, error instanceof Error && /UTF-8/.test(error.message)
        ? "Invalid UTF-8 in knowledge card."
        : "Local Git object data is unavailable or incomplete.");
    }
  }
  const seen = new Map<string, string>();
  const proposalIds = new Set<string>();
  const successors: Array<{ id: string; path: string }> = [];
  const parsedCounts = { backlog: 0, proposal: 0 };
  if (texts.length === candidates.length) {
    for (const [index, entry] of candidates.entries()) {
      let card;
      try {
        card = entry.kind === "backlog"
          ? parseBacklogMarkdown(texts[index]!, normalizeBacklogSlug(entry.slug), entry.path)
          : parseProposalMarkdown(texts[index]!, normalizeProposalSlug(entry.slug), entry.path);
      } catch {
        add("invalid-markdown", entry.path, `Markdown does not match the ${entry.kind} card schema.`);
        continue;
      }
      if (seen.has(card.id)) {
        add("duplicate-id", entry.path, "Duplicate knowledge ID; resolve the conflict before sharing.");
        continue;
      }
      seen.set(card.id, entry.path);
      parsedCounts[entry.kind] += 1;
      if ("decisions" in card) {
        proposalIds.add(card.id);
        if (card.supersededBy) successors.push({ id: card.supersededBy, path: entry.path });
        for (const decision of card.decisions) if (decision.successor) successors.push({ id: decision.successor, path: entry.path });
      }
    }
    for (const successor of successors) {
      if (!proposalIds.has(successor.id)) add("missing-successor", successor.path, "Referenced successor proposal is missing from this collection.");
    }
  }
  try {
    checkTip();
  } catch {
    complete = false;
    add("ref-changed", ref, "The selected ref changed during validation; retry with its current exact commit.");
  }
  const state: KnowledgeValidationResult["state"] = (!complete && diagnostics.length === 0) || diagnostics.some((diagnostic) =>
    diagnostic.code === "object-unavailable" || diagnostic.code === "malformed-tree" || diagnostic.code === "invalid-utf8" || diagnostic.code === "ref-changed")
    ? "incomplete"
    : diagnostics.length > 0
      ? "incompatible"
      : parsedCounts.backlog + parsedCounts.proposal === 0
        ? "empty"
        : "valid";
  return {
    protocol: "apk-knowledge-validation-v1",
    advisory: true,
    state,
    source,
    counts: { ...parsedCounts, scanned: parsedCounts.backlog + parsedCounts.proposal },
    diagnostics: diagnostics.slice(0, KNOWLEDGE_VALIDATION_DIAGNOSTIC_LIMIT).sort((left, right) => left.path.localeCompare(right.path) || left.code.localeCompare(right.code)),
    remedy: "Keep shared knowledge as flat curated backlog/proposal cards under the configured directories, or publish a dedicated curated ref; never convert or publish project documents automatically.",
    limits: {
      cards: COLLABORATION_BLOB_LIMIT,
      bytes: COLLABORATION_BYTE_LIMIT,
      bytesPerBacklogCard: BACKLOG_LIMITS.bytesPerCard,
      bytesPerProposal: PROPOSAL_LIMITS.bytesPerProposal,
    },
  };
}
