/** A named-space rebuild (shared = false) owns its store, so it replaces it even though other spaces hold docs (#3374). */
import { afterAll, expect, test } from 'bun:test';
import { cleanup, indexer, localVectorOperations, runIndexJob, seed, spyStore, vec } from './index-rebuild-kit.ts';

afterAll(cleanup);

test('a deleted document of the named space loses its vector', async () => {
  seed('d1', 'default'); seed('a1', 'acme');
  const spy = spyStore([vec('gone', 'acme'), vec('a1', 'acme')]);
  const original = localVectorOperations.createStoreForModel;
  localVectorOperations.createStoreForModel = () => ({ store: spy.store, config: {} as any });
  indexer.stopRequestedJobId = null;
  indexer.job = { jobId: 'j', model: 'nomic', status: 'indexing', current: 0, total: 0, startedAt: Date.now() };
  try { await runIndexJob('j', { source: 'sqlite' }, ['nomic'], 10, false); } finally { localVectorOperations.createStoreForModel = original; }
  expect(indexer.job.strategy).not.toBe('upsert');
  expect(spy.docs.map((d) => d.id).includes('gone')).toBe(false);
});
