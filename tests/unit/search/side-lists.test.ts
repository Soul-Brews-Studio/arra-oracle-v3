/** Every writer of the two lists fills them for a server, where nothing is said, and leaves them alone for an arra of one's own. */
import { afterEach, expect, test } from 'bun:test';
import type { Database } from 'bun:sqlite';
import path from 'node:path';
import { moveThaiEntityPointers } from '@/nlp/thai-pointers.ts';
import { replaceEntityLinks } from '@/search/entity-ranking.ts';
import { replaceDocumentPointersBatch } from '@/search/pointer-batch.ts';
import { replaceDocumentPointers } from '@/search/pointer-index.ts';
import { replacePointersForRun } from '@/search/pointer-run.ts';
import { dropSideLists } from '@/search/side-lists.ts';
import { createDrizzleSqliteBackend } from '@/storage/drizzle-sqlite.ts';
import { tempDir } from '@tests/_support/temp-dir.ts';

const said = process.env.ARRA_SIDE_LISTS;
const say = (word?: string) => { if (word === undefined) delete process.env.ARRA_SIDE_LISTS; else process.env.ARRA_SIDE_LISTS = word; };
afterEach(() => say(said));

const NOTE = { documentId: 'a', tenantId: 'default', content: 'Auntie Muai met Berta Holm in Chiang Mai.', concepts: ['harbour'], timestamp: 1_700_000_000_000 };
const WRITERS: Array<[string, (db: Database) => unknown]> = [
  ['replaceEntityLinks', (db) => replaceEntityLinks(db, NOTE)],
  ['replaceDocumentPointers', (db) => replaceDocumentPointers(db, NOTE)],
  ['replaceDocumentPointersBatch', (db) => replaceDocumentPointersBatch(db, 'default', [NOTE])],
  ['replacePointersForRun', (db) => replacePointersForRun(db, 'default', [NOTE])],
  ['moveThaiEntityPointers', (db) => moveThaiEntityPointers(db, { documentId: 'a', tenantId: 'default', before: [], after: ['เชียงใหม่'] })],
];
const rows = (db: Database) => ['oracle_entity_links', 'oracle_pointer_index'].reduce((sum, table) => sum + (db.query(`SELECT count(*) AS n FROM ${table}`).get() as { n: number }).n, 0);

test.each(WRITERS)('%s', async (_, write) => {
  const { sqlite, close } = createDrizzleSqliteBackend({ dbPath: path.join(tempDir('side-lists-'), 'oracle.db') });
  sqlite.run("INSERT INTO oracle_documents (id, type, source_file, concepts, created_at, updated_at, indexed_at) VALUES ('a', 'learning', 'a.md', '[]', 1, 1, 1)");
  say('none');
  await write(sqlite);
  expect(rows(sqlite)).toBe(0);
  say();
  await write(sqlite);
  const kept = rows(sqlite);
  expect(kept).toBeGreaterThan(0);
  dropSideLists(sqlite); // a server never loses them so
  expect(rows(sqlite)).toBe(kept);
  say('none');
  dropSideLists(sqlite);
  expect(rows(sqlite)).toBe(0);
  close();
});
