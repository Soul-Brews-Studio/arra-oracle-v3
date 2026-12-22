// #3388: a plugin's vector written under a named space carries that space's tenant_id, so host.vector reads it back for that space only.
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { openSdkTestDb } from '@tests/plugins/sdk/_db.ts';
import { createHostVector, setHostVectorBackend } from '@/plugins/sdk/vector.ts';
import { runWithTenant } from '@/middleware/tenant.ts';

let env: Awaited<ReturnType<typeof openSdkTestDb>>;
const written: Array<{ id: string; metadata: Record<string, unknown> }> = [];
beforeAll(async () => {
  env = await openSdkTestDb();
  setHostVectorBackend({
    models: () => ({ m: { collection: 'c', model: 'm' } }) as never,
    store: async () => ({ query: async () => ({ ids: [], documents: [], metadatas: [], distances: [] }), addDocuments: async (docs: typeof written) => { written.push(...docs); }, getMetadataByIds: async () => ({ ids: [], metadatas: [] }) }) as never,
    embedder: (() => { throw new Error('unused'); }) as never,
  });
});
afterAll(() => { setHostVectorBackend(null); env.close(); });

test('named space: tenant_id is added when missing and a plugin-set foreign one is overwritten', async () => {
  const store = await createHostVector('x', true).connect('m');
  await runWithTenant('cedar', () => store.addDocuments([
    { id: 'memory:a', document: 'a', metadata: { kind: 'k' } },
    { id: 'memory:b', document: 'b', metadata: { tenant_id: 'maple' } },
    { id: 'memory:d', document: 'd', metadata: { tenant_id: 'default' } },
  ]));
  expect(written.map((d) => [d.id, d.metadata.tenant_id])).toEqual([['memory:a', 'cedar'], ['memory:b', 'cedar'], ['memory:d', 'cedar']]);
  expect(written[0].metadata.kind).toBe('k');
});

test('no tenant: the metadata is left as the plugin wrote it', async () => {
  written.length = 0;
  const store = await createHostVector('x', true).connect('m');
  await store.addDocuments([{ id: 'memory:c', document: 'c', metadata: {} }]);
  expect(written[0].metadata).toEqual({});
});
