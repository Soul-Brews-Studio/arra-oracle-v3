/**
 * Cluster B (B4): the pointer rows of the replaced ids are removed in ONE pass for the run. The per-slice code scanned every
 * pointer row of the tenant once per 250 chunks: 1,000 re-stored chunks = 4 scans, a 440,000-chunk run = 1,760.
 */
import { afterEach, expect, test } from 'bun:test';
import { storeDocuments } from '@/indexer/storage.ts';
import { chunk, makeHarness, openDb, restoreHarness } from '@tests/indexer/queue/support/harness.ts';

afterEach(restoreHarness);

test('re-storing 1,000 stored chunks reads the tenant pointer rows in one page, not once per 250-chunk slice', async () => {
  const h = makeHarness('ptr-once');
  const { db, sqlite } = openDb(h);
  const docs = Array.from({ length: 1000 }, (_, i) => chunk(`doc-${i}`, `note ${i} about the API and topic${i % 7}`, { concepts: ['arra', `group${i % 5}`] }));
  await storeDocuments(sqlite, db, null, null, docs, { tenantId: 'default' });

  const scans: string[] = [];
  const spy = <T extends (sql: string) => any>(make: T): T => ((sql: string) => {
    const stmt = make(sql);
    for (const run of ['all', 'get'] as const) {
      const real = stmt[run].bind(stmt);
      stmt[run] = (...args: never[]) => { if (/FROM\s+"?oracle_pointer_index"?/i.test(sql) && /tenant_id/.test(sql) && !/WHERE\s+"?oracle_pointer_index"?\."?id"?\s*=/.test(sql) && !/WHERE id = \?/.test(sql)) scans.push(sql); return real(...args); };
    }
    return stmt;
  }) as T;
  (sqlite as any).prepare = spy(sqlite.prepare.bind(sqlite));
  (sqlite as any).query = spy(sqlite.query.bind(sqlite));

  await storeDocuments(sqlite, db, null, null, docs, { tenantId: 'default' });

  expect(scans.length).toBe(1);
  const left = sqlite.query("SELECT count(*) n FROM oracle_pointer_index WHERE tenant_id = 'default'").get() as { n: number };
  expect(left.n).toBeGreaterThan(10);
  sqlite.close();
}, 60_000);
