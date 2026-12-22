/** #3388: compact() rewrites the whole shared store, so a named space cannot call it; the host (no header) can. */
import { afterEach, expect, test } from 'bun:test';
import { createHostVector, setHostVectorBackend } from '@/plugins/sdk/vector.ts';
import { runWithTenant } from '@/middleware/tenant.ts';

const calls: string[] = [];
setHostVectorBackend({
  models: () => ({ m: { collection: 'c', model: 'm' } }),
  store: async () => ({
    query: async () => ({ ids: [], documents: [], metadatas: [], distances: [] }),
    addDocuments: async () => {},
    compact: async () => { calls.push('compact'); return { before: 2, after: 1 }; },
  }),
  embedder: () => ({ embed: async (t) => t.map(() => [0]) }),
});
afterEach(() => { calls.length = 0; });

test('inside a named space compact is refused and the store is untouched', async () => {
  const store = await runWithTenant('maple', () => createHostVector('p', true).connect());
  await expect(runWithTenant('maple', () => store.compact())).rejects.toThrow(/named space/);
  expect(calls).toEqual([]);
});

test('with no space header the host compacts', async () => {
  const store = await createHostVector('p', true).connect();
  expect((await store.compact()).after).toBe(1);
  expect(calls).toEqual(['compact']);
});
