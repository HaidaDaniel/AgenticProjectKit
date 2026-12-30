import { createHash } from "node:crypto";
import { constants } from "node:fs";
import { lstat, open, opendir, readdir, realpath } from "node:fs/promises";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { observedExecFile } from "../perf/index.js";
import { lifecycleGitArgs, lifecycleGitEnvironment, rejectGitAuthorityOverrides } from "../repository/lifecycle-sources.js";
import { hasArchiveGitMarker } from "./archive-git-safety.js";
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
async function taskCardPaths(root, taskDirectory, checkTime) {
    const cards = [];
    for (const directory of [taskDirectory, `${taskDirectory}/archive`]) {
        let entries;
        try {
            entries = await readdir(join(root, directory));
        }
        catch (error) {
            const code = error.code;
            if (code !== "ENOENT")
                throw error;
            if (directory === taskDirectory)
                throw new Error("Task directory is missing.");
            try {
                await lstat(join(root, directory));
            }
            catch (lstatError) {
                if (lstatError.code === "ENOENT")
                    continue;
                throw lstatError;
            }
            throw new Error("Task archive path is not readable as a directory.");
        }
        if (entries.length > limits.files)
            throw new Error("Task card directory entry limit exceeded.");
        for (const name of entries) {
            checkTime();
            if (!name.endsWith(".md"))
                continue;
            if (name.includes("\\") || name.includes("\uFFFD"))
                throw new Error("Ambiguous directory entry.");
            cards.push(`${directory}/${name}`);
        }
    }
    return cards;
}
async function inspectVerifiedArchiveFile(rootDirectory, relativePath, expectedIdentity, expectedDigest, collect, maxBytes = Number.POSITIVE_INFINITY) {
    if (isAbsolute(relativePath) || relativePath.includes("\\")
        || relativePath.split("/").some(part => !part || part === "." || part === "..")) {
        throw new Error("Unrepresentable archive file path.");
    }
    const handle = await open(join(rootDirectory, relativePath), constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    try {
        const info = await handle.stat({ bigint: true });
        if (!info.isFile())
            throw new Error(`Archive file ${JSON.stringify(relativePath)} is not a regular file.`);
        if (Number.isFinite(maxBytes) && info.size > BigInt(maxBytes)) {
            throw new Error(`Archive file ${JSON.stringify(relativePath)} exceeds the ${maxBytes}-byte safety limit.`);
        }
        const expected = expectedIdentity.split(":");
        const actual = [info.dev, info.ino, info.mode, info.size, info.mtimeNs].map(String);
        if (expected.length !== 6 || actual.some((value, index) => value !== expected[index])) {
            throw new Error(`Archive file ${JSON.stringify(relativePath)} identity changed.`);
        }
        const size = Number(info.size);
        const hash = createHash("sha256");
        const buffer = Buffer.alloc(chunk);
        const parts = [];
        let total = 0;
        for (;;) {
            const { bytesRead } = await handle.read(buffer, 0, buffer.length, null);
            if (!bytesRead)
                break;
            total += bytesRead;
            if (total > size || total > maxBytes)
                throw new Error(`Archive file ${JSON.stringify(relativePath)} changed during verification.`);
            hash.update(buffer.subarray(0, bytesRead));
            if (collect)
                parts.push(Buffer.from(buffer.subarray(0, bytesRead)));
        }
        if (total !== size || (await handle.read(buffer, 0, 1, null)).bytesRead) {
            throw new Error(`Archive file ${JSON.stringify(relativePath)} changed during verification.`);
        }
        const after = await handle.stat({ bigint: true });
        const named = await lstat(join(rootDirectory, relativePath), { bigint: true });
        if (snapshotFingerprint(after) !== snapshotFingerprint(info)
            || !named.isFile() || snapshotFingerprint(named) !== snapshotFingerprint(after)) {
            throw new Error(`Archive file ${JSON.stringify(relativePath)} changed during verification.`);
        }
        if (hash.digest("hex") !== expectedDigest)
            throw new Error(`Archive file ${JSON.stringify(relativePath)} content changed.`);
        return { version: snapshotFingerprint(after), ...(collect ? { bytes: Buffer.concat(parts) } : {}) };
    }
    finally {
        await handle.close();
    }
}
/** Verify the exact regular file moved into the archive before trusting its new path. */
export async function verifyArchiveMovedFile(rootDirectory, relativePath, expectedIdentity, expectedDigest) {
    return (await inspectVerifiedArchiveFile(rootDirectory, relativePath, expectedIdentity, expectedDigest, false)).version;
}
/** Read task bytes only when they match the scanned identity and digest. */
export async function readVerifiedArchiveFile(rootDirectory, relativePath, expectedIdentity, expectedDigest, maxBytes = Number.POSITIVE_INFINITY) {
    const result = await inspectVerifiedArchiveFile(rootDirectory, relativePath, expectedIdentity, expectedDigest, true, maxBytes);
    if (!result.bytes)
        throw new Error(`Archive file ${JSON.stringify(relativePath)} could not be read.`);
    return { version: result.version, bytes: result.bytes };
}
function matcher(taskDirectory, targets) {
    const needles = targets.flatMap(target => [target.source, target.source.replace(/\//g, "\\")]
        .map(literal => ({ target, literal, needle: Buffer.from(literal) })));
    const overlap = needles.reduce((max, n) => Math.max(max, n.needle.length - 1), 0);
    if (overlap > chunk || targets.length > 4096)
        throw new Error("Task search input exceeds the safety limit.");
    const prefixes = [Buffer.from(taskDirectory + "/"), Buffer.from(taskDirectory.replace(/\//g, "\\") + "\\")];
    function search(block, committed, line, matches, selfSource, selfState) {
        // Each start position belongs to exactly one committed prefix. Delay the
        // remaining starts (and their newlines) until there is enough lookahead.
        const found = [];
        if (prefixes.some(prefix => block.includes(prefix))) {
            for (const { needle, target, literal } of needles) {
                for (let offset = block.indexOf(needle); offset >= 0 && offset < committed; offset = block.indexOf(needle, offset + 1)) {
                    if (target.source === selfSource) {
                        selfState.referenced = true;
                        continue;
                    }
                    found.push({ offset, target, literal });
                }
            }
        }
        found.sort((a, b) => a.offset - b.offset);
        const room = Math.max(0, limits.hits - matches.length);
        if (found.length > room)
            selfState.overflow = true;
        let cursor = 0;
        const advance = (end) => {
            while (cursor < end)
                if (block[cursor++] === 10)
                    line++;
        };
        for (const { offset, target, literal } of found.slice(0, room)) {
            advance(offset);
            matches.push({ target, literal, line });
        }
        advance(committed);
        return line;
    }
    return { overlap, search };
}
function snapshotFingerprint(info) {
    return [info.dev, info.ino, info.mode, info.size, info.mtimeNs, info.ctimeNs].join(":");
}
class ArchiveSnapshot {
    root;
    versions = new Map();
    paths = [];
    constructor(root) {
        this.root = root;
    }
    async version(path) {
        try {
            const info = await lstat(path, { bigint: true });
            if (path === this.root) {
                if (!info.isDirectory())
                    throw new Error("Unexpected archive scan root.");
            }
            else if (!info.isDirectory() && !info.isFile()) {
                throw new Error("Unexpected archive scan entry.");
            }
            return snapshotFingerprint(info);
        }
        catch (error) {
            if (error.code === "ENOENT")
                return "ENOENT";
            throw error;
        }
    }
    async observe(path) {
        const parent = dirname(path);
        if (path !== this.root && !this.versions.has(parent)) {
            const rel = relative(this.root, path);
            if (parent === path || rel === ".." || rel.startsWith(".." + sep) || isAbsolute(rel)) {
                throw new Error("Outside the archive scan root.");
            }
            await this.observe(parent);
        }
        const version = await this.version(path);
        if (this.versions.has(path) && this.versions.get(path) !== version)
            throw new Error("Archive inputs changed.");
        this.versions.set(path, version);
        return version !== "ENOENT";
    }
    matches(path, info) {
        return this.versions.get(path) === snapshotFingerprint(info);
    }
    async refresh(path) {
        const version = await this.version(path);
        this.versions.set(path, version);
        return version;
    }
    async refreshPathAndAncestors(path) {
        let current = path;
        for (;;) {
            const rel = relative(this.root, current);
            if (rel === ".." || rel.startsWith(".." + sep) || isAbsolute(rel)) {
                throw new Error("Outside the archive scan root.");
            }
            await this.refresh(current);
            if (current === this.root)
                return;
            const parent = dirname(current);
            if (parent === current)
                throw new Error("Archive path has no repository root.");
            current = parent;
        }
    }
    async current(checkTime) {
        const entries = [...this.versions];
        let checked = 0;
        checkTime();
        for (const [path, expected] of entries) {
            if (++checked % 256 === 0)
                checkTime();
            if (await this.version(path) !== expected)
                return false;
        }
        for (const [path, expected] of [...entries].reverse()) {
            if (++checked % 256 === 0)
                checkTime();
            if (await this.version(path) !== expected)
                return false;
        }
        return true;
    }
    async acceptDirectory(path) {
        const version = await this.refresh(path);
        if (version === "ENOENT")
            throw new Error("Archive destination directory is missing.");
        await this.refreshPathAndAncestors(dirname(path));
    }
    fileIdentity(path) {
        const version = this.versions.get(join(this.root, path));
        if (!version || version === "ENOENT")
            throw new Error(`Archive source identity is unavailable for ${JSON.stringify(path)}.`);
        return version;
    }
    async acceptMove(source, destination, digest) {
        const sourcePath = join(this.root, source);
        const destinationPath = join(this.root, destination);
        const expectedIdentity = this.fileIdentity(source);
        const absent = await this.version(sourcePath);
        if (absent !== "ENOENT")
            throw new Error("Archive source changed during move.");
        const destinationVersion = await verifyArchiveMovedFile(this.root, destination, expectedIdentity, digest);
        this.paths = [...this.paths.filter(path => path !== source), destination].sort();
        this.versions.set(sourcePath, absent);
        this.versions.set(destinationPath, destinationVersion);
        const expectedFields = expectedIdentity.split(":");
        for (const [path, version] of this.versions) {
            if (path === sourcePath || path === destinationPath || version === "ENOENT")
                continue;
            const fields = version.split(":");
            if (fields[0] !== expectedFields[0] || fields[1] !== expectedFields[1])
                continue;
            const current = await this.version(path);
            const currentFields = current.split(":");
            if (currentFields.length !== 6
                || currentFields.slice(0, 5).some((value, index) => value !== expectedFields[index])) {
                throw new Error("Archive hard-link alias changed during move.");
            }
            this.versions.set(path, current);
        }
        let directory = dirname(destinationPath);
        for (;;) {
            await this.refresh(directory);
            if (directory === this.root)
                break;
            const parent = dirname(directory);
            if (parent === directory)
                throw new Error("Archive path has no repository root.");
            directory = parent;
        }
        return destinationVersion;
    }
}
export async function scanArchiveReferences(directory, taskDirectory, targets, active, archived, progress, startedAt) {
    const stats = { complete: false, files: 0, bytes: 0, reused: 0 };
    const references = new Map();
    const blockers = [];
    const contents = new Map();
    const result = {
        stats, references, blockers, contents, index: undefined,
        validate: async () => { },
        verifyContents: async () => { },
        assertTime: () => { },
        acceptDirectory: async () => { },
        advanceMove: async () => { throw new Error("Archive scan has no candidates."); },
        fileIdentity: () => { throw new Error("Archive scan has no candidates."); },
        paths: () => [],
    };
    if (!targets.length) {
        stats.complete = true;
        return result;
    }
    const started = startedAt ?? performance.now();
    const checkTime = () => {
        if (performance.now() - started > limits.millis)
            throw new Error("Archive scan time limit exceeded. Check inputs and re-run preview.");
    };
    let current = "";
    let snapshot;
    let root = "";
    try {
        root = await realpath(directory);
        snapshot = new ArchiveSnapshot(root);
        if (!await snapshot.observe(root))
            throw new Error("Missing archive scan root.");
        const index = result.index = await indexVersion(root);
        const list = async () => inventory(root, taskDirectory, await taskCardPaths(root, taskDirectory, checkTime), index !== undefined, checkTime);
        snapshot.paths = await list();
        const paths = snapshot.paths;
        const { overlap, search } = matcher(taskDirectory, targets);
        const data = Buffer.alloc(chunk + overlap);
        const activePaths = new Set(active);
        // Local to this one literal set. Hits never include classification or
        // self-exclusion, which are properties of a path, not its bytes.
        const cache = new Map();
        let count = 0;
        let nextBytes = 64 * 1024 * 1024;
        const publishHits = (path, hits) => {
            let stopped = false;
            for (const { target, literal, line } of hits) {
                if (target.source === path)
                    continue;
                if (count >= limits.hits) {
                    stopped = true;
                    break;
                }
                count += 1;
                const group = references.get(target.taskId) ?? [];
                if (group.some(hit => hit.path === path && hit.line === line && hit.literal === literal))
                    continue;
                const kind = activePaths.has(path) ? "active-task"
                    : path.startsWith(taskDirectory + "/archive/") || path.startsWith("docs/releases/")
                        || path.startsWith("docs/history/") ? "immutable-history" : "tracked-text";
                group.push({ path, line, literal, kind });
                references.set(target.taskId, group);
            }
            return stopped;
        };
        result.assertTime = () => { checkTime(); };
        result.verifyContents = async () => {
            if (!snapshot)
                throw new Error("Archive scan is incomplete.");
            checkTime();
            for (const path of snapshot.paths) {
                const digest = contents.get(path);
                if (!digest)
                    throw new Error(`Archive inputs changed for ${JSON.stringify(path)}. Re-run preview and apply.`);
                const identity = snapshot.fileIdentity(path);
                await verifyArchiveMovedFile(root, path, identity, digest);
                checkTime();
            }
            checkTime();
        };
        result.validate = async () => {
            checkTime();
            if (!snapshot || await realpath(directory) !== root || !await snapshot.current(checkTime)
                || JSON.stringify(await list()) !== JSON.stringify(snapshot.paths) || !await snapshot.current(checkTime)
                || await indexVersion(root) !== index) {
                throw new Error("Archive inputs or Git index changed. Re-run preview and apply.");
            }
            checkTime();
        };
        result.acceptDirectory = async (path) => {
            if (!snapshot)
                throw new Error("Archive scan is incomplete.");
            checkTime();
            await snapshot.acceptDirectory(path);
        };
        result.advanceMove = async (source, destination, digest) => {
            if (!snapshot)
                throw new Error("Archive scan is incomplete.");
            checkTime();
            const version = await snapshot.acceptMove(source, destination, digest);
            contents.set(destination, digest);
            contents.delete(source);
            return version;
        };
        result.fileIdentity = (path) => {
            if (!snapshot)
                throw new Error("Archive scan is incomplete.");
            return snapshot.fileIdentity(path);
        };
        result.paths = () => snapshot ? [...snapshot.paths] : [];
        for (const path of paths) {
            current = path;
            checkTime();
            const full = join(root, path);
            if (!await snapshot.observe(full))
                throw new Error("Missing file.");
            let hits = [];
            const selfState = { referenced: false, overflow: false };
            let carry = 0;
            let line = 1;
            try {
                const handle = await open(full, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
                try {
                    const info = await handle.stat({ bigint: true });
                    if (!info.isFile() || !snapshot.matches(full, info))
                        throw new Error("Changed or nonregular input.");
                    if (info.size > limits.bytes - stats.bytes)
                        throw new Error("512 MiB aggregate byte limit exceeded.");
                    const size = Number(info.size);
                    const hash = createHash("sha256");
                    let total = 0;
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
                            line = search(data.subarray(0, length), committed, line, hits, path, selfState);
                            data.copyWithin(0, committed, length);
                            carry = length - committed;
                        }
                        else {
                            carry = length;
                            line = 1;
                        }
                        if (stats.bytes >= nextBytes) {
                            nextBytes += 64 * 1024 * 1024;
                            progress?.({ ...stats });
                        }
                    }
                    if (size <= chunk) {
                        search(data.subarray(0, size), size, 1, hits, path, selfState);
                        carry = 0;
                    }
                    const digest = hash.digest("hex");
                    contents.set(path, digest);
                    const prior = cache.get(digest);
                    if (prior) {
                        hits = prior.filter(hit => hit.target.source !== path);
                        stats.reused++;
                    }
                    else if (size <= chunk) {
                        if (!selfState.referenced && !selfState.overflow && cache.size < limits.cache)
                            cache.set(digest, hits);
                    }
                    else if (!selfState.referenced && !selfState.overflow && cache.size < limits.cache) {
                        cache.set(digest, hits);
                    }
                    if ((await handle.read(data, data.length - 1, 1, null)).bytesRead || !snapshot.matches(full, await handle.stat({ bigint: true }))) {
                        throw new Error("File changed during scan.");
                    }
                }
                finally {
                    await handle.close();
                }
            }
            catch (error) {
                if (carry > 0) {
                    try {
                        search(data.subarray(0, carry), carry, line, hits, path, selfState);
                    }
                    catch {
                        // The original interruption remains the primary blocker.
                    }
                }
                publishHits(path, hits);
                throw error;
            }
            const hitLimit = publishHits(path, hits);
            if (selfState.overflow || hitLimit)
                throw new Error("Reference match limit exceeded.");
            if (++stats.files % 1024 === 0)
                progress?.({ ...stats });
        }
        current = "";
        await result.validate();
        stats.complete = true;
    }
    catch (error) {
        const reason = error instanceof Error ? error.message.slice(0, 320) : "Unavailable input.";
        blockers.push(`Archive reference scan incomplete after ${stats.files} files and ${stats.bytes} bytes${current ? " at " + JSON.stringify(current) : ""}. ${reason} Check inputs and re-run preview.`);
    }
    return result;
}
