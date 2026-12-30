/** A disabled collection gets no new jobs; the jobs it already has are left alone. */
import { afterEach, expect, test } from 'bun:test';
import { startVectorQueue } from '@/indexer/vector-queue.ts';
import { chunk, exec, makeHarness, openDb, restoreHarness, rows, runIndex, writeCollections, writeLearning } from './support/harness.ts';

afterEach(restoreHarness);

test('a collection switched off in vector-server.json is not queued, and its old job stays untouched', async () => {
  const h = makeHarness('disabled');
  writeCollections(h, { alpha: true, beta: false });
  writeLearning(h, 'one.md', '# One\n\nsome plain text');
  await runIndex(h);
  expect(rows<{ model_key: string }>(h.dbPath, 'SELECT model_key FROM indexing_jobs').map((j) => j.model_key)).toEqual(['alpha']);

  const old = "INSERT INTO indexing_jobs (id, doc_id, model_key, collection, status, attempts) VALUES ('old-beta', 'x', 'beta', 'queue_test_beta', 'error', 3)";
  exec(h.dbPath, old);
  writeLearning(h, 'one.md', '# One\n\nnow different text');
  await runIndex(h);

  expect(rows<{ n: number }>(h.dbPath, "SELECT COUNT(*) AS n FROM indexing_jobs WHERE model_key = 'beta'")[0].n).toBe(1);
  expect(rows<{ status: string; attempts: number }>(h.dbPath, "SELECT status, attempts FROM indexing_jobs WHERE id = 'old-beta'")).toEqual([{ status: 'error', attempts: 3 }]);
});

test('the queue itself skips a registry entry marked enabled: false', () => {
  const h = makeHarness('disabled-unit');
  const { db, sqlite } = openDb(h);
  const queue = startVectorQueue(db, () => ({ on: { collection: 'c_on' }, off: { collection: 'c_off', enabled: false } }));

  const stats = queue.enqueue([chunk('d1', 'text'), chunk('d2', 'text')], new Set(['d1', 'd2']));

  expect(stats).toEqual({ queued: 2, skipped: 0, failed: 0 });
  expect(sqlite.query('SELECT DISTINCT model_key FROM indexing_jobs').all()).toEqual([{ model_key: 'on' }]);
  sqlite.close();
});
