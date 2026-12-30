// #3383: a run inside a private tenant (reindex, vaults-ingest, mine) queues no vector job and reports every chunk as skipped.
import { expect, test } from 'bun:test';
import { startVectorQueue } from '@/indexer/vector-queue.ts';
import { runWithTenant } from '@/middleware/tenant.ts';
import { chunk } from '@tests/indexer/queue/support/harness.ts';
import { jobCount, MODELS, usePrivateKit } from './_private-kit.ts';

const kit = usePrivateKit('vq');
const docs = () => [chunk('x1', 'one'), chunk('x2', 'two')];

test('relic run: 0 queued, every (chunk, model) skipped, no rows', () => {
  const stats = runWithTenant('relic', () => startVectorQueue(kit.db, () => MODELS).enqueue(docs(), new Set(['x1', 'x2'])));
  expect(stats).toEqual({ queued: 0, skipped: 4, failed: 0 });
  expect(jobCount(kit.sqlite)).toBe(0);
});

test('default and another named space still queue', () => {
  for (const tenant of [undefined, 'acme']) {
    const stats = runWithTenant(tenant, () => startVectorQueue(kit.db, () => MODELS).enqueue(docs(), new Set(['x1', 'x2'])));
    expect(stats.queued).toBeGreaterThan(0);
    kit.sqlite.exec('DELETE FROM indexing_jobs');
  }
});
