// The vector job queue has no space column, so a private space's note must never be in it. These are the only files that
// may insert a job: each asks notEmbeddable (src/indexer/private-docs.ts) first.
import { expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dir, '../..');
const WRITERS = ['src/indexer/arra-indexer.ts', 'src/indexer/jobs.ts', 'src/indexer/vector-queue.ts'];
const INSERT = /insert\(\s*(?:schema\.)?indexingJobs\s*\)|insert\s+(?:or\s+\w+\s+)?into\s+["`]?indexing_jobs/i;
const sources = ['src', 'cli/src', 'scripts'].flatMap((dir) => (fs.readdirSync(path.join(root, dir), { recursive: true }) as string[])
  .filter((file) => /\.(ts|sql)$/.test(file)).map((file) => `${dir}/${file}`));

test('only these files insert into indexing_jobs', () => {
  expect(sources.filter((file) => INSERT.test(fs.readFileSync(path.join(root, file), 'utf-8'))).sort()).toEqual(WRITERS);
});
test('each of them asks whose the note is, and leaves a private one out', () => {
  // The line that asks, not the import or the function of that name. What it does is in tests/unit/indexer/*private*.test.ts.
  const ASKS: Record<string, RegExp[]> = {
    'src/indexer/arra-indexer.ts': [/^ {2}if \([^\n]*isPrivateDoc\(deps\.db, docId\)\) return \[\];$/m],
    'src/indexer/jobs.ts': [/^ {2}if \(isPrivateDoc\(conn, opts\.docId\)\) return \[\];/m],
    'src/indexer/vector-queue.ts': [/^ +const theirs = notEmbeddable\(/m, /^ +if \(theirs\.has\(docId\)\) \{ [^\n]*continue; \}$/m],
  };
  expect(Object.keys(ASKS)).toEqual(WRITERS);
  for (const [file, lines] of Object.entries(ASKS)) for (const line of lines) expect({ file, asks: line.test(fs.readFileSync(path.join(root, file), 'utf-8')) }).toEqual({ file, asks: true });
});
test('the check sees an insert over two lines', () => expect(INSERT.test('tx.insert(\n  indexingJobs,\n)') || INSERT.test('tx.insert(\n  indexingJobs\n)')).toBe(true));
