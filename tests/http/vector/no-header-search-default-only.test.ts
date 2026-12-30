// #3313: GET /api/vector/search with no tenant header put no tenant filter on the store query and dropped no hit, so
// another tenant's vectors answered. No tenant header = the default tenant: a hit whose metadata names another tenant,
// or whose local row is another tenant's, is dropped; a hit with neither (a legacy or remote row) is kept.
import { expect, test } from 'bun:test';
import { Elysia } from 'elysia';
import { dbMod } from '@tests/_support/all-spaces-kit.ts';
import vectorSearchRoute from '@/routes/vector/search.ts';

const ids = ['self-0', 'cedar-0', 'legacy-x', 'tagged-y'];
const store = {
  connect: async () => {}, ensureCollection: async () => {}, close: async () => {},
  query: async () => ({
    ids, documents: ids, distances: ids.map(() => 0.1),
    metadatas: [{ type: 'learning' }, { type: 'learning' }, { type: 'learning' }, { type: 'learning', tenant_id: 'blue-river' }],
  }),
};
const app = new Elysia().use(vectorSearchRoute.with({
  getModels: () => ({ primary: {} }) as never, getStore: () => store as never, asOfDb: dbMod.sqlite, boostResults: (_db, hits) => hits,
}));

test('no tenant header: GET /api/vector/search returns the default tenant\'s hits and legacy hits only', async () => {
  const res = await app.handle(new Request('http://local/api/vector/search?q=wombat&collection=primary&limit=10'));
  const body = await res.json() as { results: Array<{ id: string }> };
  expect(res.status).toBe(200);
  expect(body.results.map((hit) => hit.id).sort()).toEqual(['legacy-x', 'self-0']);
});
