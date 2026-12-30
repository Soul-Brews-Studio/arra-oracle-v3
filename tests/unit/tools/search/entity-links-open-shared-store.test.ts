/** queryEntityLinks opens the entity store outside any tenant, where named runs write it; the tenant filter narrows the read (#3388). */
import { expect, mock, test } from 'bun:test';
import { currentTenantId, runWithTenant } from '@/middleware/tenant.ts';

const opened: Array<string | undefined> = [];
const filters: unknown[] = [];
mock.module('@/vector/factory.ts', () => ({
  getEmbeddingModels: () => ({ nomic: { collection: 'c', model: 'nomic' } }),
  getEntityStoreForPreset: () => {
    opened.push(currentTenantId());
    return { connect: async () => {}, query: async (_q: string, _n: number, f: unknown) => { filters.push(f); return { ids: [], documents: [], distances: [], metadatas: [] }; } };
  },
}));
const { queryEntityLinks } = await import('@/tools/search/entities.ts');

test('inside a named space the store is opened with no active tenant and the query is filtered to it', async () => {
  await runWithTenant('acme', () => queryEntityLinks({ sqlite: {} } as any, 'alpha', 5));
  expect(opened).toEqual([undefined]);
  expect(filters).toEqual([{ tenant_id: 'acme' }]);
});
