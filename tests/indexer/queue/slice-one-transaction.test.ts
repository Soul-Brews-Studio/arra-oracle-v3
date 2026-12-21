/**
 * The job inserts of one slice are one transaction (one commit), not one commit per insert.
 * Counted at the connection: `transaction()` calls, and INSERTs prepared against indexing_jobs.
 */
import { afterEach, expect, test } from 'bun:test';
import { startVectorQueue } from '@/indexer/vector-queue.ts';
import { chunk, makeHarness, openDb, restoreHarness } from './support/harness.ts';

afterEach(restoreHarness);

test('200 chunks x 3 models: 600 jobs, one transaction, 2 insert statements (500 rows each at most)', () => {
  const h = makeHarness('txn');
  const { db, sqlite } = openDb(h);
  const log = { transactions: 0, inserts: 0 };
  const realTx = sqlite.transaction.bind(sqlite);
  const realPrepare = sqlite.prepare.bind(sqlite);
  (sqlite as unknown as { transaction: unknown }).transaction = (fn: never) => { log.transactions++; return realTx(fn); };
  (sqlite as unknown as { prepare: unknown }).prepare = (sql: string, ...rest: never[]) => {
    if (/^\s*insert into "indexing_jobs"/i.test(sql)) log.inserts++;
    return (realPrepare as (s: string, ...r: never[]) => unknown)(sql, ...rest);
  };
  const queue = startVectorQueue(db, () => ({ a: { collection: 'ca' }, b: { collection: 'cb' }, c: { collection: 'cc' } }));
  const docs = Array.from({ length: 200 }, (_, i) => chunk(`doc-${i}`, `text ${i}`));

  const stats = queue.enqueue(docs, new Set(docs.map((d) => d.id)));

  expect(stats).toEqual({ queued: 600, skipped: 0, failed: 0 });
  expect(log).toEqual({ transactions: 1, inserts: 2 });
  expect((sqlite.query('SELECT COUNT(*) AS n FROM indexing_jobs').get() as { n: number }).n).toBe(600);
  expect((sqlite.query('SELECT COUNT(DISTINCT id) AS n FROM indexing_jobs').get() as { n: number }).n).toBe(600);
  sqlite.close();
});
