// #3313: GET /api/vector/entities/search with no tenant header queried the entity store with no tenant filter.
// No tenant header = the default tenant: an entity of another tenant's note is dropped; a legacy one is kept.
import { expect, test } from 'bun:test';
import { Elysia } from 'elysia';
import '@tests/_support/all-spaces-kit.ts';
import entitySearchRoute from '@/routes/vector/entity-search.ts';

const store = {
  connect: async () => {}, ensureCollection: async () => {}, close: async () => {},
  query: async () => ({
    ids: ['e1', 'e2', 'e3', 'e4'], documents: ['a', 'b', 'c', 'd'], distances: [0.1, 0.1, 0.1, 0.1],
    metadatas: [
      { entity: 'a', source_doc_id: 'self-0', tenant_id: 'default' },
      { entity: 'b', source_doc_id: 'cedar-0', tenant_id: '' },
      { entity: 'c', source_doc_id: 'legacy-x', tenant_id: '' },
      { entity: 'd', source_doc_id: 'remote-y', tenant_id: 'blue-river' },
    ],
  }),
};
const app = new Elysia().use(entitySearchRoute.with({ getModels: () => ({ primary: { collection: 'p' } }) as never, createStore: () => store as never }));

test('no tenant header: GET /api/vector/entities/search returns the default tenant\'s and legacy entities only', async () => {
  const res = await app.handle(new Request('http://local/api/vector/entities/search?q=a&model=primary'));
  const body = await res.json() as { results: Array<{ id: string }> };
  expect(res.status).toBe(200);
  expect(body.results.map((hit) => hit.id).sort()).toEqual(['e1', 'e3']);
});
