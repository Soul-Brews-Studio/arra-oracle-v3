/**
 * Job ids stay unique inside one batch insert even when the clock and the random source repeat: a primary-key
 * clash would abort the whole slice's transaction and queue nothing.
 */
import { afterEach, expect, spyOn, test } from 'bun:test';
import { startVectorQueue } from '@/indexer/vector-queue.ts';
import { chunk, makeHarness, openDb, restoreHarness } from './support/harness.ts';

afterEach(restoreHarness);

test('same millisecond and same random value for every id: all 100 jobs still insert', () => {
  const h = makeHarness('ids');
  const { db, sqlite } = openDb(h);
  const clock = spyOn(Date, 'now').mockReturnValue(1_800_000_000_000);
  const random = spyOn(Math, 'random').mockReturnValue(0.5);
  try {
    const queue = startVectorQueue(db, () => ({ a: { collection: 'ca' }, b: { collection: 'cb' } }));
    const docs = Array.from({ length: 50 }, (_, i) => chunk(`doc-${i}`, `text ${i}`));

    expect(queue.enqueue(docs, new Set())).toEqual({ queued: 100, skipped: 0, failed: 0 });
    expect((sqlite.query('SELECT COUNT(DISTINCT id) AS n FROM indexing_jobs').get() as { n: number }).n).toBe(100);
  } finally {
    clock.mockRestore();
    random.mockRestore();
    sqlite.close();
  }
});
