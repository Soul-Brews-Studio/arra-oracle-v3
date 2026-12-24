/**
 * The "what changed" lookup reads stored text by id, per slice: it never loads the corpus.
 * A corpus of 3,000 stored chunks, a run of 700: the rows read are the 700 asked for, in two statements.
 */
import { afterEach, expect, test } from 'bun:test';
import { changedDocumentIds } from '@/indexer/changed-docs.ts';
import { storeDocuments } from '@/indexer/storage.ts';
import { chunk, makeHarness, openDb, restoreHarness } from './support/harness.ts';

afterEach(restoreHarness);

test('3,000 stored chunks, 700 asked about: only those 700 rows are read, by id', async () => {
  const h = makeHarness('byid');
  const { db, sqlite } = openDb(h);
  const stored = Array.from({ length: 3000 }, (_, i) => chunk(`doc-${i}`, `stored text number ${i} about the API`));
  await storeDocuments(sqlite, db, null, null, stored, { tenantId: 'default' });

  const seen: Array<{ sql: string; binds: number; rows: number }> = [];
  const realQuery = sqlite.query.bind(sqlite);
  (sqlite as unknown as { query: unknown }).query = (sql: string) => {
    const stmt = realQuery(sql);
    const all = stmt.all.bind(stmt);
    (stmt as unknown as { all: unknown }).all = (...args: never[]) => {
      const out = all(...args) as unknown[];
      seen.push({ sql, binds: args.length, rows: out.length });
      return out;
    };
    return stmt;
  };

  const ask = stored.slice(0, 700).map((d, i) => (i === 5 ? { ...d, content: 'rewritten' } : d));
  const changed = await changedDocumentIds(sqlite, ask);

  expect([...changed]).toEqual(['doc-5']);
  const lookups = seen.filter((q) => q.sql.includes('oracle_fts_content'));
  expect(lookups.map((q) => q.binds)).toEqual([500, 200]);
  expect(lookups.every((q) => /WHERE c0 IN \(/.test(q.sql))).toBe(true);
  expect(lookups.reduce((sum, q) => sum + q.rows, 0)).toBe(700);
  sqlite.close();
}, 60_000); // storing 3,000 chunks takes about 5 s
