/**
 * Every place that stores a row of a note, points one at a file, or lets a trace say which files it wrote. Such a row or trace of a
 * private space can close a file to everybody else, so a new place needs a way into tests/unit/knowledge/a-private-token-takes-no-file.test.ts
 * (its name here), or a reason why no caller of a private space reaches somebody's file through it.
 */
import { expect, test } from 'bun:test';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = join(import.meta.dir, '..', '..');
const sources = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', 'src', 'cli/src', 'tools', 'services', 'workers'], { cwd: ROOT, encoding: 'utf8' })
  .split('\n').filter((file) => /\.([cm]?tsx?|m?js|py|sql)$/.test(file) && !/\.test\.|(^|\/)tests?\//.test(file)).sort();
const textOf = (file: string) => { try { return readFileSync(join(ROOT, file), 'utf8'); } catch { return ''; } };
const doors = readFileSync(join(ROOT, 'tests/unit/knowledge/a-private-token-takes-no-file.test.ts'), 'utf8');

const TABLE = String.raw`["\x60]?oracle_documents\b`;
const PATTERNS = {
  stores: new RegExp(String.raw`\binsert\(\s*(?:\w+\.)?oracleDocuments\s*\)|\b(?:INSERT(?:\s+OR\s+\w+)?|REPLACE)\s+INTO\s+${TABLE}`, 'i'),
  'changes whose it is, or its file': new RegExp(String.raw`\bUPDATE\s+(?:OR\s+\w+\s+)?${TABLE}\s+SET(?:(?!\bWHERE\b)[^;])*?\b(?:source_file|tenant_id|id)\s*=|\bupdate\(\s*(?:\w+\.)?oracleDocuments\s*\)`, 'i'),
  'says what a trace wrote, or whose it is': /\binsert\(\s*(?:\w+\.)?traceLog\s*\)|\bINSERT(?:\s+OR\s+\w+)?\s+INTO\s+trace_log\b|\bUPDATE\s+trace_log\s+SET\s+(?:tenant_id|found_learnings|\$\{)/i,
  'calls the shared store': /(?<!function )\b(?:storeDocuments|storeSqliteDocuments|storeLearning|importVaultDocuments)\(/,
} as const;
type Entry = { door: string[] } | { why: string };
const RUN = { why: 'an index run: what is not the space\'s is left out before (leave-out.ts), and a member runs its own folder and projects only' };
const OWN_VALUE = { why: 'writes no source_file and no space: marks, tiers, times, projects' };

const PLACES: Record<keyof typeof PATTERNS, Record<string, Entry>> = {
  stores: {
    'src/arra/init-from.ts': { why: 'fills a new database with rows of the default space' },
    'src/arra/vault-index.ts': { why: 'files of a hub, under hub:<vault>/: no path of this server' },
    'src/cli/commands/import.ts': { door: ['arra-cli import'] },
    'src/cli/commands/seed.ts': { why: 'development samples, only ever for the default space' },
    'src/indexer-preservation/setup.ts': { why: 'rows of a test database' },
    'src/indexer/learn-doc-source.ts': { door: ['host.documents.index'] },
    'src/indexer/write-doc.ts': RUN,
    'src/learn/store-note.ts': { door: ['POST /api/learn', 'POST /api/learn with the id of its file', 'POST /api/research/note', 'a trace, then its distill'] },
    'src/routes/files/doc-create.ts': { door: ['POST /api/doc', 'POST /api/doc with the id of its file'] },
    'src/tools/learn.ts': { door: ['oracle_learn', 'host.documents.learn', 'host.documents.learn with the id of its file', 'oracle_research_note', 'the remember tool of a tier'] },
  },
  'changes whose it is, or its file': {
    'src/cli/commands/seed.ts': { why: 'development samples, only ever for the default space' },
    'src/cli/notes/give-to.ts': { why: 'the move: a distilled note goes to the space of its trace' },
    'src/cli/notes/move-private.ts': { why: 'the move: into the space\'s own folder' },
    'src/indexer/reindex-state.ts': OWN_VALUE, 'src/routes/files/doc-update.ts': OWN_VALUE, 'src/scripts/fix-oracle-learn-project.ts': OWN_VALUE, 'src/server/logging.ts': OWN_VALUE,
    'src/storage/drizzle-sqlite.ts': OWN_VALUE, 'src/tools/supersede.ts': { door: ['oracle_supersede'] }, 'src/verify/handler.ts': OWN_VALUE,
    'src/routes/learn/crud.ts': { door: ['PUT /api/learn/:id'] },
  },
  'says what a trace wrote, or whose it is': {
    'src/cli/notes/move-private.ts': { why: 'the move: the new name of a file that moved' },
    'src/indexer/forget-private-ids.ts': { why: 'takes names out, adds none' },
    'src/trace/session-adopt.ts': { why: 'takes no trace that wrote a file' },
    'src/trace/session-put.ts': { why: 'stores an empty list' },
    'src/trace/store.ts': { door: ['POST /api/traces', 'oracle_trace, asked as its own trace was and dated before it', 'a trace, then its distill'] },
  },
  'calls the shared store': {
    'src/cli/commands/import.ts': { door: ['arra-cli import'] },
    'src/huginn/sweep.ts': { why: 'a job of the server, for the default space' },
    'src/indexer/index.ts': RUN, 'src/indexer/retro-index.ts': RUN,
    'src/indexer/mine.ts': { why: 'under mine/<folder>/: no path of this server' },
    'src/plugins/sdk/documents-index.ts': { door: ['host.documents.index'] },
    'src/plugins/sdk/documents-put.ts': { door: ['host.documents.put'] },
    'src/routes/learn/crud.ts': { door: ['POST /api/learn'] },
    'src/server/handlers.ts': { door: ['a trace, then its distill', 'POST /api/research/note'] },
  },
};

for (const [what, pattern] of Object.entries(PATTERNS) as Array<[keyof typeof PATTERNS, RegExp]>) test(`every place that ${what} is on the list`, () => {
  expect(sources.filter((file) => pattern.test(textOf(file)))).toEqual(Object.keys(PLACES[what]).sort());
});

test('every way the list names is tried in the test, and none is tried that the list does not know', () => {
  const named = new Set(Object.values(PLACES).flatMap((list) => Object.values(list)).flatMap((entry) => ('door' in entry ? entry.door : [])));
  expect([...named].filter((door) => !doors.includes(`\n  '${door}': `))).toEqual([]);
  const elsewhere = ['POST /api/handoff', 'oracle_handoff', 'oracle_tier_move']; // they write a file or a tier, and no row
  expect([...doors.matchAll(/^ {2}'([^']+)': (?:async )?\(/gm)].map((m) => m[1]!).filter((door) => /_|\/|\.|trace|tier|import/.test(door) && !named.has(door) && !elsewhere.includes(door) && doors.indexOf(`'${door}'`) < doors.indexOf('const SHELL'))).toEqual([]);
});

test('the patterns see each way to write it', () => {
  const sees = (what: keyof typeof PATTERNS, text: string) => PATTERNS[what].test(text);
  expect(['db.insert(oracleDocuments)', 'tx\n.insert(schema.oracleDocuments)', 'INSERT OR IGNORE INTO oracle_documents (id)', 'REPLACE INTO "oracle_documents"'].filter((text) => !sees('stores', text))).toEqual([]);
  expect(['UPDATE oracle_documents SET source_file = ? WHERE id = ?', 'update oracle_documents set tier = ?, tenant_id = ?', 'db.update(oracleDocuments).set({ sourceFile })'].filter((text) => !sees('changes whose it is, or its file', text))).toEqual([]);
  expect(['db.insert(traceLog)', 'INSERT INTO trace_log (', 'UPDATE trace_log SET found_learnings = ?'].filter((text) => !sees('says what a trace wrote, or whose it is', text))).toEqual([]);
  expect(sees('calls the shared store', 'export function storeLearning(note)')).toBe(false);
});
