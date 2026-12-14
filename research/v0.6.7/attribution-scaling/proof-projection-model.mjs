function prototype({ rows, complete = true, headStable = true, tailConflict = false }, mode) {
  const entries = rows.reduce((n, row) => n + row.paths.length, 0);
  const presentation = {count: rows.length, entries, prefix: [], truncated: rows.length > 16 || entries > 128};
  let remaining = 128;
  for (const row of rows.slice(0, 16)) {
    if (!remaining) break;
    const paths = row.paths.slice(0, remaining);
    presentation.prefix.push({sha: row.sha, paths});
    remaining -= paths.length;
  }
  const refuse = reason => ({status: "REFUSED", reason, presentation});
  if (!complete || !headStable) return refuse("witness");
  if (mode === "coupled" && presentation.truncated) return refuse("presentation-bound");
  if (tailConflict) return refuse("ownership-conflict");
  return {status: "PROVED", exclusions: rows.flatMap(row => row.paths), presentation};
}
const rows = Array.from({length:18}, (_, i) => ({
  sha: "synthetic-" + i,
  paths: Array.from({length:i < 3 ? 6 : 5}, (_,j) => i+"/"+j)
}));
const cases = [
  ["18/93", {}, ["REFUSED","PROVED",null,93,16]],
  ["tail conflict", {tailConflict:true}, ["REFUSED","REFUSED","ownership-conflict",null,16]],
  ["incomplete", {complete:false}, ["REFUSED","REFUSED","witness",null,16]],
  ["changed HEAD", {headStable:false}, ["REFUSED","REFUSED","witness",null,16]],
  ["short range", {rows:rows.slice(0,15)}, ["PROVED","PROVED",null,78,15]]
];
for (const [name, extra, expected] of cases) {
  const a = prototype({rows,...extra}, "coupled"), b = prototype({rows,...extra}, "split");
  const got = [a.status,b.status,b.reason??null,b.exclusions?.length??null,b.presentation.prefix.length];
  if (JSON.stringify(got)!==JSON.stringify(expected)) throw new Error(name);
  console.log(JSON.stringify([name,...got]));
}
