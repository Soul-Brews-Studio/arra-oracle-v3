/** The model list is read once per run, however many slices follow. */
import { afterEach, expect, test } from 'bun:test';
import { startVectorQueue } from '@/indexer/vector-queue.ts';
import { chunk, makeHarness, openDb, restoreHarness } from './support/harness.ts';

afterEach(restoreHarness);

test('three slices call the registry reader once', () => {
  const h = makeHarness('once');
  const { db, sqlite } = openDb(h);
  let reads = 0;
  const queue = startVectorQueue(db, () => { reads++; return { a: { collection: 'ca' } }; });

  for (const slice of [0, 1, 2]) queue.enqueue([chunk(`doc-${slice}`, 'text')], new Set([`doc-${slice}`]));

  expect(reads).toBe(1);
  expect((sqlite.query('SELECT COUNT(*) AS n FROM indexing_jobs').get() as { n: number }).n).toBe(3);
  sqlite.close();
});

test('a registry that cannot be read reports every chunk failed and queues nothing', () => {
  const h = makeHarness('once-fail');
  const { db, sqlite } = openDb(h);
  const queue = startVectorQueue(db, () => { throw new Error('no config'); });

  expect(queue.enqueue([chunk('d1', 'a'), chunk('d2', 'b')], new Set())).toEqual({ queued: 0, skipped: 0, failed: 2 });
  expect((sqlite.query('SELECT COUNT(*) AS n FROM indexing_jobs').get() as { n: number }).n).toBe(0);
  sqlite.close();
});
