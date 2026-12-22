// #3388: a plugin's vector always carries the calling space's tenant_id (`default` with no header), never the one the plugin put there.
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

test('no header and an explicit default: stamped `default`, whatever tenant_id the plugin gave', async () => {
  written.length = 0;
  const store = await createHostVector('x', true).connect('m');
  await store.addDocuments([{ id: 'memory:c', document: 'c', metadata: {} }, { id: 'memory:e', document: 'e', metadata: { tenant_id: 'maple', kind: 'k' } }]);
  await runWithTenant('default', () => store.addDocuments([{ id: 'memory:f', document: 'f', metadata: { tenant_id: 'Cedar' } }]));
  expect(written.map((d) => d.metadata)).toEqual([{ tenant_id: 'default' }, { tenant_id: 'default', kind: 'k' }, { tenant_id: 'default' }]);
});

test('a named space given in another case is stamped in its one lowercase form', async () => {
  written.length = 0;
  const store = await createHostVector('x', true).connect('m');
  await runWithTenant('cedar', () => store.addDocuments([{ id: 'memory:g', document: 'g', metadata: { tenant_id: 'CEDAR' } }]));
  expect(written[0].metadata.tenant_id).toBe('cedar');
});
