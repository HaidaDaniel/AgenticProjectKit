import { createHash } from "node:crypto";
import { constants } from "node:fs";
import { lstat, open, opendir, realpath } from "node:fs/promises";
import { isAbsolute, join, resolve } from "node:path";
import { observedExecFile } from "../perf/index.js";
import { lifecycleGitArgs, lifecycleGitEnvironment, rejectGitAuthorityOverrides } from "../repository/lifecycle-sources.js";
import { hasArchiveGitMarker } from "./archive-git-safety.js";
import { TaskInventoryWitness } from "./diagnostics.js";
const chunk = 64 * 1024;
const limits = {
    files: 65536, pathBytes: 8 * 1024 * 1024, directories: 16384, depth: 64,
    bytes: 512 * 1024 * 1024, hits: 256, millis: 120000, cache: 4096,
};
async function git(root, args) {
    const { stdout, stderr } = await observedExecFile("git", lifecycleGitArgs(args), {
        cwd: root, env: { ...lifecycleGitEnvironment(), LC_ALL: "C" },
        encoding: "buffer", timeout: 15000, maxBuffer: limits.pathBytes, windowsHide: true,
    });
    if (stderr.length)
        throw new Error("Git reported incomplete inspection.");
    return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(stdout);
}
async function indexVersion(root) {
    rejectGitAuthorityOverrides();
    let result;
    try {
        result = await git(root, ["rev-parse", "--is-inside-work-tree", "--git-path", "index", "--shared-index-path"]);
    }
    catch (error) {
        const problem = error;
        if (problem.code === 128 && /^fatal: not a git repository \(or any/i.test(String(problem.stderr))
            && !await hasArchiveGitMarker(root))
            return undefined;
        throw error;
    }
    const [inside, index, shared, ...extra] = result.replace(/\n$/, "").split("\n");
    if (inside !== "true" || !index || extra.length)
        throw new Error("Cannot identify the Git index.");
    const versions = [];
    for (const path of shared ? [index, shared] : [index]) {
        const file = resolve(root, path);
        try {
            const info = await lstat(file, { bigint: true });
            if (!info.isFile())
                throw new Error("Unexpected Git index type.");
            versions.push([file, info.dev, info.ino, info.size, info.ctimeNs, info.mtimeNs].map(String));
        }
        catch (error) {
            if (shared || error.code !== "ENOENT")
                throw error;
            versions.push([file, "missing"]);
        }
    }
    return JSON.stringify(versions);
}
async function inventory(root, taskDirectory, cards, isGit, checkTime) {
    const paths = new Set();
    let pathBytes = 0;
    const add = (path) => {
        if (isAbsolute(path) || path.includes("\\") || path.split("/").some(part => !part || part === "." || part === "..")) {
            throw new Error("Unrepresentable archive scan path.");
        }
        if (paths.has(path))
            return;
        if (paths.size >= limits.files || (pathBytes += Buffer.byteLength(path) + 1) > limits.pathBytes) {
            throw new Error("File count or path byte limit exceeded.");
        }
        paths.add(path);
    };
    cards.forEach(add);
    if (isGit) {
        const listing = await git(root, ["ls-files", "--cached", "--others", "--exclude-standard", "-z"]);
        const prefix = taskDirectory + "/";
        for (let start = 0; start < listing.length;) {
            checkTime();
            const end = listing.indexOf("\0", start);
            if (end <= start)
                throw new Error("Incomplete Git path listing.");
            const file = listing.slice(start, end);
            start = end + 1;
            // A canonical move can leave the old name in Git's index.
            if (file.startsWith(prefix) && !file.slice(prefix.length).includes("/") && file.endsWith(".md")) {
                try {
                    await lstat(join(root, file));
                }
                catch (error) {
                    if (error.code !== "ENOENT")
                        throw error;
                    const moved = prefix + "archive/" + file.slice(prefix.length);
                    if (paths.has(moved))
                        continue;
                }
            }
            add(file);
        }
    }
    else {
        let directories = 0;
        const visit = async (directory, depth) => {
            if (++directories > limits.directories || depth > limits.depth)
                throw new Error("Directory or depth limit exceeded.");
            for await (const entry of await opendir(join(root, directory))) {
                checkTime();
                if (!directory && [".git", "node_modules"].includes(entry.name))
                    continue;
                if (entry.name.includes("\uFFFD") || entry.name.includes("\\"))
                    throw new Error("Ambiguous directory entry.");
                const path = directory ? directory + "/" + entry.name : entry.name;
                if (entry.isSymbolicLink())
                    throw new Error(`Cannot inspect symbolic link ${path}.`);
                if (entry.isDirectory())
                    await visit(path, depth + 1);
                else
                    add(path);
            }
        };
        await visit("", 0);
    }
    return [...paths].sort();
}
function matcher(taskDirectory, targets) {
    const needles = targets.flatMap(target => [target.source, target.source.replace(/\//g, "\\")]
        .map(literal => ({ target, literal, needle: Buffer.from(literal) })));
    const overlap = needles.reduce((max, n) => Math.max(max, n.needle.length - 1), 0);
    if (overlap > chunk || targets.length > 4096)
        throw new Error("Task search input exceeds the safety limit.");
    const prefixes = [Buffer.from(taskDirectory + "/"), Buffer.from(taskDirectory.replace(/\//g, "\\") + "\\")];
    function search(block, committed, line, matches) {
        // Each start position belongs to exactly one committed prefix. Delay the
        // remaining starts (and their newlines) until there is enough lookahead.
        const found = [];
        if (prefixes.some(prefix => block.includes(prefix))) {
            for (const { needle, target, literal } of needles) {
                for (let offset = block.indexOf(needle); offset >= 0 && offset < committed; offset = block.indexOf(needle, offset + 1)) {
                    if (found.length + matches.length >= limits.hits)
                        throw new Error("Reference match limit exceeded.");
                    found.push({ offset, target, literal });
                }
            }
        }
        let cursor = 0;
        const advance = (end) => {
            while (cursor < end)
                if (block[cursor++] === 10)
                    line++;
        };
        for (const { offset, target, literal } of found.sort((a, b) => a.offset - b.offset)) {
            advance(offset);
            matches.push({ target, literal, line });
        }
        advance(committed);
        return line;
    }
    return { overlap, search };
}
export async function scanArchiveReferences(directory, taskDirectory, targets, active, archived, progress) {
    const stats = { complete: false, files: 0, bytes: 0, reused: 0 };
    const references = new Map();
    const blockers = [];
    const contents = new Map();
    const result = { stats, references, blockers, contents, index: undefined, validate: async () => { } };
    if (!targets.length) {
        stats.complete = true;
        return result;
    }
    const started = performance.now();
    const checkTime = () => {
        if (performance.now() - started > limits.millis)
            throw new Error("Scan time limit exceeded.");
    };
    let current = "";
    try {
        const root = await realpath(directory);
        const witness = new TaskInventoryWitness(root);
        await witness.observe(root);
        const index = result.index = await indexVersion(root);
        const list = () => inventory(root, taskDirectory, [...active, ...archived], index !== undefined, checkTime);
        const paths = await list();
        const { overlap, search } = matcher(taskDirectory, targets);
        const data = Buffer.alloc(chunk + overlap);
        const activePaths = new Set(active);
        // Local to this one literal set. Hits never include classification or
        // self-exclusion, which are properties of a path, not its bytes.
        const cache = new Map();
        let count = 0;
        let nextBytes = 64 * 1024 * 1024;
        for (const path of paths) {
            current = path;
            checkTime();
            const full = join(root, path);
            if (!await witness.observe(full))
                throw new Error("Missing file.");
            const handle = await open(full, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
            let hits = [];
            try {
                const info = await handle.stat({ bigint: true });
                if (!info.isFile() || !witness.matches(full, info))
                    throw new Error("Changed or nonregular input.");
                if (info.size > limits.bytes - stats.bytes)
                    throw new Error("512 MiB aggregate byte limit exceeded.");
                const size = Number(info.size);
                const hash = createHash("sha256");
                let total = 0;
                let carry = 0;
                let line = 1;
                while (total < size) {
                    checkTime();
                    const { bytesRead } = await handle.read(data, carry, Math.min(chunk, size - total), null);
                    if (!bytesRead)
                        throw new Error("Short read.");
                    hash.update(data.subarray(carry, carry + bytesRead));
                    total += bytesRead;
                    stats.bytes += bytesRead;
                    const length = carry + bytesRead;
                    if (size > chunk) {
                        const committed = total === size ? length : Math.max(0, length - overlap);
                        line = search(data.subarray(0, length), committed, line, hits);
                        data.copyWithin(0, committed, length);
                        carry = length - committed;
                    }
                    else
                        carry = length;
                    if (stats.bytes >= nextBytes) {
                        nextBytes += 64 * 1024 * 1024;
                        progress?.({ ...stats });
                    }
                }
                if ((await handle.read(data, data.length - 1, 1, null)).bytesRead || !witness.matches(full, await handle.stat({ bigint: true }))) {
                    throw new Error("File changed during scan.");
                }
                const digest = hash.digest("hex");
                contents.set(path, digest);
                if (size <= chunk) {
                    const prior = cache.get(digest);
                    if (prior) {
                        hits = prior;
                        stats.reused++;
                    }
                    else {
                        search(data.subarray(0, size), size, 1, hits);
                        if (cache.size < limits.cache)
                            cache.set(digest, hits);
                    }
                }
            }
            finally {
                await handle.close();
            }
            for (const { target, literal, line } of hits) {
                if (target.source === path)
                    continue;
                if (++count > limits.hits)
                    throw new Error("Reference match limit exceeded.");
                const group = references.get(target.taskId) ?? [];
                if (group.some(hit => hit.path === path && hit.line === line && hit.literal === literal))
                    continue;
                const kind = activePaths.has(path) ? "active-task"
                    : path.startsWith(taskDirectory + "/archive/") || path.startsWith("docs/releases/")
                        || path.startsWith("docs/history/") ? "immutable-history" : "tracked-text";
                group.push({ path, line, literal, kind });
                references.set(target.taskId, group);
            }
            if (++stats.files % 1024 === 0)
                progress?.({ ...stats });
        }
        current = "";
        result.validate = async () => {
            checkTime();
            if (await realpath(directory) !== root || JSON.stringify(await list()) !== JSON.stringify(paths)
                || !await witness.current() || await indexVersion(root) !== index) {
                throw new Error("Archive inputs or Git index changed. Re-run preview and apply.");
            }
            checkTime();
        };
        await result.validate();
        stats.complete = true;
    }
    catch (error) {
        const reason = error instanceof Error ? error.message.slice(0, 320) : "Unavailable input.";
        blockers.push(`Archive reference scan incomplete after ${stats.files} files and ${stats.bytes} bytes${current ? " at " + JSON.stringify(current) : ""}. ${reason} Check inputs and re-run preview.`);
    }
    return result;
}
