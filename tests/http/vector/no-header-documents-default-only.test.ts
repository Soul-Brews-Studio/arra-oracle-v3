// #3313: GET /api/vector/documents with no tenant header listed every tenant's vectors. No tenant header = the default
// tenant: once other tenants share this arra, another tenant's vectors never list here.
import { expect, test } from 'bun:test';
import { Elysia } from 'elysia';
import '@tests/_support/all-spaces-kit.ts'; // other tenants (cedar, blue-river) hold rows here
import vectorDocumentsRoute from '@/routes/vector/documents.ts';

const ids = ['self-0', 'cedar-0', 'legacy-x', 'tagged-y'];
const page = {
  ids, documents: ids, distances: ids.map(() => 0),
  metadatas: [{ type: 'learning' }, { type: 'learning' }, { type: 'learning' }, { type: 'learning', tenant_id: 'cedar' }],
};
const store = {
  connect: async () => {}, ensureCollection: async () => {}, close: async () => {},
  query: async () => page, getStats: async () => ({ count: ids.length }),
};
const app = new Elysia().use(vectorDocumentsRoute.with({ getStore: () => store as never }));

test('no tenant header: GET /api/vector/documents lists the default tenant\'s and legacy vectors only', async () => {
  const res = await app.handle(new Request('http://local/api/vector/documents?limit=50'));
  const body = await res.json() as { items: Array<{ id: string }>; total: number };
  expect(res.status).toBe(200);
  expect(body.items.map((item) => item.id).sort()).toEqual(['legacy-x', 'self-0']);
  expect(body.total).toBe(2);
});
