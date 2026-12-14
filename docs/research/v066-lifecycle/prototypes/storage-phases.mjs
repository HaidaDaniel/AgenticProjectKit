import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {appendFileSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync} from 'node:fs';
import {release, tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {fileURLToPath} from 'node:url';

const [engine, sourcesArg, pattern] = process.argv.slice(2);
const engines = ['jsonl', 'offset-index', 'segments', 'sqlite', 'hybrid'];
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
if (!engine) {
  const samples = [];
  for (const [sources, pattern] of [[0,'unique'],[8,'unique'],[31,'unique'],[32,'unique'],[33,'unique'],[100,'unique'],[100,'duplicate']]) {
    for (let repeat = 0; repeat < 9; repeat++) {
      for (const name of engines) {
        const run = spawnSync(process.execPath, [fileURLToPath(import.meta.url), name, sources, pattern], {encoding:'utf8'});
        assert.equal(run.status, 0, run.stderr);
        samples.push({...JSON.parse(run.stdout), repeat});
      }
    }
  }
  console.log(JSON.stringify({node:process.version,kernel:release(),sqlite:new DatabaseSync(':memory:').prepare('select sqlite_version() as version').get().version,samples}, null, 2));
} else {
  const sources = Number(sourcesArg);
  const root = mkdtempSync(join(tmpdir(), 'apk-storage-'));
  const path = name => join(root, name);
  const times = {};
  const phase = (name, operation) => {
    const start = performance.now();
    const value = operation();
    times[name] = performance.now() - start;
    return value;
  };
  const inputs = Array.from({length:sources}, (_, source) =>
    Array.from({length:200}, (_, row) => JSON.stringify({
      id: (pattern === 'duplicate' ? 0 : source)*200 + row,
      task: row % 50,
      proof: 'a'.repeat(640),
    })).join('\n') + '\n');
  const dbName = engine === 'sqlite' ? 'authority.db' : 'lookup.db';
  const dbOpen = () => new DatabaseSync(path(dbName));
  const createTable = db => db.exec('create table records (source integer, row integer, id integer, task integer, payload text, primary key(source,row)); create index by_task on records(task);');
  const insert = (db, payloads, includePayload) => {
    const statement = db.prepare('insert into records values (?, ?, ?, ?, ?)');
    db.exec('begin');
    payloads.forEach((bytes, source) => bytes.trimEnd().split('\n').forEach((line, row) => {
      const record = JSON.parse(line);
      statement.run(source, row, record.id, record.task, includePayload ? line : null);
    }));
    db.exec('commit');
  };
  const rawSources = () => inputs.map((_, source) => readFileSync(path('source-'+source), 'utf8'));
  const build = () => {
    if (engine === 'offset-index') {
      const index = {};
      rawSources().forEach((bytes, source) => {
        let offset = 0;
        let row = 0;
        for (const line of bytes.trimEnd().split('\n')) {
          const length = Buffer.byteLength(line);
          (index[JSON.parse(line).task] ??= []).push([source, row++, offset, length]);
          offset += length + 1;
        }
      });
      writeFileSync(path('index.json'), JSON.stringify(index));
    } else if (engine === 'hybrid') {
      const db = dbOpen();
      createTable(db);
      insert(db, rawSources(), false);
      db.close();
    }
  };
  try {
    phase('initialWriteMs', () => {
      if (engine === 'sqlite') {
        const db = dbOpen();
        createTable(db);
        insert(db, inputs, true);
        db.close();
      } else if (engine === 'segments') {
        mkdirSync(path('segments'));
        const stored = new Set();
        const manifest = inputs.map(bytes => {
          const digest = hash(bytes);
          if (!stored.has(digest)) {
            writeFileSync(path('segments/'+digest), bytes);
            stored.add(digest);
          }
          return digest;
        });
        writeFileSync(path('manifest.json'), JSON.stringify(manifest));
      } else {
        inputs.forEach((bytes, source) => appendFileSync(path('source-'+source), bytes));
        build();
      }
    });
    const bytesIn = dir => readdirSync(dir, {withFileTypes:true}).reduce((total, entry) => {
      const file = join(dir, entry.name);
      return total + (entry.isDirectory() ? bytesIn(file) : statSync(file).size);
    }, 0);
    const storageBytes = bytesIn(root);
    const lookup = () => {
      if (engine === 'sqlite' || engine === 'hybrid') {
        const db = dbOpen();
        const rows = db.prepare('select source,row,payload from records where task=7').all();
        db.close();
        const files = new Map();
        return rows.map(({source,row,payload}) => {
          if (payload !== null) return { source, row, record: JSON.parse(payload) };
          if (!files.has(source)) files.set(source,readFileSync(path('source-'+source),'utf8').split('\n'));
          return { source, row, record: JSON.parse(files.get(source)[row]) };
        });
      }
      if (engine === 'offset-index') {
        const index = JSON.parse(readFileSync(path('index.json'),'utf8'));
        const files = new Map();
        return (index[7] ?? []).map(([source,row,offset,length]) => {
          if (!files.has(source)) files.set(source,readFileSync(path('source-'+source)));
          return { source, row, record: JSON.parse(files.get(source).subarray(offset,offset+length)) };
        });
      }
      const bytes = engine === 'segments'
        ? JSON.parse(readFileSync(path('manifest.json'),'utf8')).map(id => readFileSync(path('segments/'+id),'utf8'))
        : rawSources();
      return scan(bytes);
    };
    const scan = sources => sources.flatMap((bytes, source) => bytes.trimEnd().split('\n')
      .map((line, row) => ({ source, row, record: JSON.parse(line) }))
      .filter(({ record }) => record.task === 7));
    const expected = scan(inputs);
    const byLocation = (a, b) => a.source - b.source || a.row - b.row;
    const compare = actual => assert.deepEqual(actual.sort(byLocation), expected);
    compare(phase('firstReadMs',lookup));
    compare(phase('repeatReadMs',lookup));
    if (engine === 'hybrid' || engine === 'offset-index') {
      rmSync(path(engine === 'hybrid' ? dbName : 'index.json'));
      phase('rebuildMs',build);
      compare(lookup());
    }
    console.log(JSON.stringify({engine,sources,pattern,...times,storageBytes,peakRssKiB:process.resourceUsage().maxRSS}));
  } finally {
    rmSync(root,{recursive:true,force:true});
  }
}
