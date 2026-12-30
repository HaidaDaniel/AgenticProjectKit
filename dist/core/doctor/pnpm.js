const APK = "agentic-project-kit";
const PACKAGE_PREFIX = APK + "@";
function mapping(tree, key) {
    const value = tree.get(key);
    if (!(value instanceof Map))
        throw new Error("missing mapping");
    return value;
}
function field(tree, key) {
    const value = tree.get(key);
    if (typeof value !== "string")
        throw new Error("missing field");
    return value;
}
function scalar(raw) {
    if (/^("[^"\\]*"|'[^']*')$/.test(raw))
        return raw.slice(1, -1);
    if (!raw || /^(?:-|:|---|\.\.\.)(?: |$)/.test(raw) || /^(?:~|null)$/i.test(raw) ||
        /^[!&*|>#%?@'"`]/.test(raw) || /[{}[\]'"\\]|:\s|\s#/.test(raw) || raw === "<<") {
        throw new Error("unsupported scalar");
    }
    return raw;
}
function insert(tree, key, value) {
    if (!key || key === "<<" || tree.has(key))
        throw new Error("ambiguous field");
    tree.set(key, value);
}
// pnpm emits resolutions and engines as a flat flow mapping.
function flow(raw) {
    const result = new Map();
    if (raw === "{}")
        return result;
    if (!raw.endsWith("}"))
        throw new Error("unterminated mapping");
    for (const pair of raw.slice(1, -1).split(",")) {
        const separator = pair.indexOf(": ");
        if (separator < 1)
            throw new Error("unsupported flow entry");
        insert(result, scalar(pair.slice(0, separator).trim()), scalar(pair.slice(separator + 2).trim()));
    }
    return result;
}
function unrelatedRecord(stack, record) {
    return stack.length === 3 && !record.startsWith(PACKAGE_PREFIX) &&
        /^(?:@[\w.-]+\/)?[\w.-]+@\S+$/.test(record);
}
// Only unrelated package metadata can contain block lists. A set is never
// usable as an identity scalar or as a mapping of dependency resolutions.
function dependencyListField(stack, record, key) {
    if (!unrelatedRecord(stack, record))
        return false;
    return (key === "bundledDependencies" && stack[0].get("packages") === stack[1]) ||
        (key === "transitivePeerDependencies" && stack[0].get("snapshots") === stack[1]);
}
function addDependencyName(names, content) {
    if (!content.startsWith("- "))
        throw new Error("expected a dependency name");
    const name = scalar(content.slice(2));
    if (name.length > 214 || !/^(?:@[a-z][a-z0-9._-]*\/)?[a-z][a-z0-9._-]*$/i.test(name) ||
        /^(?:false|true|null)$/i.test(name) || names.has(name))
        throw new Error("invalid dependency name");
    names.add(name);
}
function documents(text) {
    text = text.replace(/\r\n/g, "\n");
    const lines = text.split("\n");
    // Check before any trimming. Only ASCII space may separate fields. Other
    // whitespace may be part of the key or scalar in YAML and must not disappear.
    if (lines.length > 32768 || /[^ -~\n]/.test(text))
        throw new Error("unsupported document");
    const result = [];
    const stack = [];
    let requiredIndent = 0;
    let record = "";
    let list;
    let hasProjectMetadata = false;
    for (const line of lines) {
        if (line.length > 8192)
            throw new Error("oversize line");
        if (!line.trim() || line.trimStart().startsWith("#"))
            continue;
        const indent = line.length - line.trimStart().length;
        if (requiredIndent && indent !== requiredIndent)
            throw new Error("missing block value");
        requiredIndent = 0;
        if (list && indent >= list.indent) {
            if (indent !== list.indent)
                throw new Error("nested dependency list");
            addDependencyName(list.names, line.slice(indent).trimEnd());
            continue;
        }
        list = undefined;
        if (!stack.length || line === "---") {
            if (hasProjectMetadata)
                throw new Error("unexpected project metadata in manager preface");
            if (result.length >= 2)
                throw new Error("extra document");
            stack.length = 0;
            stack.push(new Map());
            result.push(stack[0]);
            if (line === "---")
                continue;
        }
        const depth = indent / 2;
        if (indent % 2 || depth >= stack.length || depth > 16)
            throw new Error("unsupported indentation");
        stack.length = depth + 1;
        const content = line.slice(indent).trimEnd();
        const split = content.search(/:(?: |$)/);
        if (split <= 0)
            throw new Error("unsupported entry");
        const key = scalar(content.slice(0, split).trimEnd());
        if (depth === 1)
            record = key;
        const raw = content.slice(split + 1).trim();
        if (!raw) {
            requiredIndent = indent + 2;
            if (dependencyListField(stack, record, key)) {
                list = { indent: requiredIndent, names: new Set() };
                hasProjectMetadata = true;
                insert(stack[depth], key, list.names);
                continue;
            }
            // A bare key is null unless a child follows. Only an explicit {}
            // can denote an empty mapping in this subset.
            const children = new Map();
            insert(stack[depth], key, children);
            stack.push(children);
        }
        else if (key === "deprecated" && unrelatedRecord(stack, record) &&
            stack[0].get("packages") === stack[1] && /^[A-Za-z0-9]/.test(raw) && /['"]/.test(raw)) {
            // Interior quotes are literal in plain block text. Validate the rest
            // with the same scalar rules, without relaxing any identity field.
            if (raw.endsWith(":"))
                throw new Error("ambiguous notice");
            scalar(raw.replace(/['"]/g, "x"));
            hasProjectMetadata = true;
            insert(stack[depth], key, raw);
        }
        else if (raw.startsWith("{")) {
            insert(stack[depth], key, flow(raw));
        }
        else if (["cpu", "os", "libc"].includes(key) && /^\[[\w.-]+(?:, [\w.-]+)*\]$/.test(raw)) {
            // Platform lists cannot supply identity facts.
            insert(stack[depth], key, raw);
        }
        else {
            insert(stack[depth], key, scalar(raw));
        }
    }
    if (requiredIndent)
        throw new Error("missing block value");
    return result;
}
function managerPreface(tree) {
    const importers = mapping(tree, "importers");
    const root = mapping(importers, ".");
    const managers = mapping(root, "packageManagerDependencies");
    const pnpm = mapping(managers, "pnpm");
    const version = field(pnpm, "version");
    if (tree.size !== 4 || importers.size !== 1 || managers.size !== 1 || pnpm.size !== 2 || field(pnpm, "specifier") !== version ||
        !/^\d+\.\d+\.\d+$/.test(version) || [...root.keys()].some(key => !["packageManagerDependencies", "configDependencies"].includes(key)) ||
        (root.has("configDependencies") && mapping(root, "configDependencies").size))
        return false;
    for (const key of tree.keys()) {
        if (key === "lockfileVersion" || key === "importers")
            continue;
        if (key !== "packages" && key !== "snapshots")
            return false;
        const packages = mapping(tree, key);
        const pkg = "pnpm@" + version;
        if (key === "packages" && !canonicalIntegrity(field(mapping(mapping(packages, pkg), "resolution"), "integrity")))
            return false;
        if (!packages.has(pkg) || [...packages].some(([name, value]) => !(value instanceof Map) ||
            (name !== pkg && !(name.startsWith("@pnpm/exe.") && name.endsWith("@" + version)))))
            return false;
    }
    return true;
}
export function exactSource(pin) {
    if (pin.length > 256)
        return undefined;
    const github = /^(?:github:|(?:git\+)?https:\/\/github\.com\/)([\w.-]+\/[\w.-]+?)(?:\.git)?#([a-f0-9]{40}|v?\d+\.\d+\.\d+[a-d]?)$/.exec(pin);
    if (!github && !/^v?\d+\.\d+\.\d+$/.test(pin))
        return undefined;
    const ref = github?.[2] ?? pin;
    if (/^[a-f0-9]{40}$/.test(ref))
        return { repo: github?.[1], commit: ref };
    return { repo: github?.[1], version: ref.replace(/^v/, "").replace(/([a-d])$/, "+$1"), tag: github?.[2] };
}
function canonicalIntegrity(value) {
    return /^sha512-[A-Za-z0-9+/]{86}==$/.test(value) &&
        Buffer.from(value.slice(7), "base64").toString("base64") === value.slice(7);
}
function scalarFields(value) {
    return value instanceof Map && [...value.values()].every(item => typeof item === "string" && item.length > 0);
}
export function inspectLock(text, pin, section) {
    const unknown = (reason) => ({ status: "unknown", reason });
    const mismatch = (reason) => ({ status: "mismatch", reason });
    try {
        const docs = documents(text);
        if (!docs.length || docs.some(doc => field(doc, "lockfileVersion") !== "9.0") ||
            (docs.length === 2 && !managerPreface(docs[0])))
            return unknown("unsupported-documents");
        const project = docs[docs.length - 1];
        if ([...project.keys()].some(key => !["lockfileVersion", "settings", "importers", "packages", "snapshots", "overrides", "catalogs"].includes(key))) {
            return unknown("unsupported-document-fields");
        }
        const importers = mapping(project, "importers");
        if ([...importers.keys()].some(name => name !== "." && name.split("/").some(part => !part || part === "." || part === ".."))) {
            return unknown("ambiguous-project-root");
        }
        const root = mapping(importers, ".");
        const sections = [...root].filter(([, values]) => values instanceof Map && values.has(APK));
        if (sections.length !== 1 || !["devDependencies", "dependencies", "optionalDependencies"].includes(sections[0][0])) {
            return unknown("missing-or-ambiguous-dependency");
        }
        const entry = mapping(mapping(root, sections[0][0]), APK);
        if (entry.size !== 2)
            return unknown("unsupported-dependency");
        const locator = field(entry, "version");
        if (section !== sections[0][0] || field(entry, "specifier") !== pin)
            return mismatch("declaration-disagrees");
        const source = exactSource(pin);
        if (!source)
            return unknown("unsupported-source");
        let commit;
        if (source.repo) {
            const tar = /^https:\/\/codeload\.github\.com\/([\w.-]+\/[\w.-]+)\/tar\.gz\/([a-f0-9]{40})$/.exec(locator);
            if (!tar)
                return unknown("unsupported-locator");
            commit = tar[2];
            if (tar[1].toLowerCase() !== source.repo.toLowerCase() || (source.commit && source.commit !== commit)) {
                return mismatch("locator-disagrees");
            }
        }
        else if (locator !== source.version)
            return mismatch("version-disagrees");
        const key = PACKAGE_PREFIX + locator;
        for (const group of ["packages", "snapshots"]) {
            if (group === "snapshots" && !project.has(group))
                continue;
            const entries = mapping(project, group);
            const matches = [...entries.keys()].filter(name => name.startsWith(PACKAGE_PREFIX));
            if (commit && [...entries].some(([name, value]) => {
                if (name === key)
                    return false;
                const alternate = value instanceof Map && value.get("resolution");
                return name.endsWith("@" + locator) || name === locator ||
                    (alternate instanceof Map && alternate.get("tarball") === locator);
            }))
                return unknown("ambiguous-locator");
            if (matches.length !== 1)
                return unknown("missing-or-ambiguous-package");
            if (matches[0] !== key)
                return mismatch("package-locator-disagrees");
            const record = mapping(entries, key);
            if (group === "snapshots" && [...record].some(([name, value]) => !["dependencies", "optionalDependencies"].includes(name) ||
                !scalarFields(value)))
                return unknown("unsupported-snapshot");
        }
        const pkg = mapping(mapping(project, "packages"), key);
        if (pkg.has("engines") && !scalarFields(mapping(pkg, "engines")))
            return unknown("unsupported-engines");
        const resolution = mapping(pkg, "resolution");
        if ([...resolution.keys()].some(name => !["gitHosted", "integrity", "tarball"].includes(name)) ||
            (resolution.has("gitHosted") && (!commit || field(resolution, "gitHosted") !== "true")) ||
            [...pkg.keys()].some(name => !["resolution", "version", "engines", "hasBin"].includes(name)))
            return unknown("unsupported-resolution");
        if ((commit && field(resolution, "tarball") !== locator) || (!commit && resolution.has("tarball"))) {
            return mismatch("resolution-disagrees");
        }
        if (pkg.has("hasBin") && field(pkg, "hasBin") !== "true")
            return mismatch("missing-bin");
        const version = commit || pkg.has("version") ? field(pkg, "version") : locator;
        if (!/^\d+\.\d+\.\d+(?:\+[a-d])?$/.test(version) || version.length > 128)
            return unknown("unsupported-version");
        if (source.version && version !== source.version)
            return mismatch("version-disagrees");
        if (!resolution.has("integrity"))
            return unknown("missing-integrity");
        const integrity = field(resolution, "integrity");
        if (!canonicalIntegrity(integrity))
            return unknown("unsupported-integrity");
        return { status: "matched", reason: "consistent-project-metadata", commit, version, integrity };
    }
    catch {
        return unknown("incomplete-or-unsupported-lock");
    }
}
