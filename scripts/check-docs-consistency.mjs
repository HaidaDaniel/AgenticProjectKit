import { readFile, readdir, stat } from "node:fs/promises";
import { dirname, extname, isAbsolute, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const LINK_CHECK_FILES = [
  "README.md",
  "CHANGELOG.md",
  "docs/index.md",
  "docs/getting-started.md",
  "docs/roadmap.md",
  "docs/progress.md",
  "docs/scope.md",
  "docs/cli-commands.md",
  "docs/releases/index.md",
  "docs/product/maturity-and-compatibility.md",
];

const TASK_STATES = new Set(["todo", "doing", "review", "done", "blocked", "canceled", "archived"]);
const CLI_REFERENCE_START = "<!-- BEGIN GENERATED CLI COMMAND REFERENCE -->";
const CLI_REFERENCE_END = "<!-- END GENERATED CLI COMMAND REFERENCE -->";

function report(issues, file, line, message) {
  issues.push(`${file}:${line}: ${message}`);
}

function lineNumber(text, offset) {
  return text.slice(0, Math.max(0, offset)).split(/\r?\n/).length;
}

async function readText(root, file, issues) {
  try {
    return await readFile(resolve(root, file), "utf8");
  } catch {
    report(issues, file, 1, "required documentation input is missing or unreadable");
    return "";
  }
}

async function exists(path) {
  try {
    await stat(path);
    return true;
  } catch {
    return false;
  }
}

const NUMERIC_SEMVER = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
const INTERMEDIATE_BUILD_LETTERS = new Set(["a", "b", "c", "d"]);
const INTERMEDIATE_PACKAGE = /^((?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*))\+([a-z])$/;
const INTERMEDIATE_TAG = /^v((?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*))([a-z])$/;
const COMMIT_SHA = /^[a-f0-9]{40}$/;
const INTERMEDIATE_INDEX_HEADING = "## Intermediate Git builds";
const INTERMEDIATE_INDEX_COLUMNS = [
  "Tag",
  "Package version",
  "State",
  "Note",
  "Candidate SHA",
  "Annotated tag object",
  "Peeled SHA",
  "Post-tag proof",
];

function numericVersion(value, file, issues, description) {
  const match = typeof value === "string" ? value.match(NUMERIC_SEMVER) : null;
  if (!match) {
    report(issues, file, 1, `${description} must be a numeric major.minor.patch version without leading zeroes`);
    return null;
  }
  return { text: value, parts: match.slice(1).map(BigInt) };
}

function packageVersion(value, file, issues) {
  const raw = value?.version;
  if (typeof raw === "string" && raw.includes("+")) {
    const match = raw.match(INTERMEDIATE_PACKAGE);
    if (!match || !INTERMEDIATE_BUILD_LETTERS.has(match[2])) {
      report(issues, file, 1, "package.json version must be numeric X.Y.Z or an intermediate X.Y.Z+[a-d] pair with a build letter a through d");
      return null;
    }
    const core = numericVersion(match[1], file, issues, "package.json intermediate numeric version");
    if (!core) return null;
    return {
      kind: "intermediate",
      text: raw,
      numericText: core.text,
      parts: core.parts,
      build: match[2],
      tagLabel: `${core.text}${match[2]}`,
      noteBase: `v${core.text}${match[2]}`,
    };
  }
  const numeric = numericVersion(raw, file, issues, "package.json version");
  if (!numeric) return null;
  return {
    kind: "stable",
    text: raw,
    numericText: numeric.text,
    parts: numeric.parts,
    build: null,
    tagLabel: numeric.text,
    noteBase: `v${numeric.text}`,
  };
}

function compareVersions(left, right) {
  for (let index = 0; index < left.parts.length; index += 1) {
    if (left.parts[index] !== right.parts[index]) return left.parts[index] < right.parts[index] ? -1 : 1;
  }
  return 0;
}

function validatedReleaseVersion(markdown, issues) {
  const matches = [...markdown.matchAll(/APK_VALIDATED_RELEASE/g)];
  if (matches.length !== 1) {
    const line = matches.length > 0 ? lineNumber(markdown, matches[0].index) : 1;
    const reason = matches.length === 0 ? "missing" : `found ${matches.length}`;
    report(issues, "docs/releases/index.md", line, `validated-release sentinel must appear exactly once; ${reason}`);
    return "";
  }

  const lineStart = markdown.lastIndexOf("\n", matches[0].index - 1) + 1;
  const lineEnd = markdown.indexOf("\n", matches[0].index);
  const line = markdown.slice(lineStart, lineEnd === -1 ? markdown.length : lineEnd).trim();
  const marker = line.match(/^<!-- APK_VALIDATED_RELEASE: (v.+) -->$/);
  if (!marker) {
    report(issues, "docs/releases/index.md", lineNumber(markdown, matches[0].index), "validated-release sentinel is malformed; use `<!-- APK_VALIDATED_RELEASE: vX.Y.Z -->`");
    return "";
  }

  const rawVersion = marker[1].slice(1);
  if (/^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)[a-z]$/.test(rawVersion) || rawVersion.includes("+")) {
    report(issues, "docs/releases/index.md", lineNumber(markdown, matches[0].index), "validated-release sentinel must remain a numeric stable release vX.Y.Z; track intermediate builds in the intermediate index");
    return "";
  }
  return numericVersion(rawVersion, "docs/releases/index.md", issues, "validated-release sentinel version");
}

function stripCodeCell(cell) {
  return cell.trim().replace(/^`+|`+$/g, "").trim();
}

function isPlaceholderCell(cell) {
  const value = stripCodeCell(cell);
  return value === "" || value === "—";
}

function markdownLinkTarget(cell) {
  const match = cell.trim().match(/^\[[^\]]*\]\((.*)\)$/);
  if (!match) return null;
  const content = match[1].trim();
  const destination = content.match(/^(<[^>]*>|[^\s]+)(?:\s+(?:"[^"]*"|'[^']*'|\([^)]*\)))?$/);
  if (!destination) return null;
  let target = destination[1].trim();
  if (target.startsWith("<") && target.endsWith(">")) target = target.slice(1, -1).trim();
  return target || null;
}

function normalizeInlineMarkdown(source) {
  const preserve = (markup, content) => content.slice(0, markup.length).padEnd(markup.length);
  let text = source.replace(/\[([^\]\r\n]*)\]\([^)\r\n]*\)/g, preserve);
  text = text.replace(/\*\*([^*\r\n]+)\*\*/g, preserve);
  text = text.replace(/\*([^*\r\n]+)\*/g, preserve);
  text = text.replace(/__([^_\r\n]+)__/g, preserve);
  text = text.replace(/(^|[\s(])_([^_\r\n]+)_(?=$|[\s).,;:!?])/g, (markup, prefix, content) => {
    const body = markup.slice(prefix.length);
    return prefix + content.slice(0, body.length).padEnd(body.length);
  });
  text = text.replace(/`([^`\r\n]*)`/g, preserve);
  text = text.replace(/~~([^~\r\n]+)~~/g, preserve);
  text = text.replace(/<\/?[A-Za-z][^>\r\n]*>/g, (tag) => " ".repeat(tag.length));
  return text;
}

function parseNumericCore(value) {
  const match = typeof value === "string" ? value.match(NUMERIC_SEMVER) : null;
  return match ? { text: value, parts: match.slice(1).map(BigInt) } : null;
}

function parseIntermediateTag(cell, line, issues) {
  const raw = stripCodeCell(cell);
  if (!raw.startsWith("v")) {
    report(issues, "docs/releases/index.md", line, `intermediate tag '${raw}' must be an exact Git tag vX.Y.Z<letter>`);
    return null;
  }
  if (raw.includes("+")) {
    report(issues, "docs/releases/index.md", line, `intermediate Git tag '${raw}' must not contain '+'; use vX.Y.Z<letter> with build metadata only in the literal package version`);
    return null;
  }
  const match = raw.match(INTERMEDIATE_TAG);
  if (!match) {
    report(issues, "docs/releases/index.md", line, `intermediate tag '${raw}' must be vX.Y.Z<letter>`);
    return null;
  }
  const core = parseNumericCore(match[1]);
  if (!core) {
    report(issues, "docs/releases/index.md", line, `intermediate tag '${raw}' must use a numeric X.Y.Z version without leading zeroes`);
    return null;
  }
  const letter = match[2];
  if (!INTERMEDIATE_BUILD_LETTERS.has(letter)) {
    report(issues, "docs/releases/index.md", line, `intermediate tag '${raw}' uses unsupported build letter '${letter}'; accepted letters are a through d`);
    return null;
  }
  return { raw, numericText: core.text, letter, tagLabel: `${core.text}${letter}` };
}

function parseIntermediatePackage(cell, line, issues) {
  const raw = stripCodeCell(cell);
  const match = raw.match(INTERMEDIATE_PACKAGE);
  if (!match) {
    report(issues, "docs/releases/index.md", line, `intermediate package version '${raw}' must be X.Y.Z+<letter>`);
    return null;
  }
  const core = parseNumericCore(match[1]);
  if (!core) {
    report(issues, "docs/releases/index.md", line, `intermediate package version '${raw}' must use a numeric X.Y.Z core without leading zeroes`);
    return null;
  }
  const letter = match[2];
  if (!INTERMEDIATE_BUILD_LETTERS.has(letter)) {
    report(issues, "docs/releases/index.md", line, `intermediate package version '${raw}' uses unsupported build letter '${letter}'; accepted letters are a through d`);
    return null;
  }
  return { raw, numericText: core.text, letter, packageVersion: `${core.text}+${letter}` };
}

function stableReleaseTagLabel(cell) {
  return normalizeInlineMarkdown(cell.trim()).trim();
}

function checkStableReleaseTable(releaseIndex, issues) {
  const lines = releaseIndex.split(/\r?\n/);
  const headings = [];
  for (let index = 0; index < lines.length; index += 1) {
    if (lines[index].trim() === "## Versioned release records") headings.push(index);
  }
  if (headings.length === 0) {
    report(issues, "docs/releases/index.md", 1, "missing the structured '## Versioned release records' section");
    return;
  }
  if (headings.length > 1) {
    report(issues, "docs/releases/index.md", headings[1] + 1, "duplicate '## Versioned release records' section");
  }
  const headingIndex = headings[0];
  const cellsOf = (line) => line.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((cell) => cell.trim());
  const isSeparator = (cells) => cells.length > 0 && cells.every((cell) => /^:?-{3,}:?$/.test(cell));

  let index = headingIndex + 1;
  while (index < lines.length && !/^#{1,6}\s/.test(lines[index]) && !lines[index].trim().includes("|")) index += 1;
  if (index >= lines.length || /^#{1,6}\s/.test(lines[index])) {
    report(issues, "docs/releases/index.md", headingIndex + 1, "stable release table is missing");
    return;
  }

  const headerCells = cellsOf(lines[index]);
  if (stableReleaseTagLabel(headerCells[0] ?? "") !== "Tag") {
    report(issues, "docs/releases/index.md", index + 1, "stable release table header must start with Tag");
  }
  index += 1;
  if (index < lines.length && lines[index].trim().includes("|") && isSeparator(cellsOf(lines[index]))) {
    index += 1;
  } else {
    report(issues, "docs/releases/index.md", index + 1, "stable release table is missing its separator row");
  }

  while (index < lines.length && !/^#{1,6}\s/.test(lines[index])) {
    if (!lines[index].trim().includes("|")) {
      index += 1;
      continue;
    }
    const cells = cellsOf(lines[index]);
    if (isSeparator(cells)) {
      index += 1;
      continue;
    }
    const tag = stableReleaseTagLabel(cells[0] ?? "");
    if (!/^v(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)$/.test(tag)) {
      report(issues, "docs/releases/index.md", index + 1, `stable release table must list only numeric stable tags; record '${tag}' in the intermediate index`);
    }
    index += 1;
  }
}

function isPrematureIntermediateState(state) {
  return state === "candidate" || state === "failed";
}

async function checkIntermediateIndex(root, releaseIndex, issues) {
  const rowsByTag = new Map();
  const rowsByPackageVersion = new Map();
  const lines = releaseIndex.split(/\r?\n/);
  const headings = [];
  for (let index = 0; index < lines.length; index += 1) {
    if (lines[index].trim() === INTERMEDIATE_INDEX_HEADING) headings.push(index);
  }
  if (headings.length === 0) {
    report(issues, "docs/releases/index.md", 1, "missing the structured '## Intermediate Git builds' section");
    return { rowsByTag, rowsByPackageVersion };
  }
  if (headings.length > 1) {
    report(issues, "docs/releases/index.md", headings[1] + 1, "duplicate '## Intermediate Git builds' section");
  }
  const start = headings[0];
  let end = lines.length;
  for (let index = start + 1; index < lines.length; index += 1) {
    if (/^#{1,6}\s/.test(lines[index])) {
      end = index;
      break;
    }
  }

  let headerIndex = -1;
  for (let index = start + 1; index < end; index += 1) {
    if (lines[index].trim().includes("|")) {
      headerIndex = index;
      break;
    }
  }
  if (headerIndex === -1) {
    report(issues, "docs/releases/index.md", start + 1, "intermediate build table is missing");
    return { rowsByTag, rowsByPackageVersion };
  }

  const headerCells = lines[headerIndex].trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((cell) => cell.trim());
  if (headerCells.join("|") !== INTERMEDIATE_INDEX_COLUMNS.join("|")) {
    report(issues, "docs/releases/index.md", headerIndex + 1, `intermediate build table header must be: ${INTERMEDIATE_INDEX_COLUMNS.join(" | ")}`);
    return { rowsByTag, rowsByPackageVersion };
  }

  let sawSeparator = false;
  const seenNotes = new Map();
  for (let index = headerIndex + 1; index < end; index += 1) {
    const line = lines[index];
    if (!line.trim().includes("|")) continue;
    const cells = line.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((cell) => cell.trim());
    if (!sawSeparator) {
      if (!cells.every((cell) => /^:?-{3,}:?$/.test(cell))) {
        report(issues, "docs/releases/index.md", index + 1, "intermediate build table is missing its separator row");
      } else if (cells.length !== INTERMEDIATE_INDEX_COLUMNS.length) {
        report(issues, "docs/releases/index.md", index + 1, `intermediate build table separator must have ${INTERMEDIATE_INDEX_COLUMNS.length} columns`);
      }
      sawSeparator = true;
      continue;
    }
    const lineNumberHere = index + 1;
    if (cells.length !== INTERMEDIATE_INDEX_COLUMNS.length) {
      report(issues, "docs/releases/index.md", lineNumberHere, `intermediate build row must have ${INTERMEDIATE_INDEX_COLUMNS.length} columns; found ${cells.length}`);
      continue;
    }

    const tagInfo = parseIntermediateTag(cells[0], lineNumberHere, issues);
    const packageInfo = parseIntermediatePackage(cells[1], lineNumberHere, issues);
    if (tagInfo && packageInfo && (tagInfo.numericText !== packageInfo.numericText || tagInfo.letter !== packageInfo.letter)) {
      report(issues, "docs/releases/index.md", lineNumberHere, `intermediate tag 'v${tagInfo.tagLabel}' does not match package version '${packageInfo.raw}'; expected '${tagInfo.numericText}+${tagInfo.letter}'`);
    }

    const state = stripCodeCell(cells[2]);
    if (!["candidate", "validated", "failed"].includes(state)) {
      report(issues, "docs/releases/index.md", lineNumberHere, `intermediate state '${state}' must be candidate, validated, or failed`);
    }

    const noteTarget = markdownLinkTarget(cells[3]);
    let noteText = "";
    if (!noteTarget) {
      report(issues, "docs/releases/index.md", lineNumberHere, "intermediate Note must be a Markdown link such as [v0.6.6a](v0.6.6a.md)");
    } else if (tagInfo) {
      const expectedNote = `v${tagInfo.tagLabel}.md`;
      if (noteTarget !== expectedNote) {
        report(issues, "docs/releases/index.md", lineNumberHere, `intermediate note link '${noteTarget}' must target '${expectedNote}'`);
      }
      if (seenNotes.has(noteTarget)) {
        report(issues, "docs/releases/index.md", lineNumberHere, `duplicate intermediate note link '${noteTarget}'`);
      } else {
        seenNotes.set(noteTarget, lineNumberHere);
      }
      noteText = await readReleaseNote(root, `v${tagInfo.tagLabel}`, `intermediate v${tagInfo.tagLabel}`, issues);
    }

    const candidateSha = stripCodeCell(cells[4]);
    const tagObject = stripCodeCell(cells[5]);
    const peeledSha = stripCodeCell(cells[6]);
    const proofCell = cells[7].trim();
    const proofEmpty = isPlaceholderCell(proofCell);

    if (state === "candidate") {
      if ([cells[4], cells[5], cells[6], cells[7]].some((cell) => stripCodeCell(cell) === "")) {
        report(issues, "docs/releases/index.md", lineNumberHere, `candidate intermediate v${tagInfo?.tagLabel ?? "?"} must use — for fields that do not exist before publication`);
      }
      if (!isPlaceholderCell(cells[4]) || !isPlaceholderCell(cells[5]) || !isPlaceholderCell(cells[6]) || !proofEmpty) {
        report(issues, "docs/releases/index.md", lineNumberHere, `candidate intermediate v${tagInfo?.tagLabel ?? "?"} must not record validation proof before validation; use — for SHA fields and post-tag proof`);
      }
    } else if (state === "validated" || state === "failed") {
      for (const [value, label] of [[candidateSha, "candidate SHA"], [tagObject, "annotated tag object"], [peeledSha, "peeled SHA"]]) {
        if (isPlaceholderCell(value)) {
          report(issues, "docs/releases/index.md", lineNumberHere, `${state} intermediate v${tagInfo?.tagLabel ?? "?"} requires ${label === "annotated tag object" ? "an" : "a"} ${label}`);
        } else if (!COMMIT_SHA.test(value)) {
          report(issues, "docs/releases/index.md", lineNumberHere, `${state} intermediate v${tagInfo?.tagLabel ?? "?"} ${label} must be a 40-character lowercase commit SHA`);
        }
      }
      if (COMMIT_SHA.test(candidateSha) && COMMIT_SHA.test(peeledSha) && candidateSha !== peeledSha) {
        report(issues, "docs/releases/index.md", lineNumberHere, `${state} intermediate v${tagInfo?.tagLabel ?? "?"} peeled SHA must equal its candidate SHA`);
      }
      if (COMMIT_SHA.test(tagObject) && COMMIT_SHA.test(peeledSha) && tagObject === peeledSha) {
        report(issues, "docs/releases/index.md", lineNumberHere, `${state} intermediate v${tagInfo?.tagLabel ?? "?"} annotated tag object must differ from its peeled commit SHA`);
      }
      if (proofEmpty) {
        report(issues, "docs/releases/index.md", lineNumberHere, `${state} intermediate v${tagInfo?.tagLabel ?? "?"} requires a post-tag proof link`);
      } else {
        const proofTarget = markdownLinkTarget(proofCell);
        if (!proofTarget) {
          report(issues, "docs/releases/index.md", lineNumberHere, "post-tag proof must be a Markdown link to the validation record");
        } else {
          const proofWithoutFragment = proofTarget.split("#")[0];
          if (!proofWithoutFragment) {
            report(issues, "docs/releases/index.md", lineNumberHere, `post-tag proof link is missing a file target: ${proofTarget}`);
          } else {
            const proofPath = resolve(root, "docs/releases", proofWithoutFragment);
            const proofRelative = relative(root, proofPath);
            const canonicalSummaries = new Set(LINK_CHECK_FILES.map((file) => resolve(root, file)));
            if (tagInfo) canonicalSummaries.add(resolve(root, "docs/releases", `v${tagInfo.tagLabel}.md`));
            const proofDisplay = proofRelative.split(sep).join("/");
            if (isAbsolute(proofRelative) || proofRelative === ".." || proofRelative.startsWith(`..${sep}`)) {
              report(issues, "docs/releases/index.md", lineNumberHere, `post-tag proof link escapes the repository: ${proofTarget}`);
            } else if (!(await exists(proofPath))) {
              report(issues, "docs/releases/index.md", lineNumberHere, `post-tag proof target does not exist: ${proofTarget}`);
            } else if (canonicalSummaries.has(proofPath)) {
              report(issues, "docs/releases/index.md", lineNumberHere, `post-tag proof must be a separate qualification record, not a canonical summary document: ${proofTarget}`);
            } else if (proofDisplay.startsWith("docs/releases/")) {
              report(issues, "docs/releases/index.md", lineNumberHere, `post-tag proof must be a separate qualification record, not another release note: ${proofTarget}`);
            } else if (tagInfo) {
              let proofText = null;
              try {
                proofText = await readFile(proofPath, "utf8");
              } catch {
                report(issues, "docs/releases/index.md", lineNumberHere, `post-tag proof record is unreadable: ${proofTarget}`);
              }
              if (proofText !== null) {
                const tagToken = `v${tagInfo.tagLabel}`;
                const packageToken = `${tagInfo.numericText}+${tagInfo.letter}`;
                const namesBuild = [tagToken, packageToken].some((token) => {
                  const escaped = escapeRegExp(token);
                  return new RegExp(`(?:^|[^A-Za-z0-9.+-])${escaped}(?![A-Za-z0-9+-]|\\.[A-Za-z0-9])`).test(proofText);
                });
                if (!namesBuild) {
                  report(issues, "docs/releases/index.md", lineNumberHere, `post-tag proof record must name the build ${tagToken} or ${packageToken}: ${proofTarget}`);
                }
              }
            }
          }
        }
      }
    }

    if (tagInfo) {
      const rowPackageVersion = packageInfo?.packageVersion ?? `${tagInfo.numericText}+${tagInfo.letter}`;
      if (rowsByTag.has(tagInfo.tagLabel)) {
        report(issues, "docs/releases/index.md", lineNumberHere, `duplicate intermediate tag v${tagInfo.tagLabel}`);
      } else {
        rowsByTag.set(tagInfo.tagLabel, { state, line: lineNumberHere, packageVersion: rowPackageVersion, tagLabel: tagInfo.tagLabel, noteText });
      }
    }
    if (packageInfo) {
      if (rowsByPackageVersion.has(packageInfo.packageVersion)) {
        report(issues, "docs/releases/index.md", lineNumberHere, `duplicate intermediate package version ${packageInfo.packageVersion}`);
      } else {
        rowsByPackageVersion.set(packageInfo.packageVersion, { state, line: lineNumberHere, tagLabel: tagInfo?.tagLabel, noteText });
      }
    }
  }
  if (!sawSeparator) {
    report(issues, "docs/releases/index.md", headerIndex + 1, "intermediate build table is missing its separator row");
  }
  return { rowsByTag, rowsByPackageVersion };
}

function checkInstallCommand({ file, text, expectedInstall, description, issues }) {
  const installLines = [...text.matchAll(/^pnpm add -D [^\r\n]+$/gm)];
  if (installLines.length !== 1 || installLines[0]?.[0] !== expectedInstall) {
    const line = installLines[0] ? lineNumber(text, installLines[0].index) : 1;
    report(issues, file, line, `${description} install command must be exactly: ${expectedInstall}`);
  }
}

function checkVersionClaim({ file, text, pattern, expected, issues, description, expectedLabel = "validated release" }) {
  const globalPattern = new RegExp(pattern.source, `${pattern.flags}g`);
  const matches = [...text.matchAll(globalPattern)];
  if (matches.length === 0) {
    report(issues, file, 1, `could not find the structured ${description} value`);
    return;
  }
  if (matches.length > 1) {
    report(issues, file, lineNumber(text, matches[1].index), `duplicate structured ${description} values`);
  }

  for (const match of matches) {
    const line = lineNumber(text, match.index);
    const claimedVersion = match[1];
    const linkedVersion = match[2];
    if (claimedVersion !== expected || (linkedVersion && linkedVersion !== expected)) {
      report(issues, file, line, `${description} must match ${expectedLabel} v${expected}`);
    }
  }
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

async function readReleaseNote(root, noteBase, label, issues) {
  const path = `docs/releases/${noteBase}.md`;
  if (!(await exists(resolve(root, path)))) {
    report(issues, "docs/releases/index.md", 1, `${label} release note does not exist: ${path}`);
    return "";
  }

  const text = await readText(root, path, issues);
  if (!new RegExp(`^# Agentic Project Kit ${escapeRegExp(noteBase)}\\s*$`, "m").test(text)) {
    report(issues, path, 1, `${label} release note heading must name ${noteBase}`);
  }
  return text;
}

function checkPrematureValidatedClaim(note, candidateRelease, validatedVersion, issues) {
  // Strip inline Markdown while preserving offsets and line numbers.
  const claimText = normalizeInlineMarkdown(note);
  const noteFile = `docs/releases/${candidateRelease.noteBase}.md`;
  const candidateLabels = [...new Set([candidateRelease.tagLabel, candidateRelease.text])];
  const candidateTokens = candidateLabels.map((label) => `v?${escapeRegExp(label)}`).join("|");
  const candidateToken = new RegExp(String.raw`(?<![A-Za-z0-9.+-])(?:${candidateTokens})(?![A-Za-z0-9+-]|\.[A-Za-z0-9])`, "i");
  const candidateNegation = new RegExp(String.raw`\b(?:not(?:\s+yet)?|never|no\s+longer|no)\s+(?:(?:the|a|an)\s+)?(?:candidate\s+)?(?:${candidateTokens})(?![A-Za-z0-9+-]|\.[A-Za-z0-9])`, "i");

  const versionSource = String.raw`v?\d+\.\d+\.\d+(?:[a-z]|\+[a-z])?`;
  const validationGap = `(?:\\s+(?:for|of)\\s+(?:(?:the\\s+)?(?:candidate\\s+)?${versionSource}(?:\\s+(?:release|build))?))?`;
  const validationModifiers = String.raw`(?:(?:its|the|all|own|successfully|fully|post-tag|pre-tag|final|required|every)\s+)*`;
  const conditionModifiers = String.raw`(?:(?:successful|final|post-tag|pre-tag|full|required|independent)\s+)*`;
  const statusWords = "published|released|releases|available|shipped|ships|shipping|launched|launches|live|installable|installed|downloaded|pushed|uploaded|deployed|tagged|distributed|validated|qualified|public|downloadable|publishes";
  const statusPattern = new RegExp(
    `\\b(?:${statusWords})\\b|` +
      `\\b(?:validation|qualification)\\b${validationGap}\\s+(?:is|has|have|had|was|were)\\s+(?:(?:now|already|fully|successfully|all|finally)\\s+)*(?:complete|completed|finished|done|passed|succeeded|successful|success|green|ready)\\b|` +
      `\\b(?:validation|qualification)\\b${validationGap}\\s+(?:passed|completed|succeeded|finished|done|complete|successful|success)\\b|` +
      `\\b(?:finished|finishes|completes|passed|passes|completed|succeeded|succeeds)\\s+(?:in\\s+)?${validationModifiers}(?:(?:post-tag|pre-tag)\\s+)?(?:validation|qualification|checks?|tests?|gates?)\\b|` +
      `\\b(?:all\\s+)?(?:checks?|tests?|gates?)\\b${validationGap}\\s+(?:(?:has|have|had)\\s+)?(?:all\\s+)?(?:passed|completed|succeeded)\\b|` +
      `\\b(?:all\\s+)?(?:checks?|tests?|gates?)\\b${validationGap}\\s+(?:are|is|were|was)\\s+(?:(?:now|all|officially)\\s+)?green\\b|` +
      `\\b(?:(?:post-tag|pre-tag)\\s+)?(?:validation|qualification)\\s+(?:(?:has|have|had)\\s+)?(?:passed|completed|succeeded|finished)\\b|` +
      `\\bstable\\s+release\\b|` +
      `\\b(?:can|could|may|will|would)\\s+(?:now\\s+)?(?:install|download|obtain|adopt|use|upgrade\\s+to)\\b|` +
      `\\bready\\s+(?:to\\s+(?:install|ship|publish|deploy|release)|for\\s+(?:installation|release|use|distribution|publication)|to\\s+be\\s+(?:installed|shipped|published|released|deployed))\\b|` +
      `\\bis\\s+(?:now\\s+)?ready\\b(?!\\s+(?:for\\s+(?:(?:[A-Za-z-]+\\s+){0,3})(?:review|validation|qualification|testing|inspection|feedback|evaluation|documentation)\\b|to\\s+(?:begin|start|enter|run|undergo)\\b))|\\bis\\s+(?:now\\s+)?green\\b|` +
      `\\b(?:in|on)\\s+(?:the\\s+)?(?:registry|store|marketplace|remote|npm)\\b|` +
      `\\bis\\s+(?:now\\s+)?out\\b(?!\\s+of\\b)`,
    "gi",
  );
  const latestPhrase = /\b(?:latest|newest|current|most\s+recent)\b(?:\s*,?\s*(?:(?:and|or)\s+)?(?:validated|tagged|published|available|installable|stable|qualified|released|supported|production))*\s+(?:release|version|tag|build)(?:\s+(?:tag|version|build))?\b(?!\s+(?:note|notes|process|plan|timeline|history|page|document|file|branch|series|candidate)\b)/gi;
  const latestPredicatePhrase = /\b(?:is|remains?|stays?|became|becomes?|has\s+(?:(?:now|just|already)\s+)?become)\s+(?:(?:now|officially|finally|currently|already|just|fully|publicly|still)\s+)*(?:the\s+)?(?:latest|newest|current|most\s+recent)(?!\s+(?:release\s+candidate|candidate)\b)(?:\s+(?:release|build|version|tag))?\b(?!\s+(?:note|notes|draft|plan|change|commit|patch|test|suite)\b)/gi;
  const stablePredicatePhrase = /\b(?:is|are|was|were|became|becomes?|remains?|stays?|has\s+been|have\s+been|had\s+been|has|have|had)\s+(?:(?:now|already|just|officially|finally|fully|publicly|still)\s+)*(?:(?:been|become|became|marked|declared|promoted|designated|considered)\s+)*(?:(?:as|to|into)\s+)?(?:(?:a|an|the)\s+)?stable(?:\s+(?:release|build|version))?\b/gi;
  const promotionPattern = /\b(?:promoted|elevated|moved|designated|declared|marked|accepted|replaced|replaces|superseded|supersedes)\s+(?:as\s+|to\s+|into\s+)?(?:the\s+)?(?:latest(?:\s+validated)?\s+|newest\s+|current\s+|stable\s+)(?:release|build|version)?\b|\b(?:has\s+)?(?:replac(?:ed|es)|supersed(?:ed|es))\b[^\n;]{0,60}?\bas\s+the\s+(?:latest(?:\s+validated)?|stable|current|newest)\s+(?:release|build|version)\b/gi;
  const subjectPattern = /\b(?:candidate\s+build|candidate|build|release|tag|version)\b/gi;
  const versionTokenPattern = new RegExp(versionSource, "gi");
  const negationAnywhere = /\b(?:not(?!\s+only)|never|no\s+longer|no|none|zero|nothing|neither|nor|cannot|can['’]t)\b|\bnon(?:-|\b)|\w+n['’]t/i;
  const conditionalKeyword = /\b(?:once|when|whenever|if|after|provided|assuming|subject\s+to|contingent\s+(?:on|upon)|awaiting)(?:\s+that)?\b/i;
  const futureKeyword = /\b(?:will|would|shall|should|may|might|must|being|expected\s+to|planned\s+to|scheduled\s+to|going\s+to|set\s+to|to\s+be)\b/i;
  const conditionalAfter = new RegExp(String.raw`\b(?:after|when|whenever|if|once|upon|pending|provided|assuming|subject\s+to|contingent\s+(?:on|upon)|awaiting|post-validation|in\s+the\s+future)\b|\bfollowing\s+${conditionModifiers}(?:validation|qualification|publication|review|approval|checks?|tests?|verification|proof)\b|\bon\s+${conditionModifiers}(?:validation|qualification|publication|release)\b|\bexcept\b`, "i");
  const stableModifier = /\b(?:prior|previous|last|stable|current|latest|newest|earlier|older|existing|already|previously|validated|installable|tagged|released|published|shipped|launched)\s+(?:(?:validated|installable|tagged|stable|released|published|shipped|launched)\s+)*$/i;

  const splitRanges = (text, regex, baseOffset = 0) => {
    const ranges = [];
    let start = 0;
    const pattern = new RegExp(regex.source, regex.flags);
    for (const boundary of text.matchAll(pattern)) {
      if (boundary.index > start) ranges.push({ text: text.slice(start, boundary.index), start: baseOffset + start });
      start = boundary.index + boundary[0].length;
    }
    if (start < text.length) ranges.push({ text: text.slice(start), start: baseOffset + start });
    return ranges;
  };

  const predicateStarter = String.raw`(?:it|this|that|they|these|those|the|a|an|candidate|build|release|tag|version|is|are|was|were|has|have|had|will|would|can|could|should|shall|may|might|must|remains?|stays?|got|became|becomes|finished|completed|passed|succeeded|now|already|currently|officially|publicly|successfully|fully|if|when|whenever|where|unless|although|while|v?\d+)`;
  const predicateBoundary = new RegExp(
    String.raw`(?:\b(?:and|or)\b\s+(?=${predicateStarter}\b)|\b(?:but|however)\b\s+(?!(?:only\s+)?(?:after|when|if|once|until|unless|pending|provided|assuming|following|subject\s+to|contingent|awaiting)\b)(?=\S)|,\s*(?=(?:it|this|that|they|these|those)\b)|(?<!\b(?:after|before|until|unless|when|while|than|unlike|as|for|with|without|of)(?:\s+the)?)\s+(?=v?\d+\.\d+\.\d+(?:[a-z]|\+[a-z])?\s+(?:is|are|was|were|has|have|had|will|would|can|could|should|shall|may|might|must|remains?|stays?|became|becomes|got)\b))`,
    "gi",
  );

  let analysisText = claimText
    .replace(/\(([^()\n]*\b(?:is|are|was|were|has|have|had|will|would|can|could|should|shall|must|remains?|stays?|available|validated|published|released|shipped|launched|installable|green|ready|complete|completed|finished|passed|succeeded)\b[^()\n]*)\)/g, (match, inner) => `;${inner} `)
    .replace(/\b(?:unlike|compared\s+to|versus|vs\.?|than)\s+[^,;\n]+/gi, (phrase) => " ".repeat(phrase.length))
    .replace(/\bif\s+(?:ever|needed|possible|any)\b,?/gi, (phrase) => " ".repeat(phrase.length));
  const normalizedAnalysisText = analysisText.replace(/\n/g, (newline, offset) => {
    const lineStart = analysisText.lastIndexOf("\n", offset - 1) + 1;
    const before = analysisText.slice(lineStart, offset);
    const after = analysisText.slice(offset + 1);
    if (before.trim() === "" || /^[ \t]*(?:\n|[-*+]\s|\d+\.\s|#|```)/.test(after)) return newline;
    return " ";
  });
  const rawSentences = splitRanges(normalizedAnalysisText, /[.!?](?=\s|$)|\n+/g).map((range) => ({
    ...range,
    question: normalizedAnalysisText[range.start + range.text.length] === "?",
  }));
  const sentences = [];
  for (let index = 0; index < rawSentences.length; index += 1) {
    const current = rawSentences[index];
    if (/^\s*(?:once|when|whenever|if|after|before|until|unless|provided|assuming|while)(?:\s+(?:the|a|an))?(?:\s+(?:release|build|candidate|tag|version))?\s*$/i.test(current.text)) {
      while (index + 1 < rawSentences.length && /^\s*$/.test(rawSentences[index + 1].text)) index += 1;
      if (index + 1 < rawSentences.length) {
        const next = rawSentences[index + 1];
        sentences.push({ text: normalizedAnalysisText.slice(current.start, next.start + next.text.length), start: current.start, question: current.question || next.question });
        index += 1;
        continue;
      }
    }
    sentences.push(current);
  }
  let antecedentCandidate = true;
  for (const sentence of sentences) {
    if (sentence.question) continue;
    const sentenceLatestLabel = /\b(?:latest|newest|current)\b(?:\s*,?\s*(?:(?:and|or)\s+)?(?:validated|tagged|published|available|installable|stable|qualified|released|supported|production))*\s+(?:release|version|tag|build)(?:\s+(?:tag|version|build))?\b\s*(?:is\s*)?(?::|—|–|--)\s*(?:(?:the|a|an|our)\s+)?(?:(?:candidate|build|release|version|tag)\s+)*/gi;
    const bareLatestLabel = /\b(?:latest|newest|current)\b\s*(?:is\b\s*(?:(?:the|a|an|our)\s+)?(?:(?:candidate|build|release|version|tag)\s+)*|:\s*(?:(?:the|a|an|our)\s+)?(?:(?:candidate|build|release|version|tag)\s+)*)/gi;
    for (const match of [...sentence.text.matchAll(sentenceLatestLabel), ...sentence.text.matchAll(bareLatestLabel)]) {
      const tail = sentence.text.slice(match.index + match[0].length);
      const versionMatch = tail.match(/^\s*(v?\d+\.\d+\.\d+(?:[a-z]|\+[a-z])?)\b/i);
      if (versionMatch && candidateToken.test(versionMatch[1])) {
        report(issues, noteFile, lineNumber(note, sentence.start + match.index), `candidate note claims latest validated tagged release v${candidateRelease.tagLabel}; canonical validated release is v${validatedVersion}`);
      }
    }
    let clauses;
    if (/^\s*(?:until|unless|before)\b/i.test(sentence.text) || (/^\s*without\b/i.test(sentence.text) && sentence.text.includes(","))) {
      const comma = sentence.text.indexOf(",");
      if (comma !== -1) {
        clauses = [
          { text: sentence.text.slice(0, comma), start: sentence.start, conditional: true },
          { text: sentence.text.slice(comma + 1), start: sentence.start + comma + 1, conditional: false },
        ];
      } else {
        clauses = [{ text: sentence.text, start: sentence.start, conditional: true }];
      }
    } else {
      clauses = splitRanges(sentence.text, /;\s*|:\s*|\s+[—–-]\s+|\s+--\s+|,\s*(?:yet|while|whereas)\s+|\byet\b\s+(?=(?:it|this|that|they|these|those|the|a|an|candidate|build|release|tag|version|is|are|was|were|has|have|had|will|would|can|could|should|shall|may|might|must|v?\d+)\b)|\b(?:while|whereas)\b\s+|\b(?:so|therefore)\b\s+(?=(?:it|this|that|they|these|those|the|a|an|candidate|build|release|tag|version)\b)/gi, sentence.start).map((clause) => ({ ...clause, conditional: false }));
    }
    for (const clause of clauses) {
      const clauseConditional = clause.conditional || /\bwhether\b/i.test(clause.text) || /^\s*(?:once|when|whenever|if(?!\s+(?:ever|needed|possible|any)\b)|after|provided|assuming)\b/i.test(clause.text);
      if (clauseConditional) continue;
      let previousPredicateHadLatestPhrase = false;
      const predicates = splitRanges(clause.text, predicateBoundary, clause.start);
      for (const predicate of predicates) {
        const predicateText = predicate.text;
        const withoutNegatedCandidates = predicateText.replace(new RegExp(candidateNegation.source, "gi"), (match) => " ".repeat(match.length));
        const versions = [...withoutNegatedCandidates.matchAll(new RegExp(versionTokenPattern.source, "gi"))].map((match) => ({
          start: match.index,
          end: match.index + match[0].length,
          candidate: candidateToken.test(match[0]),
        }));
        const candidatePresent = versions.some((version) => version.candidate);
        const stablePresent = versions.some((version) => !version.candidate);
        const subjects = [...predicateText.matchAll(new RegExp(subjectPattern.source, "gi"))];
        const firstSubject = subjects[0];

        let predicateSubject = "neutral";
        if (firstSubject) {
          const beforeSubject = predicateText.slice(0, firstSubject.index);
          const beforeVersions = [...beforeSubject.matchAll(new RegExp(versionTokenPattern.source, "gi"))];
          if (beforeVersions.length > 0) {
            predicateSubject = candidateToken.test(beforeVersions.at(-1)[0]) ? "candidate" : "stable";
          } else {
            const afterSubject = predicateText.slice(firstSubject.index + firstSubject[0].length);
            const afterMatch = afterSubject.match(/^\s+(v?\d+\.\d+\.\d+(?:[a-z]|\+[a-z])?)\b/i);
            if (afterMatch) predicateSubject = candidateToken.test(afterMatch[1]) ? "candidate" : "stable";
            else if (candidatePresent) predicateSubject = "candidate";
            else if (stablePresent) predicateSubject = "stable";
            else predicateSubject = firstSubject[0].toLowerCase() === "release" && stableModifier.test(beforeSubject) ? "stable" : "candidate";
          }
        } else if (versions.length > 0) {
          predicateSubject = versions[0].candidate ? "candidate" : "stable";
        } else if (/\b(?:it|this|that|they|these|those)\b/i.test(predicateText)) {
          predicateSubject = antecedentCandidate ? "candidate" : "neutral";
        } else if (antecedentCandidate) {
          predicateSubject = "candidate";
        }

        const resolveClaimSubject = (matchText, start, end) => {
          if (candidateToken.test(matchText) && !candidateNegation.test(matchText)) return "candidate";
          const matchVersions = [...matchText.matchAll(new RegExp(versionTokenPattern.source, "gi"))];
          if (matchVersions.length > 0) {
            return matchVersions.some((version) => candidateToken.test(version[0])) && !candidateNegation.test(matchText) ? "candidate" : "stable";
          }
          const before = withoutNegatedCandidates.slice(0, start);
          const beforeVersions = [...before.matchAll(new RegExp(versionTokenPattern.source, "gi"))];
          if (beforeVersions.length > 0) {
            return candidateToken.test(beforeVersions.at(-1)[0]) ? "candidate" : "stable";
          }
          const beforeSubjects = [...before.matchAll(new RegExp(subjectPattern.source, "gi"))];
          if (beforeSubjects.length > 0) {
            const subject = beforeSubjects[0];
            return subject[0].toLowerCase() === "release" && stableModifier.test(before.slice(0, subject.index)) ? "stable" : "candidate";
          }
          const after = withoutNegatedCandidates.slice(end);
          const afterVersions = [...after.matchAll(new RegExp(versionTokenPattern.source, "gi"))];
          if (afterVersions.length > 0) {
            return afterVersions.some((version) => candidateToken.test(version[0])) ? "candidate" : "stable";
          }
          if (/\bstable\s+release\b/i.test(matchText)) return "stable";
          if (/\b(?:it|this|that|they|these|those)\b/i.test(predicateText)) {
            return antecedentCandidate ? "candidate" : "neutral";
          }
          return antecedentCandidate ? "candidate" : "neutral";
        };

        const isQualifiedClaim = (start, end, { suffixFuture = false } = {}) => {
          const matchText = predicateText.slice(start, end);
          const prefix = predicateText.slice(0, start);
          const suffix = predicateText.slice(end);
          const localPrefix = prefix.slice(prefix.lastIndexOf(",") + 1);
          if (conditionalKeyword.test(prefix) || conditionalAfter.test(suffix)) return true;
          if (futureKeyword.test(localPrefix) || (suffixFuture && futureKeyword.test(suffix))) return true;
          if (negationAnywhere.test(matchText) || negationAnywhere.test(localPrefix)) return true;
          if (candidateNegation.test(predicateText)) return true;
          return false;
        };

        let latestReported = false;
        const latestMatches = [...predicateText.matchAll(new RegExp(latestPhrase.source, "gi"))];
        const latestPredicateMatches = [...predicateText.matchAll(new RegExp(latestPredicatePhrase.source, "gi"))];
        const stablePredicateMatches = [...predicateText.matchAll(new RegExp(stablePredicatePhrase.source, "gi"))];
        const candidateBeforeAssociation = new RegExp(String.raw`(?:${candidateTokens})(?:\s+(?:release|build|candidate|tag|version))?\s+(?:(?:is|was|stays?|remains?|became|becomes?|has\s+(?:(?:now|just|already)\s+)?become)\s+(?:(?:still|now|currently|already|officially|finally)\s+)*)?(?:(?:the|our|a|an)\s+)?$`, "i");
        const availabilityBridge = String.raw`(?:(?:available|installable|installed|current|live|public|downloadable|stable|validated|published|released)\s+(?:as\s+|at\s+)?)?`;
        const candidateAfterAssociation = new RegExp(
          String.raw`^\s*(?:(?:is|was|stays?|remains?|became|becomes?|has\s+(?:(?:now|just|already)\s+)?become)\s+(?:(?:now|currently|already|still)\s+)?` + availabilityBridge + String.raw`(?:(?:the|a|an)\s+)?(?:(?:candidate|build|release|version)\s+){0,2}|(?:can|could|may)\s+be\s+(?:installed|used|obtained|upgraded)\s+(?:at\s+|as\s+)?(?:(?:the|a|an)\s+)?(?:(?:candidate|build|release|version)\s+){0,2}|(?:,\s*|:\s*|=\s*|—\s*|–\s*|--\s*)(?:(?:the|a|an)\s+)?(?:(?:candidate|build|release|version)\s+){0,2}|[^.;\n]{0,40}?\b(?:is|are|was|were|stays?|remains?|became|becomes?)\b(?:(?!\b(?:being|prepared|planned|pending|future|upcoming)\b)[^.;\n]){0,40}?)(?:${candidateTokens})\b`,
          "i",
        );
        for (const match of latestMatches) {
          const start = match.index;
          const end = start + match[0].length;
          let associated = false;
          if (versions.length > 0) {
            associated = candidateBeforeAssociation.test(predicateText.slice(0, start))
              || candidateAfterAssociation.test(predicateText.slice(end));
          } else {
            associated = predicateSubject === "candidate";
          }
          if (!associated) continue;
          const startLocal = match.index;
          if (isQualifiedClaim(startLocal, startLocal + match[0].length, { suffixFuture: true })) continue;
          report(issues, noteFile, lineNumber(note, predicate.start + startLocal), `candidate note claims latest validated tagged release v${candidateRelease.tagLabel}; canonical validated release is v${validatedVersion}`);
          latestReported = true;
          break;
        }
        if (!latestReported) {
          for (const match of [...latestPredicateMatches, ...stablePredicateMatches]) {
            const start = match.index;
            const end = start + match[0].length;
            if (stablePredicateMatches.includes(match) && !candidateToken.test(predicateText)) continue;
            if (resolveClaimSubject(match[0], start, end) !== "candidate") continue;
            if (isQualifiedClaim(start, end, { suffixFuture: true })) continue;
            report(issues, noteFile, lineNumber(note, predicate.start + start), `candidate note claims latest validated tagged release v${candidateRelease.tagLabel}; canonical validated release is v${validatedVersion}`);
            latestReported = true;
            break;
          }
        }
        if (!latestReported && previousPredicateHadLatestPhrase && /^\s*(?:remains?|stays?)\b/i.test(predicateText) && predicateSubject === "candidate") {
          report(issues, noteFile, lineNumber(note, predicate.start), `candidate note claims latest validated tagged release v${candidateRelease.tagLabel}; canonical validated release is v${validatedVersion}`);
          latestReported = true;
        }
        if (!latestReported && candidateToken.test(predicateText)) {
          for (const match of predicateText.matchAll(new RegExp(promotionPattern.source, "gi"))) {
            const start = match.index;
            const end = start + match[0].length;
            if (isQualifiedClaim(start, end, { suffixFuture: true })) continue;
            report(issues, noteFile, lineNumber(note, predicate.start + start), `candidate note claims latest validated tagged release v${candidateRelease.tagLabel}; canonical validated release is v${validatedVersion}`);
            latestReported = true;
            break;
          }
        }
        if (latestReported) {
          antecedentCandidate = true;
          previousPredicateHadLatestPhrase = true;
          continue;
        }

        const allLatestRanges = [...latestMatches, ...latestPredicateMatches, ...stablePredicateMatches];
        const reportedKinds = new Set();
        for (const match of predicateText.matchAll(new RegExp(statusPattern.source, "gi"))) {
          const start = match.index;
          const end = start + match[0].length;
          if (allLatestRanges.some((latest) => start >= latest.index && end <= latest.index + latest[0].length)) continue;
          const prefix = predicateText.slice(0, start);
          const suffix = predicateText.slice(end);
          if (/^(?:ships|releases|publishes|launches)$/i.test(match[0]) && /^\s+(?:are|is|were|was)\b/i.test(suffix)) continue;
          if (/^\s+(?:candidate\s+build|candidate|build|release|releases|builds|candidates|tags|versions|checks|tests|gates|states?|status(?:es)?|tag|version)\b/i.test(suffix)
            && !/\b(?:is|are|was|were|has|have|had|be|been|become|became|remains?|stays?)\s+(?:(?:a|an|the)\s+)?$/i.test(prefix)
            && !candidateToken.test(prefix)
            && !candidateToken.test(suffix)) continue;
          if (resolveClaimSubject(match[0], start, end) !== "candidate") continue;
          if (isQualifiedClaim(start, end)) continue;

          const isValidation = /validation|qualification|validated|qualified|complete|finished|done|passed|succeeded|green|checks?/i.test(match[0]);
          const kind = isValidation ? "validation" : "publication";
          if (reportedKinds.has(kind)) continue;
          reportedKinds.add(kind);
          if (isValidation) {
            report(issues, noteFile, lineNumber(note, predicate.start + start), `candidate note claims release v${candidateRelease.tagLabel} is already validated before post-tag validation (canonical validated release is v${validatedVersion})`);
          } else {
            report(issues, noteFile, lineNumber(note, predicate.start + start), `candidate note claims release v${candidateRelease.tagLabel} is already published or available; qualify the statement until validation (canonical validated release is v${validatedVersion})`);
          }
        }
        if (predicateSubject === "candidate") antecedentCandidate = true;
        else if (predicateSubject === "stable") antecedentCandidate = false;
        previousPredicateHadLatestPhrase = latestMatches.length > 0;
      }
    }
  }
}

function fencedCodeLines(markdown) {
  const blocks = [];
  const lines = markdown.split(/\r?\n/);
  let fence = null;
  let startLine = 0;
  let current = [];

  for (let index = 0; index < lines.length; index += 1) {
    const opening = lines[index].match(/^\s{0,3}(`{3,}|~{3,})/);
    if (!fence && opening) {
      fence = { marker: opening[1][0], length: opening[1].length };
      startLine = index + 2;
      current = [];
      continue;
    }

    if (fence) {
      const closing = lines[index].match(/^\s{0,3}(`{3,}|~{3,})\s*$/);
      if (closing && closing[1][0] === fence.marker && closing[1].length >= fence.length) {
        blocks.push({ lines: current, startLine });
        fence = null;
        continue;
      }
      current.push(lines[index]);
    }
  }

  return blocks;
}

function contextExamples(markdown) {
  const examples = [];
  const expression = /--context(?:\s+|=)(?:"([^"]*)"|'([^']*)'|([^\s\\]+))/g;
  for (const block of fencedCodeLines(markdown)) {
    const source = block.lines.join("\n");
    for (const match of source.matchAll(expression)) {
      const value = match[1] ?? match[2] ?? match[3] ?? "";
      if (!value || value.startsWith("<")) continue;
      const line = block.startLine + lineNumber(source, match.index) - 1;
      for (const path of value.split(",").map((item) => item.trim()).filter(Boolean)) {
        examples.push({ path, line });
      }
    }
  }
  return examples;
}

function headingSlugs(markdown) {
  const slugs = new Set();
  const counts = new Map();
  const headingPattern = /^\s{0,3}#{1,6}\s+(.+?)\s*#*\s*$/gm;

  for (const match of markdown.matchAll(headingPattern)) {
    const title = match[1]
      .replace(/!?(\[([^\]]*)\])\([^)]*\)/g, "$2")
      .replace(/<[^>]*>/g, "")
      .replace(/`/g, "")
      .trim()
      .toLowerCase();
    const base = title.replace(/[^\p{L}\p{N}\s_-]/gu, "").replace(/\s/g, "-");
    const count = counts.get(base) ?? 0;
    counts.set(base, count + 1);
    slugs.add(count === 0 ? base : `${base}-${count}`);
  }

  return slugs;
}

function markdownLinksOutsideCode(markdown) {
  const links = [];
  let inFence = false;
  const lines = markdown.split(/\r?\n/);
  const linkPattern = /(?<!!)\[[^\]]+\]\(\s*(<[^>]+>|[^)\s]+)(?:\s+[^)]*)?\)/g;

  for (let index = 0; index < lines.length; index += 1) {
    if (/^\s{0,3}(`{3,}|~{3,})/.test(lines[index])) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;

    for (const match of lines[index].matchAll(linkPattern)) {
      const target = (match[1] ?? "").replace(/^<|>$/g, "");
      links.push({ target, line: index + 1 });
    }
  }

  return links;
}

function displayPath(root, path) {
  return relative(root, path).split(sep).join("/") || ".";
}

async function checkMarkdownLinks(root, file, markdown, securityExists, issues) {
  const sourcePath = resolve(root, file);
  for (const { target, line } of markdownLinksOutsideCode(markdown)) {
    if (!target || target.startsWith("//") || /^[a-z][a-z\d+.-]*:/i.test(target)) continue;

    const hashAt = target.indexOf("#");
    const rawPath = hashAt === -1 ? target : target.slice(0, hashAt);
    const rawFragment = hashAt === -1 ? "" : target.slice(hashAt + 1);
    let pathPart;
    let fragment;
    try {
      pathPart = decodeURIComponent(rawPath);
      fragment = decodeURIComponent(rawFragment);
    } catch {
      report(issues, file, line, `link target has invalid percent encoding: ${target}`);
      continue;
    }

    const targetPath = resolve(dirname(sourcePath), pathPart || file.split("/").at(-1));
    const targetDisplay = displayPath(root, targetPath);
    const pathFromRoot = relative(root, targetPath);
    if (isAbsolute(pathFromRoot) || pathFromRoot === ".." || pathFromRoot.startsWith(`..${sep}`)) {
      report(issues, file, line, `link escapes the repository: ${target}`);
      continue;
    }

    if (targetDisplay === "SECURITY.md" && !securityExists) continue;
    if (!(await exists(targetPath))) {
      report(issues, file, line, `relative link target does not exist: ${target}`);
      continue;
    }

    if (!fragment || extname(targetPath).toLowerCase() !== ".md") continue;

    let targetMarkdown;
    try {
      targetMarkdown = await readFile(targetPath, "utf8");
    } catch {
      report(issues, file, line, `cannot read Markdown link target: ${target}`);
      continue;
    }

    if (!headingSlugs(targetMarkdown).has(fragment)) {
      report(issues, file, line, `Markdown anchor does not exist in ${targetDisplay}: #${fragment}`);
    }
  }
}

async function collectTaskStates(root, issues) {
  const states = new Map();
  const taskRoot = resolve(root, ".tasks");

  async function visit(directory) {
    let entries;
    try {
      entries = await readdir(directory, { withFileTypes: true });
    } catch {
      report(issues, ".tasks", 1, "task directory is missing or unreadable");
      return;
    }

    for (const entry of entries) {
      const path = resolve(directory, entry.name);
      if (entry.isDirectory()) {
        await visit(path);
        continue;
      }
      if (!entry.isFile() || !/^\d{4,}-.+\.md$/.test(entry.name)) continue;

      const match = entry.name.match(/^(\d{4,})-/);
      const taskId = match?.[1];
      if (!taskId) continue;
      if (states.has(taskId)) {
        report(issues, displayPath(root, path), 1, `duplicate task ID ${taskId} in task files`);
        continue;
      }

      let contents;
      try {
        contents = await readFile(path, "utf8");
      } catch {
        report(issues, displayPath(root, path), 1, "task file is unreadable");
        continue;
      }
      const state = contents.match(/^State:\s*(\S+)\s*$/m)?.[1];
      if (!state) {
        report(issues, displayPath(root, path), 1, "task State metadata is missing");
        continue;
      }
      if (!TASK_STATES.has(state)) {
        report(issues, displayPath(root, path), 1, `task has unsupported State metadata '${state}'`);
        continue;
      }
      states.set(taskId, { state, path: displayPath(root, path) });
    }
  }

  await visit(taskRoot);
  return states;
}

function checkRoadmapTaskStates(root, markdown, states, issues) {
  const lines = markdown.split(/\r?\n/);
  const headingIndex = lines.findIndex((line) => line.trim() === "### Task state rows");
  if (headingIndex === -1) {
    report(issues, "docs/roadmap.md", 1, "missing the structured '### Task state rows' section");
    return;
  }

  let tableHeader = false;
  let rowCount = 0;
  const seenIds = new Set();
  for (let index = headingIndex + 1; index < lines.length; index += 1) {
    const line = lines[index];
    if (/^#{1,6}\s/.test(line)) break;
    if (!line.trim().startsWith("|")) continue;

    const cells = line.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((cell) => cell.trim());
    if (!tableHeader) {
      if (cells.join("|") !== "Workstream|Task|State|Contract") {
        report(issues, "docs/roadmap.md", index + 1, "task state table must have Workstream, Task, State, and Contract columns");
      }
      tableHeader = true;
      continue;
    }
    if (cells.every((cell) => /^:?-{3,}:?$/.test(cell))) continue;
    rowCount += 1;

    if (cells.length !== 4 || !/^\d{4,}$/.test(cells[1] ?? "")) {
      report(issues, "docs/roadmap.md", index + 1, "task state row must identify one four-digit task ID and one contract link");
      continue;
    }

    const taskId = cells[1];
    const declaredState = cells[2];
    if (seenIds.has(taskId)) {
      report(issues, "docs/roadmap.md", index + 1, `task ${taskId} appears more than once in the state table`);
      continue;
    }
    seenIds.add(taskId);

    if (!TASK_STATES.has(declaredState)) {
      const task = states.get(taskId);
      if (declaredState === "planned" && task?.state === "done") {
        report(issues, "docs/roadmap.md", index + 1, `completed task ${taskId} is labeled 'planned'; use 'done'`);
      } else {
        report(issues, "docs/roadmap.md", index + 1, `task ${taskId} has unsupported roadmap state '${declaredState}'`);
      }
      continue;
    }

    const contractTarget = cells[3].match(/\[[^\]]+\]\(([^)]+)\)/)?.[1];
    const contractPath = contractTarget ? resolve(dirname(resolve(root, "docs/roadmap.md")), contractTarget) : null;
    if (!contractPath || !/^\d{4,}-.+\.md$/.test(contractPath.split(sep).at(-1) ?? "") || !contractPath.split(sep).at(-1).startsWith(`${taskId}-`)) {
      report(issues, "docs/roadmap.md", index + 1, `task ${taskId} must link its matching task contract`);
      continue;
    }

    const task = states.get(taskId);
    if (!task) {
      report(issues, "docs/roadmap.md", index + 1, `task ${taskId} is listed but no matching task file was discovered`);
      continue;
    }
    if (task.state !== declaredState) {
      if (task.state === "done" && (declaredState === "todo" || declaredState === "doing")) {
        report(issues, "docs/roadmap.md", index + 1, `completed task ${taskId} is labeled '${declaredState}'; use 'done'`);
      } else {
        report(issues, "docs/roadmap.md", index + 1, `task ${taskId} is labeled '${declaredState}' but its contract says '${task.state}'`);
      }
    }
  }

  if (!tableHeader) report(issues, "docs/roadmap.md", headingIndex + 1, "task state table is missing its header");
  if (rowCount === 0) report(issues, "docs/roadmap.md", headingIndex + 1, "task state table must list at least one task");
}

function checkCliReference(markdown, expectedReference, issues) {
  const start = markdown.indexOf(CLI_REFERENCE_START);
  const end = markdown.indexOf(CLI_REFERENCE_END);
  if (start === -1 || end === -1 || end < start || markdown.indexOf(CLI_REFERENCE_START, start + 1) !== -1 || markdown.indexOf(CLI_REFERENCE_END, end + 1) !== -1) {
    report(issues, "docs/cli-commands.md", 1, "CLI reference markers are missing, duplicated, or out of order");
    return;
  }

  const actual = markdown.slice(start, end + CLI_REFERENCE_END.length);
  if (actual !== expectedReference) {
    report(issues, "docs/cli-commands.md", lineNumber(markdown, start), "CLI reference is stale; regenerate it from src/cli/command-registry.ts");
  }
}

export async function checkDocumentationConsistency(root, expectedCliReference) {
  const issues = [];
  const packagePath = resolve(root, "package.json");
  let packageData;
  try {
    packageData = JSON.parse(await readFile(packagePath, "utf8"));
  } catch {
    report(issues, "package.json", 1, "package metadata is missing or invalid JSON");
    return issues;
  }

  const packageRelease = packageVersion(packageData, "package.json", issues);
  const version = packageRelease?.text ?? "";
  const qualityScript = packageData.scripts?.quality;
  if (typeof qualityScript !== "string" || !qualityScript.includes("node scripts/check-docs-consistency.mjs")) {
    report(issues, "package.json", 1, "the quality script must run node scripts/check-docs-consistency.mjs");
  }
  const qualityWorkflow = await readText(root, ".github/workflows/quality.yml", issues);
  if (!/^\s+run:\s+pnpm (?:quality|release:check)\s*$/m.test(qualityWorkflow)) {
    report(issues, ".github/workflows/quality.yml", 1, "the hosted quality workflow must run pnpm quality or its authoritative release:check composition");
  }

  const documents = new Map();
  for (const file of new Set([
    ...LINK_CHECK_FILES,
    "docs/releases/index.md",
    "docs/product/maturity-and-compatibility.md",
    "docs/cli-commands.md",
  ])) {
    documents.set(file, await readText(root, file, issues));
  }

  const readme = documents.get("README.md") ?? "";
  const gettingStarted = documents.get("docs/getting-started.md") ?? "";
  const changelog = documents.get("CHANGELOG.md") ?? "";
  const index = documents.get("docs/index.md") ?? "";
  const roadmap = documents.get("docs/roadmap.md") ?? "";
  const progress = documents.get("docs/progress.md") ?? "";
  const scope = documents.get("docs/scope.md") ?? "";
  const releaseIndex = documents.get("docs/releases/index.md") ?? "";
  const maturity = documents.get("docs/product/maturity-and-compatibility.md") ?? "";
  const cliReference = documents.get("docs/cli-commands.md") ?? "";
  const validatedRelease = validatedReleaseVersion(releaseIndex, issues);
  const validatedVersion = validatedRelease?.text ?? "";
  checkStableReleaseTable(releaseIndex, issues);
  const intermediateIndex = await checkIntermediateIndex(root, releaseIndex, issues);

  if (packageRelease && validatedRelease && compareVersions(packageRelease, validatedRelease) < 0) {
    report(issues, "package.json", 1, `package version ${version} is below the latest validated release v${validatedVersion}`);
  }

  const versionClaims = [
    {
      file: "README.md",
      text: readme,
      pattern: /The current validated installable release is \[v(\d+\.\d+\.\d+)\]\(docs\/releases\/v(\d+\.\d+\.\d+)\.md\)/,
      description: "validated release and note link",
    },
    {
      file: "CHANGELOG.md",
      text: changelog,
      pattern: /\[v(\d+\.\d+\.\d+)\]\(docs\/releases\/v(\d+\.\d+\.\d+)\.md\) is the latest validated installable release/,
      description: "changelog latest validated release and note link",
    },
    {
      file: "docs/product/maturity-and-compatibility.md",
      text: maturity,
      pattern: /latest validated, installable release at this policy snapshot is `v(\d+\.\d+\.\d+)`/i,
      description: "latest validated release",
    },
    {
      file: "docs/product/maturity-and-compatibility.md",
      text: maturity,
      pattern: /\| Package release \| `v(\d+\.\d+\.\d+)` is the latest validated Git-tag release/,
      description: "maturity-policy validated Git-tag release",
    },
    {
      file: "docs/roadmap.md",
      text: roadmap,
      pattern: /\[v(\d+\.\d+\.\d+)\]\(releases\/v(\d+\.\d+\.\d+)\.md\) is the latest validated installable release/,
      description: "latest roadmap release and note link",
    },
    {
      file: "docs/progress.md",
      text: progress,
      pattern: /The latest validated, installable release is \[v(\d+\.\d+\.\d+)\]\(releases\/v(\d+\.\d+\.\d+)\.md\)/,
      description: "progress latest validated release and note link",
    },
    {
      file: "docs/scope.md",
      text: scope,
      pattern: /The latest validated installable release is \[v(\d+\.\d+\.\d+)\]\(releases\/v(\d+\.\d+\.\d+)\.md\)/,
      description: "scope latest validated release and note link",
    },
    {
      file: "docs/index.md",
      text: index,
      pattern: /\[Latest Release: v(\d+\.\d+\.\d+)\]\(releases\/v(\d+\.\d+\.\d+)\.md\)/,
      description: "documentation-home latest release and note link",
    },
    {
      file: "docs/releases/index.md",
      text: releaseIndex,
      pattern: /The latest validated tagged release is \[v(\d+\.\d+\.\d+)\]\(v(\d+\.\d+\.\d+)\.md\)/,
      description: "release-index validated tag and release note link",
    },
  ];
  if (validatedVersion) {
    for (const claim of versionClaims) checkVersionClaim({ ...claim, expected: validatedVersion, issues });

    const tagRows = releaseIndex.split(/\r?\n/).filter((line) => line.startsWith(`| \`v${validatedVersion}\` |`));
    if (tagRows.length === 0) {
      report(issues, "docs/releases/index.md", 1, `versioned release table is missing validated tag v${validatedVersion}`);
    } else if (tagRows.length > 1) {
      report(issues, "docs/releases/index.md", lineNumber(releaseIndex, releaseIndex.indexOf(tagRows[1])), `validated tag v${validatedVersion} appears more than once in the release table`);
    } else if (!tagRows[0].includes(`[v${validatedVersion} release note](v${validatedVersion}.md)`)) {
      report(issues, "docs/releases/index.md", lineNumber(releaseIndex, releaseIndex.indexOf(tagRows[0])), `v${validatedVersion} row must link its matching versioned release note`);
    }

    await readReleaseNote(root, `v${validatedVersion}`, "validated", issues);
  }

  const packageClaim = /The current package\/candidate version is `([^`]+)`\./;
  let packageNote = "";
  let packageIntermediateState = null;
  if (packageRelease) {
    checkVersionClaim({
      file: "docs/releases/index.md",
      text: releaseIndex,
      pattern: packageClaim,
      expected: version,
      expectedLabel: "package.json version",
      description: "current package/candidate version",
      issues,
    });
    packageNote = await readReleaseNote(root, packageRelease.noteBase, "package candidate", issues);
    if (packageRelease.kind === "intermediate") {
      const row = intermediateIndex.rowsByPackageVersion.get(packageRelease.text);
      if (!row || row.tagLabel !== packageRelease.tagLabel) {
        report(issues, "package.json", 1, `package intermediate version ${packageRelease.text} is not recorded in the intermediate index with tag v${packageRelease.tagLabel}`);
      } else {
        packageIntermediateState = row.state;
        if (row.state === "failed") {
          report(issues, "package.json", 1, `package intermediate version ${packageRelease.text} is marked failed in the intermediate index`);
        }
      }
    }
  }

  if (validatedVersion && packageRelease && validatedRelease) {
    const packageOrder = compareVersions(packageRelease, validatedRelease);
    const packageNeedsPrematureCheck = packageRelease.kind === "intermediate"
      ? packageIntermediateState === null || isPrematureIntermediateState(packageIntermediateState)
      : packageOrder > 0;
    for (const row of intermediateIndex.rowsByTag.values()) {
      if (!row.noteText || !isPrematureIntermediateState(row.state)) continue;
      if (packageRelease.kind === "intermediate" && row.packageVersion === packageRelease.text) continue;
      checkPrematureValidatedClaim(row.noteText, {
        tagLabel: row.tagLabel,
        text: row.packageVersion,
        noteBase: `v${row.tagLabel}`,
      }, validatedVersion, issues);
    }
    if (packageNeedsPrematureCheck) checkPrematureValidatedClaim(packageNote, packageRelease, validatedVersion, issues);
  }

  if (validatedVersion) {
    const repositoryUrl = typeof packageData.repository === "string" ? packageData.repository : packageData.repository?.url;
    if (typeof packageData.name !== "string" || typeof repositoryUrl !== "string" || !repositoryUrl) {
      report(issues, "package.json", 1, "package name and repository URL are required to derive the canonical stable install command");
    } else {
      const gitUrl = repositoryUrl.startsWith("git+") ? repositoryUrl : `git+${repositoryUrl}`;
      const expectedInstall = `pnpm add -D ${packageData.name}@${gitUrl}#v${validatedVersion}`;
      checkInstallCommand({ file: "README.md", text: readme, expectedInstall, description: "quickstart", issues });
      checkInstallCommand({ file: "docs/getting-started.md", text: gettingStarted, expectedInstall, description: "getting-started", issues });
    }
  }

  const cliReferenceStart = cliReference.indexOf(CLI_REFERENCE_START);
  const taskStates = await collectTaskStates(root, issues);
  checkRoadmapTaskStates(root, roadmap, taskStates, issues);
  if (typeof expectedCliReference === "string") checkCliReference(cliReference, expectedCliReference, issues);
  else report(issues, "src/cli/command-registry.ts", 1, "could not load the canonical CLI reference renderer");

  const examples = contextExamples(cliReference);
  if (examples.length === 0) {
    report(issues, "docs/cli-commands.md", cliReferenceStart === -1 ? 1 : lineNumber(cliReference, cliReferenceStart), "document at least one fenced --context path example");
  }
  for (const example of examples) {
    if (!(await exists(resolve(root, example.path)))) {
      report(issues, "docs/cli-commands.md", example.line, `documented --context path does not exist: ${example.path}`);
    }
  }

  const securityExists = await exists(resolve(root, "SECURITY.md"));
  for (const file of LINK_CHECK_FILES) {
    await checkMarkdownLinks(root, file, documents.get(file) ?? "", securityExists, issues);
  }

  return issues;
}

async function main() {
  const { register } = await import("tsx/esm/api");
  register();
  const { renderCliReferenceSection } = await import("../src/cli/command-registry.ts");
  const issues = await checkDocumentationConsistency(process.cwd(), renderCliReferenceSection());

  if (issues.length > 0) {
    console.error(issues.join("\n"));
    process.exitCode = 1;
    return;
  }

  console.log("Documentation consistency: pass");
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main();
}
