/** #3388: GET /vectors/export?fields=metadata answers ids + metadata with no embeddings and no text; without it the export is what it was. */
import { expect, test } from 'bun:test';
import { createVectorProxyServer } from '@/vector/proxy-server.ts';
import type { VectorStoreAdapter } from '@/vector/adapter.ts';

const rows = { ids: ['a', 'b'], embeddings: [[0.1, 0.2], [0.3, 0.4]], metadatas: [{ tenant_id: 'cedar' }, {}], documents: ['alpha', 'beta'] };
function fake(projected: boolean) {
  const calls: string[] = [];
  const store = {
    name: 'fake', connect: async () => {}, ensureCollection: async () => {},
    getAllEmbeddings: async (limit?: number) => { calls.push(`embeddings:${limit}`); return rows; },
    ...(projected ? { getAllMetadata: async (limit?: number) => { calls.push(`metadata:${limit}`); return { ids: rows.ids, metadatas: rows.metadatas }; } } : {}),
  } as unknown as VectorStoreAdapter;
  return { calls, app: createVectorProxyServer({ store, collectionName: 'c' }) };
}
const get = async (app: ReturnType<typeof fake>['app'], query: string) => (await app.handle(new Request(`http://vector.local/vectors/export${query}`))).json();

test('fields=metadata: the projected read where the adapter has one, no vectors and no text in the answer', async () => {
  const { app, calls } = fake(true);
  expect(await get(app, '?limit=2&fields=metadata')).toEqual({ ids: rows.ids, embeddings: [], metadatas: rows.metadatas });
  expect(calls).toEqual(['metadata:2']);
});

test('fields=metadata on an adapter with no projected read: the vectors and the text are left out', async () => {
  const { app, calls } = fake(false);
  expect(await get(app, '?fields=metadata')).toEqual({ ids: rows.ids, embeddings: [], metadatas: rows.metadatas });
  expect(calls).toEqual(['embeddings:undefined']);
});

test('no fields parameter: the full export, as before', async () => {
  const { app } = fake(true);
  expect(await get(app, '?limit=2')).toEqual(rows);
});
