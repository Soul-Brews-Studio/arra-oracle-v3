/** Existing job statuses for a slice come from one SELECT, not one per (chunk, model). */
import { afterEach, expect, test } from 'bun:test';
import { startVectorQueue } from '@/indexer/vector-queue.ts';
import { chunk, makeHarness, openDb, restoreHarness } from './support/harness.ts';

afterEach(restoreHarness);

test('200 chunks x 3 models read job statuses with a single SELECT', () => {
  const h = makeHarness('select');
  const { db, sqlite } = openDb(h);
  const selects: string[] = [];
  const realPrepare = sqlite.prepare.bind(sqlite);
  (sqlite as unknown as { prepare: unknown }).prepare = (sql: string, ...rest: never[]) => {
    if (/^\s*select .* from "indexing_jobs"/i.test(sql)) selects.push(sql);
    return (realPrepare as (s: string, ...r: never[]) => unknown)(sql, ...rest);
  };
  const queue = startVectorQueue(db, () => ({ a: { collection: 'ca' }, b: { collection: 'cb' }, c: { collection: 'cc' } }));
  const docs = Array.from({ length: 200 }, (_, i) => chunk(`doc-${i}`, `text ${i}`));

  queue.enqueue(docs, new Set());

  expect(selects).toHaveLength(1);
  sqlite.close();
});
