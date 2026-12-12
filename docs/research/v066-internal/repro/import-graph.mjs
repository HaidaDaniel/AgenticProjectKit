// Durable reproducer for the 0371 import graph. Run from the repository root.
// It resolves relative file imports (including dynamic import literals) but not
// directory-index imports or type-only named re-export declarations; current
// source does not exercise those cases. Output is the value/type/combined SCC set.
import ts from "typescript";
import { readFile, readdir } from "node:fs/promises";
import { dirname, join, relative, resolve } from "node:path";

const root = process.cwd();
async function files(dir) {
  const out = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...await files(path));
    else if (entry.name.endsWith(".ts") && !entry.name.endsWith(".test.ts")) out.push(path);
  }
  return out;
}
const source = await files(join(root, "src"));
const sourceSet = new Set(source);
const value = new Map(), type = new Map();
for (const file of source) {
  const sf = ts.createSourceFile(file, await readFile(file, "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const v = [], t = [];
  const add = (spec, isType) => {
    if (!spec.startsWith(".")) return;
    let target = resolve(dirname(file), spec);
    if (target.endsWith(".js")) target = `${target.slice(0, -3)}.ts`;
    else if (!target.endsWith(".ts")) target += ".ts";
    if (!sourceSet.has(target)) return;
    (isType ? t : v).push(relative(root, target));
  };
  const visit = (node) => {
    if (ts.isImportDeclaration(node) && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier)) {
      const clause = node.importClause;
      const typeOnly = clause?.isTypeOnly === true || (clause?.namedBindings && ts.isNamedImports(clause.namedBindings)
        && clause.namedBindings.elements.length > 0 && clause.namedBindings.elements.every((e) => e.isTypeOnly));
      add(node.moduleSpecifier.text, typeOnly);
    } else if (ts.isExportDeclaration(node) && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier)) {
      add(node.moduleSpecifier.text, node.isTypeOnly === true);
    } else if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) {
      const arg = node.arguments[0];
      if (arg && ts.isStringLiteral(arg)) add(arg.text, false);
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  value.set(relative(root, file), [...new Set(v)]);
  type.set(relative(root, file), [...new Set(t)]);
}
function sccs(graph) {
  let index = 0; const stack = [], on = new Set(), idx = new Map(), low = new Map(), out = [];
  function strong(v) {
    idx.set(v, index); low.set(v, index); index += 1; stack.push(v); on.add(v);
    for (const w of graph.get(v) ?? []) {
      if (!idx.has(w)) { strong(w); low.set(v, Math.min(low.get(v), low.get(w))); }
      else if (on.has(w)) low.set(v, Math.min(low.get(v), idx.get(w)));
    }
    if (low.get(v) === idx.get(v)) {
      const c = []; let w;
      do { w = stack.pop(); on.delete(w); c.push(w); } while (w !== v);
      if (c.length > 1) out.push(c.sort());
    }
  }
  for (const v of graph.keys()) if (!idx.has(v)) strong(v);
  return out;
}
const valuePairs = new Set(); for (const [f, e] of value) for (const t of e) valuePairs.add(`${f}->${t}`);
const typePairs = new Set(); for (const [f, e] of type) for (const t of e) typePairs.add(`${f}->${t}`);
const overlap = [...valuePairs].filter((p) => typePairs.has(p)).length;
const combined = new Map(); for (const f of value.keys()) combined.set(f, [...new Set([...(value.get(f) ?? []), ...(type.get(f) ?? [])])]);
console.log(JSON.stringify({
  valuePairs: valuePairs.size,
  typePairs: typePairs.size,
  overlapPairs: overlap,
  typeOnlyOnlyPairs: typePairs.size - overlap,
  uniquePairs: new Set([...valuePairs, ...typePairs]).size,
  valueSccs: sccs(value),
  combinedSccs: sccs(combined),
}, null, 2));
