/**
 * Every insert into a note table names the space of the row. The column has a default, so an insert that leaves it out
 * works, and stores a note of any space as one of `default`. `oracle_fts` and `oracle_document_content` have no such
 * column: their rows are whose the document row with that id is, so the files that write them are a list.
 */
import { expect, test } from 'bun:test';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = join(import.meta.dir, '..', '..');
const sources = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', 'src', 'cli/src'], { cwd: ROOT, encoding: 'utf8' })
  .split('\n').filter((file) => /\.[cm]?tsx?$/.test(file)).sort();
const textOf = (file: string) => { try { return readFileSync(join(ROOT, file), 'utf8'); } catch { return ''; } };

/** Right without it. Add a file only with a reason. */
const WITHOUT: Record<string, string> = {
  'src/cli/commands/import.ts': 'each row carries the space it was exported with (parseDocument)',
  'src/cli/commands/seed.ts': 'development samples, only ever for the default space',
  'src/indexer-preservation/setup.ts': 'rows of a test database',
  'src/search/entity-ranking.ts': 'the rows come from entityLinksForDocument, with the space its caller names (checked below)',
};
const TABLES: Record<string, string> = {
  oracleDocuments: 'oracle_documents', oracleEntityLinks: 'oracle_entity_links', oraclePointerIndex: 'oracle_pointer_index',
  learnLog: 'learn_log', nodeField: 'node_field', oracleTextFingerprint: 'oracle_text_fingerprint', oracleThaiEntities: 'oracle_thai_entities',
};

/** The text from the `(` at or after `at` to the `)` that closes it. */
function argument(text: string, at: number): string {
  const start = text.indexOf('(', at);
  for (let i = start, depth = 0; i < text.length; i += 1) {
    if (text[i] === '(') depth += 1;
    else if (text[i] === ')' && --depth === 0) return text.slice(start, i + 1);
  }
  return text.slice(start);
}

/** Line numbers of the inserts in `text` that name no space. */
function nameless(text: string): number[] {
  const lines: number[] = [];
  const bad = (index: number) => lines.push(text.slice(0, index).split('\n').length);
  for (const m of text.matchAll(new RegExp(`\\binsert\\(\\s*(?:\\w+\\.)?(?:${Object.keys(TABLES).join('|')})\\s*\\)`, 'g'))) {
    const values = text.indexOf('.values', m.index);
    if (values < 0 || !/\btenantId\b/.test(argument(text, values))) bad(m.index);
  }
  for (const m of text.matchAll(new RegExp(`\\b(?:INSERT(?:\\s+OR\\s+\\w+)?|REPLACE)\\s+INTO\\s+["\`]?(?:${Object.values(TABLES).join('|')})\\b["\`]?`, 'gi'))) {
    const columns = /^\s*\(/.test(text.slice(m.index + m[0].length)) ? argument(text, m.index + m[0].length) : '';
    if (!/\btenant_id\b/.test(columns)) bad(m.index);
  }
  return lines;
}

test('every insert into a note table names the space', () => {
  const found = sources.filter((file) => !(file in WITHOUT)).flatMap((file) => nameless(textOf(file)).map((line) => `${file}:${line}`));
  expect(found).toEqual([]);
});

test('every caller of the entity link and pointer writers names the space: left out, they take `default`', () => {
  const found = sources.flatMap((file) => {
    const text = textOf(file);
    return [...text.matchAll(/\breplace(?:EntityLinks|DocumentPointers|DocumentPointersWithDb)\((?=[\w ]+,\s*\{)/g)]
      .filter((m) => !/\btenantId\b/.test(argument(text, m.index))).map((m) => `${file}:${text.slice(0, m.index).split('\n').length}`);
  });
  expect(found).toEqual([]);
});

test('the list of files without it holds no file that needs no entry', () => {
  expect(Object.keys(WITHOUT).filter((file) => nameless(textOf(file)).length === 0)).toEqual([]);
});

test('the check sees each way to write an insert', () => {
  expect(nameless("db.insert(oracleDocuments).values({ id }).run()")).toEqual([1]);
  expect(nameless("\ntx\n  .insert(schema.oracleDocuments)\n  .values(row)")).toEqual([3]);
  expect(nameless("db.insert(learnLog).values({ id: f(1), tenantId, x: [1] })")).toEqual([]);
  expect(nameless("sqlite.query(`INSERT OR IGNORE INTO oracle_documents (id, type)\n VALUES (?, ?)`)")).toEqual([1]);
  expect(nameless("INSERT INTO oracle_documents VALUES (?)")).toEqual([1]);
  expect(nameless("INSERT INTO oracle_pointer_index (id, tenant_id) VALUES (?, ?)")).toEqual([]);
});

test('the search text of a note is written only beside its row', () => {
  const writes = /\binsert\(\s*(?:\w+\.)?(?:oracleFts|oracleDocumentContent)\s*\)|INTO\s+(?:oracle_fts|oracle_document_content)\b/i;
  expect(sources.filter((file) => writes.test(textOf(file)))).toEqual([
    'src/arra/init-from.ts', 'src/arra/vault-index.ts', // with the row they insert
    'src/indexer-preservation/setup.ts', // a test database
    'src/indexer/learn-doc-source.ts', 'src/indexer/write-doc.ts', // with the row they insert
    'src/learn/store-note.ts', // with the row it inserts; PUT /api/learn/:id after rowById, which reads the caller's space
    'src/routes/files/doc-create.ts', 'src/routes/files/doc-update.ts', // with the row they insert; after a lookup in the caller's space
    'src/search/fts-write.ts', // the original of a Thai text, for the writers above
    'src/tools/learn.ts', // with the row it inserts
  ]);
});
