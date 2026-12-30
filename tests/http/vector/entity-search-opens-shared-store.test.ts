/** A named space's entity search opens the SHARED entity store (outside any tenant), where named runs write (#3388). */
import { expect, test } from 'bun:test';
import { Elysia } from 'elysia';
import { createApiVersionedFetch } from '@/middleware/api-version.ts';
import { createTenantFetch, currentTenantId, TENANT_HEADER } from '@/middleware/tenant.ts';
import entitySearchRoute from '@/routes/vector/entity-search.ts';

test('with X-Oracle-Tenant: acme the store is created with no active tenant, and the query still filters by acme', async () => {
  const seen: Array<string | undefined> = [];
  const queries: unknown[] = [];
  const store = {
    connect: async () => {}, ensureCollection: async () => {}, close: async () => {},
    query: async (_q: string, _n: number, filters: unknown) => { queries.push(filters); return { ids: [], documents: [], distances: [], metadatas: [] }; },
  };
  const app = new Elysia().use(entitySearchRoute.with({
    getModels: () => ({ 'bge-m3': { collection: 'c', model: 'bge-m3' } }),
    createStore: () => { seen.push(currentTenantId()); return store as any; },
  }));
  const fetcher = createTenantFetch(createApiVersionedFetch((request) => app.handle(request)));
  const res = await fetcher(new Request('http://local/api/v1/vector/entities/search?q=Alpha', { headers: { [TENANT_HEADER]: 'acme' } }));
  expect(res.status).toBe(200);
  expect(seen).toEqual([undefined]);
  expect(queries).toEqual([{ tenant_id: 'acme' }]);
});
