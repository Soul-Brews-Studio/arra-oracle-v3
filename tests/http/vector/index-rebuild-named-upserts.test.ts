/** #3388: a named-space rebuild writes the shared store, so it upserts its own documents and never replaces the collection. */
import { afterAll, expect, test } from 'bun:test';
import { runWithTenant } from '@/middleware/tenant.ts';
import { cleanup, indexer, localVectorOperations, runIndexJob, seed, spyStore, vec } from './index-rebuild-kit.ts';

afterAll(cleanup);

test('acme rebuild keeps default and relic vectors, adds acme only, never deletes the collection', async () => {
  seed('d1', 'default'); seed('a1', 'acme');
  const spy = spyStore([vec('d1', 'default'), vec('r1', 'relic')]);
  const original = localVectorOperations.createStoreForModel;
  localVectorOperations.createStoreForModel = () => ({ store: spy.store, config: {} as any });
  indexer.stopRequestedJobId = null;
  indexer.job = { jobId: 'j', model: 'nomic', status: 'indexing', current: 0, total: 0, startedAt: Date.now() };
  try { await runWithTenant('acme', () => runIndexJob('j', { source: 'sqlite' }, ['nomic'], 10, false)); } finally { localVectorOperations.createStoreForModel = original; }
  expect(indexer.job.strategy).toBe('upsert');
  expect(spy.calls).not.toContain('deleteCollection');
  expect(spy.docs.map((d) => d.id).sort()).toEqual(['a1', 'd1', 'r1']);
  expect(spy.docs.find((d) => d.id === 'a1')?.metadata.tenant_id).toBe('acme');
});
